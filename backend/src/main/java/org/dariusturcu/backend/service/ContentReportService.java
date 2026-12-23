package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.RateLimitExceededException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.exception.ResourceType;
import org.dariusturcu.backend.model.group.ChatMessage;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.moderation.AdminContentReportItemDTO;
import org.dariusturcu.backend.model.moderation.AdminContentReportPageDTO;
import org.dariusturcu.backend.model.moderation.ContentReport;
import org.dariusturcu.backend.model.moderation.ContentReportEntryDTO;
import org.dariusturcu.backend.model.moderation.ContentReportStatus;
import org.dariusturcu.backend.model.moderation.ContentReportTargetType;
import org.dariusturcu.backend.model.moderation.SubmitContentReportRequest;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.playlist.PlaylistMembership;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.ChatMessageRepository;
import org.dariusturcu.backend.repository.ContentReportRepository;
import org.dariusturcu.backend.repository.MemberRepository;
import org.dariusturcu.backend.repository.PlaylistMembershipRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.ReportedTarget;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.util.SecurityUtils;
import org.dariusturcu.backend.websocket.GroupDestinations;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import tools.jackson.databind.ObjectMapper;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Abuse reports on playlists, accounts, and chat messages, and the admin queue over them. A
 * target the reporter cannot see answers as missing, so a report never confirms that it exists.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class ContentReportService {

    static final int MAX_REPORTS_PER_DAY = 20;
    static final int DISMISSED_REPORT_COOLDOWN_DAYS = 7;
    public static final int DEFAULT_QUEUE_PAGE_SIZE = 20;
    public static final int MAXIMUM_QUEUE_PAGE_SIZE = 50;
    private static final int MINIMUM_QUEUE_PAGE_SIZE = 1;
    private static final int FIRST_QUEUE_PAGE = 0;
    private static final Duration DAILY_REPORT_WINDOW = Duration.ofDays(1);

    private static final String DAILY_LIMIT_MESSAGE = "You reached the daily report limit. Try again tomorrow.";
    private static final String DISMISSED_COOLDOWN_MESSAGE =
            "This was reviewed a short time ago. You can report it again later.";
    private static final String DUPLICATE_REPORT_MESSAGE = "You already reported this and it is waiting for review";
    private static final String OWN_CONTENT_MESSAGE = "You cannot report your own content";
    private static final String NAME_SEPARATOR = ", ";

    private final ContentReportRepository contentReportRepository;
    private final PlaylistRepository playlistRepository;
    private final PlaylistMembershipRepository playlistMembershipRepository;
    private final MemberRepository memberRepository;
    private final ChatMessageRepository chatMessageRepository;
    private final UserRepository userRepository;
    private final PlaylistAccessService playlistAccessService;
    private final AbuseVisibilityEvents abuseVisibilityEvents;
    private final SimpMessagingTemplate messagingTemplate;
    private final ObjectMapper objectMapper;

    public void reportPlaylist(Long playlistId, SubmitContentReportRequest request) {
        User reporter = SecurityUtils.getCurrentUser();
        Playlist playlist = playlistRepository.findById(playlistId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.PLAYLIST, playlistId));
        // A playlist the caller cannot read answers exactly as a missing one.
        if (!playlistAccessService.canRead(playlist, reporter)) {
            throw new ResourceNotFoundException(ResourceType.PLAYLIST, playlistId);
        }
        if (playlist.isOwnedBy(reporter)) {
            throw new ConflictException(OWN_CONTENT_MESSAGE);
        }

        save(reporter, request, ContentReportTargetType.PLAYLIST, playlistId, null,
                Objects.requireNonNullElse(playlist.getName(), ""), playlist.getDescription());
    }

    public void reportUser(Long userId, SubmitContentReportRequest request) {
        User reporter = SecurityUtils.getCurrentUser();
        if (reporter.getId().equals(userId)) {
            throw new ConflictException(OWN_CONTENT_MESSAGE);
        }
        User target = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.USER, userId));

        Optional<Member> sharedGroupMember = memberRepository.findByUser(target)
                .filter(member -> member.getGroup().getMembers().stream()
                        .anyMatch(other -> other.getUser().getId().equals(reporter.getId())));
        List<PlaylistMembership> targetMemberships = playlistMembershipRepository.findByUserId(userId);
        List<PlaylistMembership> sharedPlaylistMemberships = targetMemberships.stream()
                .filter(membership -> playlistMembershipRepository
                        .existsByPlaylistIdAndUserId(membership.getPlaylist().getId(), reporter.getId()))
                .toList();
        boolean ownsListedPlaylist = targetMemberships.stream()
                .map(PlaylistMembership::getPlaylist)
                .anyMatch(playlist -> playlist.isOwnedBy(target) && playlist.isPublic()
                        && !playlist.isHiddenFromExplore());

        if (sharedGroupMember.isEmpty() && sharedPlaylistMemberships.isEmpty() && !ownsListedPlaylist) {
            throw new ResourceNotFoundException(ResourceType.USER, userId);
        }

        String displayNames = Stream.concat(
                        sharedGroupMember.stream().map(Member::getDisplayName),
                        sharedPlaylistMemberships.stream().map(PlaylistMembership::getDisplayName))
                .filter(name -> name != null && !name.isBlank() && !name.equals(target.getUsername()))
                .distinct()
                .collect(Collectors.joining(NAME_SEPARATOR));

        save(reporter, request, ContentReportTargetType.USER, userId, userId,
                target.getUsername(), displayNames.isEmpty() ? null : displayNames);
    }

    public void reportChatMessage(Long groupId, Long messageId, SubmitContentReportRequest request) {
        User reporter = SecurityUtils.getCurrentUser();
        ChatMessage message = chatMessageRepository.findById(messageId)
                .filter(candidate -> candidate.getGroup().getId().equals(groupId))
                .filter(candidate -> candidate.getGroup().getMembers().stream()
                        .anyMatch(member -> member.getUser().getId().equals(reporter.getId())))
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.CHAT_MESSAGE, messageId));
        User sender = message.getSender();
        if (sender.getId().equals(reporter.getId())) {
            throw new ConflictException(OWN_CONTENT_MESSAGE);
        }
        String senderDisplayName = message.getGroup().getMembers().stream()
                .filter(member -> member.getUser().getId().equals(sender.getId()))
                .map(Member::getDisplayName)
                .findFirst()
                .orElse(sender.getUsername());

        save(reporter, request, ContentReportTargetType.CHAT_MESSAGE, messageId, sender.getId(),
                message.getContent(), senderDisplayName);
    }

    @Transactional(readOnly = true)
    public AdminContentReportPageDTO reviewQueue(Integer page, Integer size) {
        int resolvedPage = resolvePage(page);
        int pageSize = resolvePageSize(size);
        Page<ReportedTarget> targets = contentReportRepository.findReportedTargets(
                ContentReportStatus.OPEN, PageRequest.of(resolvedPage, pageSize));
        List<AdminContentReportItemDTO> items = targets.getContent().stream()
                .map(this::toItem)
                .toList();
        return new AdminContentReportPageDTO(
                items, resolvedPage, pageSize, targets.getTotalElements(), targets.getTotalPages());
    }

    public void resolve(ContentReportTargetType targetType, Long targetId) {
        close(targetType, targetId, ContentReportStatus.UPHELD);
    }

    public void dismiss(ContentReportTargetType targetType, Long targetId) {
        close(targetType, targetId, ContentReportStatus.DISMISSED);
    }

    public void hidePlaylist(Long playlistId) {
        Playlist playlist = playlistRepository.findById(playlistId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.PLAYLIST, playlistId));
        close(ContentReportTargetType.PLAYLIST, playlistId, ContentReportStatus.UPHELD);
        playlist.setHiddenFromExplore(true);
    }

    public void deleteChatMessage(Long messageId) {
        ChatMessage message = chatMessageRepository.findById(messageId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.CHAT_MESSAGE, messageId));
        close(ContentReportTargetType.CHAT_MESSAGE, messageId, ContentReportStatus.UPHELD);
        Long groupId = message.getGroup().getId();
        chatMessageRepository.delete(message);
        announceDeletionAfterCommit(groupId, messageId);
    }

    private void save(User reporter, SubmitContentReportRequest request, ContentReportTargetType targetType,
                      Long targetId, Long targetUserId, String label, String detail) {
        if (contentReportRepository.existsByReporterIdAndTargetTypeAndTargetIdAndStatus(
                reporter.getId(), targetType, targetId, ContentReportStatus.OPEN)) {
            throw new ConflictException(DUPLICATE_REPORT_MESSAGE);
        }
        Instant now = Instant.now();
        if (contentReportRepository.existsByReporterIdAndTargetTypeAndTargetIdAndStatusAndResolvedAtAfter(
                reporter.getId(), targetType, targetId, ContentReportStatus.DISMISSED,
                now.minus(Duration.ofDays(DISMISSED_REPORT_COOLDOWN_DAYS)))) {
            throw new ConflictException(DISMISSED_COOLDOWN_MESSAGE);
        }
        if (contentReportRepository.countByReporterIdAndCreatedAtAfter(
                reporter.getId(), now.minus(DAILY_REPORT_WINDOW)) >= MAX_REPORTS_PER_DAY) {
            throw new RateLimitExceededException(DAILY_LIMIT_MESSAGE);
        }
        ContentReport report = new ContentReport();
        report.setReporter(reporter);
        report.setTargetType(targetType);
        report.setTargetId(targetId);
        report.setTargetUserId(targetUserId);
        report.setTargetLabel(label);
        report.setTargetDetail(detail);
        report.setMessage(request.message().strip());
        report.setCreatedAt(now);
        contentReportRepository.save(report);

        abuseVisibilityEvents.recordContentReportSubmitted(reporter.getId(), targetType, targetId);
    }

    private void close(ContentReportTargetType targetType, Long targetId, ContentReportStatus outcome) {
        List<ContentReport> openReports = contentReportRepository
                .findByTargetTypeAndTargetIdAndStatus(targetType, targetId, ContentReportStatus.OPEN);
        if (openReports.isEmpty()) {
            throw new ConflictException("There are no open reports on this item");
        }
        Instant closedAt = Instant.now();
        openReports.forEach(report -> report.close(outcome, closedAt));
    }

    private static int resolvePage(Integer page) {
        if (page == null) {
            return FIRST_QUEUE_PAGE;
        }
        if (page < FIRST_QUEUE_PAGE) {
            throw new IllegalArgumentException("Page must be " + FIRST_QUEUE_PAGE + " or greater");
        }
        return page;
    }

    private static int resolvePageSize(Integer size) {
        if (size == null) {
            return DEFAULT_QUEUE_PAGE_SIZE;
        }
        if (size < MINIMUM_QUEUE_PAGE_SIZE || size > MAXIMUM_QUEUE_PAGE_SIZE) {
            throw new IllegalArgumentException("Page size must be between "
                    + MINIMUM_QUEUE_PAGE_SIZE + " and " + MAXIMUM_QUEUE_PAGE_SIZE);
        }
        return size;
    }

    private AdminContentReportItemDTO toItem(ReportedTarget target) {
        List<ContentReport> reports = contentReportRepository
                .findByTargetTypeAndTargetIdAndStatusOrderByCreatedAtAscIdAsc(
                        target.getTargetType(), target.getTargetId(), ContentReportStatus.OPEN);
        ContentReport latest = reports.getLast();
        List<ContentReportEntryDTO> entries = reports.stream()
                .map(report -> new ContentReportEntryDTO(report.getMessage(), report.getCreatedAt()))
                .toList();

        String ownerUsername = null;
        Optional<User> account;
        boolean targetExists;
        List<String> pictureUrls = List.of();
        switch (target.getTargetType()) {
            case PLAYLIST -> {
                Optional<Playlist> playlist = playlistRepository.findById(target.getTargetId());
                targetExists = playlist.isPresent();
                account = playlist.map(Playlist::getOwner)
                        .or(() -> Optional.ofNullable(latest.getTargetUserId()).flatMap(userRepository::findById));
                ownerUsername = account.map(User::getUsername).orElse(null);
            }
            case CHAT_MESSAGE -> {
                Optional<ChatMessage> message = chatMessageRepository.findById(target.getTargetId());
                targetExists = message.isPresent();
                account = message.map(ChatMessage::getSender)
                        .or(() -> Optional.ofNullable(latest.getTargetUserId()).flatMap(userRepository::findById));
                ownerUsername = account.map(User::getUsername).orElse(null);
            }
            default -> {
                account = userRepository.findById(target.getTargetId());
                targetExists = account.isPresent();
                pictureUrls = account.map(this::picturesOf).orElseGet(List::of);
            }
        }

        return new AdminContentReportItemDTO(
                target.getTargetType(),
                target.getTargetId(),
                latest.getTargetLabel(),
                latest.getTargetDetail(),
                ownerUsername,
                targetExists,
                account.map(User::getId).orElse(null),
                account.map(User::isSuspended).orElse(false),
                account.map(User::isChatMuted).orElse(false),
                pictureUrls,
                reports.getFirst().getCreatedAt(),
                entries);
    }

    private List<String> picturesOf(User user) {
        String uploadedAvatar = user.getAvatarImage() != null && user.getAvatarImage().length > 0
                ? "/api/users/" + user.getId() + "/avatar"
                : null;
        return Stream.of(
                        Stream.of(user.getImageUrl(), uploadedAvatar),
                        memberRepository.findByUser(user).stream().map(Member::getAvatarUrl),
                        playlistMembershipRepository.findByUserId(user.getId()).stream()
                                .map(PlaylistMembership::getAvatarUrl))
                .flatMap(stream -> stream)
                .filter(url -> url != null && !url.isBlank())
                .distinct()
                .toList();
    }

    // Open chats drop the message only once the deletion is durable.
    private void announceDeletionAfterCommit(Long groupId, Long messageId) {
        String payload = objectMapper.writeValueAsString(Map.of("deletedMessageId", messageId));
        Runnable announce = () -> messagingTemplate.convertAndSend(GroupDestinations.chatTopic(groupId), payload);
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            announce.run();
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                announce.run();
            }
        });
    }
}

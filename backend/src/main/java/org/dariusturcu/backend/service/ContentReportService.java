package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.exception.ResourceType;
import org.dariusturcu.backend.model.group.ChatMessage;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.moderation.AdminContentReportItemDTO;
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
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.util.SecurityUtils;
import org.dariusturcu.backend.websocket.GroupDestinations;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.LinkedHashMap;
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

    private static final String DUPLICATE_REPORT_MESSAGE = "You already reported this and it is waiting for review";
    private static final String OWN_CONTENT_MESSAGE = "You cannot report your own content";
    private static final String NAME_SEPARATOR = ", ";

    private record TargetKey(ContentReportTargetType targetType, Long targetId) {
    }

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
        playlistAccessService.requireRead(playlist, reporter);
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
    public List<AdminContentReportItemDTO> reviewQueue() {
        // Oldest first, so the report closest to the review deadline leads.
        Map<TargetKey, List<ContentReport>> reportsByTarget = contentReportRepository
                .findByStatusOrderByCreatedAtAscIdAsc(ContentReportStatus.OPEN).stream()
                .collect(Collectors.groupingBy(
                        report -> new TargetKey(report.getTargetType(), report.getTargetId()),
                        LinkedHashMap::new,
                        Collectors.toList()));
        return reportsByTarget.entrySet().stream()
                .map(entry -> toItem(entry.getKey(), entry.getValue()))
                .toList();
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
        ContentReport report = new ContentReport();
        report.setReporter(reporter);
        report.setTargetType(targetType);
        report.setTargetId(targetId);
        report.setTargetUserId(targetUserId);
        report.setTargetLabel(label);
        report.setTargetDetail(detail);
        report.setMessage(request.message().strip());
        report.setCreatedAt(Instant.now());
        contentReportRepository.save(report);

        abuseVisibilityEvents.recordContentReportSubmitted(reporter.getId(), targetType, targetId);
    }

    private void close(ContentReportTargetType targetType, Long targetId, ContentReportStatus outcome) {
        List<ContentReport> openReports = contentReportRepository
                .findByTargetTypeAndTargetIdAndStatus(targetType, targetId, ContentReportStatus.OPEN);
        if (openReports.isEmpty()) {
            throw new ConflictException("There are no open reports on this item");
        }
        openReports.forEach(report -> report.setStatus(outcome));
    }

    private AdminContentReportItemDTO toItem(TargetKey target, List<ContentReport> reports) {
        ContentReport latest = reports.getLast();
        List<ContentReportEntryDTO> entries = reports.stream()
                .map(report -> new ContentReportEntryDTO(report.getMessage(), report.getCreatedAt()))
                .toList();

        String ownerUsername = null;
        Optional<User> account;
        boolean targetExists;
        List<String> pictureUrls = List.of();
        switch (target.targetType()) {
            case PLAYLIST -> {
                Optional<Playlist> playlist = playlistRepository.findById(target.targetId());
                targetExists = playlist.isPresent();
                account = playlist.map(Playlist::getOwner);
                ownerUsername = account.map(User::getUsername).orElse(null);
            }
            case CHAT_MESSAGE -> {
                Optional<ChatMessage> message = chatMessageRepository.findById(target.targetId());
                targetExists = message.isPresent();
                account = message.map(ChatMessage::getSender);
                ownerUsername = account.map(User::getUsername).orElse(null);
            }
            default -> {
                account = userRepository.findById(target.targetId());
                targetExists = account.isPresent();
                pictureUrls = account.map(this::picturesOf).orElseGet(List::of);
            }
        }

        return new AdminContentReportItemDTO(
                target.targetType(),
                target.targetId(),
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
        return Stream.concat(
                        Stream.of(user.getImageUrl()),
                        Stream.concat(
                                memberRepository.findByUser(user).stream().map(Member::getAvatarUrl),
                                playlistMembershipRepository.findByUserId(user.getId()).stream()
                                        .map(PlaylistMembership::getAvatarUrl)))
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

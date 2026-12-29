package org.dariusturcu.backend.service;

import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.RateLimitExceededException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.exception.ResourceType;
import org.dariusturcu.backend.model.group.AudioCheckStatus;
import org.dariusturcu.backend.model.group.AudioCheckStatusRequest;
import org.dariusturcu.backend.model.group.CreateGroupRequest;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupDetailDTO;
import org.dariusturcu.backend.model.group.GroupInvitePreviewDTO;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.group.JoinGroupRequest;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.group.PlayMode;
import org.dariusturcu.backend.model.group.UpdateGroupSettingsRequest;
import org.dariusturcu.backend.model.mapper.GroupMapper;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.ratelimit.RateLimiterRegistry;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.MemberRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.security.util.SecurityUtils;
import org.dariusturcu.backend.websocket.GroupBroadcastEvent;
import org.dariusturcu.backend.websocket.GroupEventType;
import org.dariusturcu.backend.websocket.GroupMemberRemovedEvent;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import java.util.stream.Collectors;

@Service
@Transactional
public class GroupService {

    private static final String NOT_A_MEMBER_MESSAGE = "You are not a member of this group";
    private static final Duration PRE_SESSION_WINDOW = Duration.ofMinutes(30);
    private static final Duration VOICE_DISCONNECT_GRACE = Duration.ofMinutes(2);

    static final int MAX_JOIN_CODE_ATTEMPTS_PER_WINDOW = 10;
    static final Duration JOIN_CODE_ATTEMPT_WINDOW = Duration.ofMinutes(10);

    private static final DjMode DEFAULT_DJ_MODE = DjMode.ROTATING;
    private static final PlayMode DEFAULT_PLAY_MODE = PlayMode.ROOM;
    private static final int MIN_WIN_CONDITION_CARD_COUNT = 5;

    private final GroupRepository groupRepository;
    private final MemberRepository memberRepository;
    private final GameSessionRepository gameSessionRepository;
    private final PlaylistRepository playlistRepository;
    private final GroupMapper groupMapper;
    private final ApplicationEventPublisher eventPublisher;
    private final PlaylistAccessService playlistAccessService;
    private final GameSessionAdmissionGuard admissionGuard;
    private final InviteCodeGenerator inviteCodeGenerator;
    private final GroupSessionStateService groupSessionStateService;
    private final SessionStartService sessionStartService;
    private final RemotePlayModeAllowlist remotePlayModeAllowlist;

    public GroupService(GroupRepository groupRepository,
                        MemberRepository memberRepository,
                        GameSessionRepository gameSessionRepository,
                        PlaylistRepository playlistRepository,
                        GroupMapper groupMapper,
                        ApplicationEventPublisher eventPublisher,
                        PlaylistAccessService playlistAccessService,
                        GameSessionAdmissionGuard admissionGuard,
                        InviteCodeGenerator inviteCodeGenerator,
                        GroupSessionStateService groupSessionStateService,
                        SessionStartService sessionStartService,
                        RemotePlayModeAllowlist remotePlayModeAllowlist) {
        this.groupRepository = groupRepository;
        this.memberRepository = memberRepository;
        this.gameSessionRepository = gameSessionRepository;
        this.playlistRepository = playlistRepository;
        this.groupMapper = groupMapper;
        this.eventPublisher = eventPublisher;
        this.playlistAccessService = playlistAccessService;
        this.admissionGuard = admissionGuard;
        this.inviteCodeGenerator = inviteCodeGenerator;
        this.groupSessionStateService = groupSessionStateService;
        this.sessionStartService = sessionStartService;
        this.remotePlayModeAllowlist = remotePlayModeAllowlist;
    }

    // Join codes are short enough to guess, so each user gets a few tries per window.
    private final RateLimiterRegistry joinCodeAttemptLimiter =
            new RateLimiterRegistry(MAX_JOIN_CODE_ATTEMPTS_PER_WINDOW, JOIN_CODE_ATTEMPT_WINDOW);

    public GroupDetailDTO createGroup(CreateGroupRequest request) {
        User creator = SecurityUtils.getCurrentUser();
        List<GroupBroadcastEvent> leaveEvents = List.of();
        if (request.shouldReplaceCurrentGroup()) {
            Optional<Member> currentMembership = memberRepository.findByUser(creator);
            if (currentMembership.isPresent()) {
                Long currentGroupId = currentMembership.get().getGroup().getId();
                Group currentGroup = groupRepository.findByIdForUpdate(currentGroupId)
                        .orElse(currentMembership.get().getGroup());
                leaveEvents = leaveCurrentGroupForReplacement(currentGroup, creator);
            }
        } else {
            requireNoActiveMembership(creator);
        }

        Instant now = Instant.now();
        Group group = new Group();
        group.setInviteCode(UUID.randomUUID().toString());
        group.setJoinCode(inviteCodeGenerator.groupJoinCode(groupRepository::existsByJoinCode));
        group.setStatus(GroupStatus.OPEN);
        group.setPlayMode(DEFAULT_PLAY_MODE);
        group.setDjMode(DEFAULT_DJ_MODE);
        group.setWinConditionCardCount(MIN_WIN_CONDITION_CARD_COUNT);
        group.setCreatedAt(now);
        group.setExpiresAt(now.plus(PRE_SESSION_WINDOW));

        Member adminMember = newMember(creator, request.displayName(), request.avatarUrl(), true, now);
        group.addMember(adminMember);

        Group savedGroup = groupRepository.save(group);
        leaveEvents.forEach(eventPublisher::publishEvent);
        return groupMapper.toDetailDTO(savedGroup);
    }

    public GroupDetailDTO joinGroup(JoinGroupRequest request) {
        User user = SecurityUtils.getCurrentUser();

        boolean hasInviteCode = request.inviteCode() != null && !request.inviteCode().isBlank();
        boolean hasJoinCode = request.joinCode() != null && !request.joinCode().isBlank();
        if (hasInviteCode == hasJoinCode) {
            throw new IllegalArgumentException("Provide exactly one of inviteCode or joinCode");
        }
        if (hasJoinCode && !joinCodeAttemptLimiter.tryConsume(String.valueOf(user.getId()))) {
            throw new RateLimitExceededException("Too many join code attempts. Wait a few minutes and try again.");
        }

        Optional<Member> currentMembership = memberRepository.findByUser(user);
        boolean replacingGroup = request.shouldReplaceCurrentGroup() && currentMembership.isPresent();

        Group group;
        Group currentGroup = null;

        if (replacingGroup) {
            Group targetLookup = hasInviteCode
                    ? groupRepository.findByInviteCode(request.inviteCode())
                            .orElseThrow(() -> new ResourceNotFoundException(
                                    "Invite code {" + request.inviteCode() + "} not found"))
                    : groupRepository.findByJoinCode(request.joinCode().toUpperCase())
                            .orElseThrow(() -> new ResourceNotFoundException(
                                    "Join code {" + request.joinCode() + "} not found"));

            Long currentGroupId = currentMembership.get().getGroup().getId();
            Long targetGroupId = targetLookup.getId();

            if (currentGroupId.equals(targetGroupId)) {
                return groupMapper.toDetailDTO(targetLookup);
            }

            Long firstId = Math.min(currentGroupId, targetGroupId);
            Long secondId = Math.max(currentGroupId, targetGroupId);

            Group firstLocked = groupRepository.findByIdForUpdate(firstId)
                    .orElseThrow(() -> new ConflictException("Group is no longer available"));
            Group secondLocked = groupRepository.findByIdForUpdate(secondId)
                    .orElseThrow(() -> new ConflictException("Group is no longer available"));

            currentGroup = currentGroupId.equals(firstId) ? firstLocked : secondLocked;
            group = targetGroupId.equals(firstId) ? firstLocked : secondLocked;
        } else {
            group = hasInviteCode
                    ? groupRepository.findByInviteCodeForUpdate(request.inviteCode())
                            .orElseThrow(() -> new ResourceNotFoundException(
                                    "Invite code {" + request.inviteCode() + "} not found"))
                    : groupRepository.findByJoinCodeForUpdate(request.joinCode().toUpperCase())
                            .orElseThrow(() -> new ResourceNotFoundException(
                                    "Join code {" + request.joinCode() + "} not found"));

            if (currentMembership.isPresent()) {
                Group callerGroup = currentMembership.get().getGroup();
                if (callerGroup.getId().equals(group.getId())) {
                    return groupMapper.toDetailDTO(group);
                }
                throw new ConflictException("You are already in a group. Leave it first, then join this one.");
            }
        }

        if (group.getRemovedUserIds().contains(user.getId())) {
            throw new ConflictException("You were removed from this group");
        }
        if (group.getStatus() == GroupStatus.LOCKED) {
            throw new ConflictException("This group has already started a game session");
        }
        if (group.isFull()) {
            throw new ConflictException("This group is full");
        }

        List<GroupBroadcastEvent> leaveEvents = currentGroup != null
                ? leaveCurrentGroupForReplacement(currentGroup, user)
                : List.of();

        Member member = newMember(user, request.displayName(), request.avatarUrl(), false, Instant.now());
        group.addMember(member);

        Group savedGroup = groupRepository.save(group);
        leaveEvents.forEach(eventPublisher::publishEvent);
        GroupDetailDTO result = groupMapper.toDetailDTO(savedGroup);
        eventPublisher.publishEvent(new GroupBroadcastEvent(GroupEventType.MEMBER_JOINED, result));
        return result;
    }

    @Transactional(readOnly = true)
    public GroupInvitePreviewDTO getInvitePreview(String inviteCode) {
        Group group = groupRepository.findByInviteCode(inviteCode)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Invite code {" + inviteCode + "} not found"));
        return groupMapper.toInvitePreviewDTO(group);
    }

    // Checks membership with two existence queries, for callers that need no group data.
    @Transactional(readOnly = true)
    public void requireCurrentUserMembership(Long groupId) {
        if (!groupRepository.existsById(groupId)) {
            throw new ResourceNotFoundException(ResourceType.GROUP, groupId);
        }
        if (!memberRepository.existsByGroupIdAndUserId(groupId, SecurityUtils.getCurrentUserId())) {
            throw new AccessDeniedException(NOT_A_MEMBER_MESSAGE);
        }
    }

    @Transactional(readOnly = true)
    public GroupDetailDTO getGroup(Long groupId) {
        Group group = findGroup(groupId);
        requireMembership(group, SecurityUtils.getCurrentUser());
        return groupMapper.toDetailDTO(group);
    }

    @Transactional(readOnly = true)
    public Optional<GroupDetailDTO> getActiveMembership() {
        User user = SecurityUtils.getCurrentUser();
        return memberRepository.findByUser(user)
                .map(Member::getGroup)
                .map(groupMapper::toDetailDTO);
    }

    public GroupDetailDTO updateGroupSettings(Long groupId, UpdateGroupSettingsRequest request) {
        Group group = groupRepository.findByIdForUpdate(groupId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.GROUP, groupId));
        if (group.getStatus() != GroupStatus.OPEN) {
            throw new ConflictException("Settings cannot change during the audio check or while a session is running");
        }
        requireAdmin(group, SecurityUtils.getCurrentUser());

        if (request.playMode() != null) {
            remotePlayModeAllowlist.requireAllowed(request.playMode(), SecurityUtils.getCurrentUser());
        }
        if (request.playMode() == PlayMode.REMOTE && group.getMembers().size() > Group.MAX_REMOTE_MEMBERS) {
            throw new ConflictException("Remote play holds at most " + Group.MAX_REMOTE_MEMBERS + " players");
        }
        if (request.playlistIds() != null) {
            Set<Playlist> playlists = request.playlistIds().stream()
                    .map(this::findAccessiblePlaylist)
                    .collect(Collectors.toSet());
            group.setPlaylists(playlists);
            group.setDifficultyTier(null);
        }
        if (request.difficultyTier() != null) {
            group.setDifficultyTier(request.difficultyTier());
            group.setPlaylists(new HashSet<>());
        }
        if (request.confirmedYearsOnly() != null) {
            group.setConfirmedYearsOnly(request.confirmedYearsOnly());
        }
        if (request.playMode() != null) {
            group.setPlayMode(request.playMode());
        }
        if (request.djMode() != null) {
            group.setDjMode(request.djMode());
        }
        if (request.fixedDjMemberId() != null && group.getDjMode() == DjMode.FIXED) {
            group.getMembers().stream()
                    .filter(member -> member.getId().equals(request.fixedDjMemberId()))
                    .findFirst()
                    .orElseThrow(() -> new ResourceNotFoundException(ResourceType.MEMBER, request.fixedDjMemberId()));
            group.setFixedDjMemberId(request.fixedDjMemberId());
        }
        applyTvChoice(group, request);
        if (request.winConditionCardCount() != null) {
            validateWinConditionCardCount(request.winConditionCardCount(), group.playingMembers().size());
            group.setWinConditionCardCount(request.winConditionCardCount());
        }

        Group savedGroup = groupRepository.save(group);
        GroupDetailDTO result = groupMapper.toDetailDTO(savedGroup);
        eventPublisher.publishEvent(new GroupBroadcastEvent(GroupEventType.SETTINGS_CHANGED, result));
        return result;
    }

    private void applyTvChoice(Group group, UpdateGroupSettingsRequest request) {
        if (group.getPlayMode() == PlayMode.REMOTE) {
            if (Boolean.TRUE.equals(request.tvEnabled())) {
                throw new ConflictException("A TV works in room mode only");
            }
            group.setTvMemberId(null);
        } else if (Boolean.TRUE.equals(request.tvEnabled())) {
            group.setTvMemberId(requireTvCandidate(group, request.tvMemberId()).getId());
        } else if (Boolean.FALSE.equals(request.tvEnabled())) {
            if (group.getMembers().size() > group.memberCapacity()) {
                throw new ConflictException("A game holds at most " + group.memberCapacity()
                        + " players. Remove a player before turning the TV off.");
            }
            group.setTvMemberId(null);
        }
        if (group.getTvMemberId() == null || !group.getTvMemberId().equals(group.getFixedDjMemberId())) {
            return;
        }
        if (group.getDjMode() == DjMode.FIXED) {
            throw new ConflictException("The TV cannot be the DJ. Choose another player.");
        }
        group.setFixedDjMemberId(null);
    }

    // The TV screen has no controls, so a host on it could not start a game or reach the settings.
    private Member requireTvCandidate(Group group, Long tvMemberId) {
        if (tvMemberId == null) {
            throw new IllegalArgumentException("Choose the player that is the TV");
        }
        Member candidate = group.getMembers().stream()
                .filter(member -> member.getId().equals(tvMemberId))
                .findFirst()
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.MEMBER, tvMemberId));
        if (candidate.isAdmin()) {
            throw new ConflictException("The host cannot be the TV, because the TV has no controls");
        }
        return candidate;
    }

    public GroupDetailDTO beginAudioCheck(Long groupId) {
        return groupSessionStateService.beginAudioCheck(groupId);
    }

    public GroupDetailDTO reportAudioCheckStatus(Long groupId, AudioCheckStatus status) {
        return reportAudioCheckStatus(groupId, status, null);
    }

    public GroupDetailDTO reportAudioCheckStatus(Long groupId, AudioCheckStatus status, String captureId) {
        if (status == AudioCheckStatus.CANNOT_SHARE) {
            throw new IllegalArgumentException("The browser capability report decides whether a member can share audio");
        }
        Group group = groupRepository.findByIdForUpdate(groupId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.GROUP, groupId));
        Member member = requireMembership(group, SecurityUtils.getCurrentUser());
        if (group.getStatus() != GroupStatus.AUDIO_CHECK) {
            throw new ConflictException("This group is not checking audio");
        }
        String normalizedCaptureId = AudioCheckStatusRequest.normalizeCaptureId(captureId);
        String activeCaptureId = member.getAudioCaptureId();
        if (status == AudioCheckStatus.NOT_SHARED && activeCaptureId != null && !activeCaptureId.equals(normalizedCaptureId)) {
            return groupMapper.toDetailDTO(group);
        }
        if (status == AudioCheckStatus.FAILED && member.getAudioCheckStatus() == AudioCheckStatus.OK
                && activeCaptureId != null && !activeCaptureId.equals(normalizedCaptureId)) {
            return groupMapper.toDetailDTO(group);
        }
        if (status == AudioCheckStatus.TESTING && member.getAudioCheckStatus() == AudioCheckStatus.OK
                && activeCaptureId != null && activeCaptureId.equals(normalizedCaptureId)) {
            return groupMapper.toDetailDTO(group);
        }
        if (member.getAudioCheckStatus() == status) {
            if ((status == AudioCheckStatus.OK || status == AudioCheckStatus.TESTING)
                    && normalizedCaptureId != null && !normalizedCaptureId.equals(activeCaptureId)) {
                member.setAudioCaptureId(normalizedCaptureId);
                return groupMapper.toDetailDTO(groupRepository.save(group));
            }
            return groupMapper.toDetailDTO(group);
        }
        member.setAudioCheckStatus(status);
        member.setAudioCaptureId(status == AudioCheckStatus.NOT_SHARED ? null : normalizedCaptureId);
        return saveAndBroadcast(group, GroupEventType.AUDIO_CHECK_UPDATED);
    }

    public GroupDetailDTO switchToFixedDj(Long groupId, Long memberId) {
        Group group = groupRepository.findByIdForUpdate(groupId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.GROUP, groupId));
        requireAdmin(group, SecurityUtils.getCurrentUser());
        if (group.getStatus() != GroupStatus.AUDIO_CHECK) {
            throw new ConflictException("This group is not checking audio");
        }
        Member target = group.getMembers().stream()
                .filter(candidate -> candidate.getId().equals(memberId))
                .findFirst()
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.MEMBER, memberId));
        if (!target.isConnected() || target.effectiveAudioCheckStatus() != AudioCheckStatus.OK) {
            throw new ConflictException("Only a connected member whose audio share passed the test can be the fixed DJ");
        }
        group.setDjMode(DjMode.FIXED);
        group.setFixedDjMemberId(target.getId());
        return saveAndBroadcast(group, GroupEventType.AUDIO_CHECK_UPDATED);
    }

    public GroupDetailDTO cancelAudioCheck(Long groupId) {
        Group group = groupRepository.findByIdForUpdate(groupId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.GROUP, groupId));
        requireAdmin(group, SecurityUtils.getCurrentUser());
        if (group.getStatus() != GroupStatus.AUDIO_CHECK) {
            throw new ConflictException("This group is not checking audio");
        }
        group.setStatus(GroupStatus.OPEN);
        resetAudioCheckStatuses(group);
        return saveAndBroadcast(group, GroupEventType.AUDIO_CHECK_CANCELLED);
    }

    public GroupDetailDTO startGameAfterAudioCheck(Long groupId) {
        Group group = groupRepository.findByIdForUpdate(groupId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.GROUP, groupId));
        requireAdmin(group, SecurityUtils.getCurrentUser());
        if (group.getStatus() != GroupStatus.AUDIO_CHECK) {
            throw new ConflictException("This group is not checking audio");
        }
        String blockingReason = AudioCheckRules.blockingReason(group);
        if (blockingReason != null) {
            throw new ConflictException(blockingReason);
        }
        return startGameSession(groupId);
    }

    public GroupDetailDTO startGameSession(Long groupId) {
        admissionGuard.requireAdmissionCapacity();
        Group group = groupRepository.findByIdForUpdate(groupId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.GROUP, groupId));
        if (group.getStatus() == GroupStatus.LOCKED) {
            throw new ConflictException("A session is already running for this group");
        }
        requireAdmin(group, SecurityUtils.getCurrentUser());
        remotePlayModeAllowlist.requireAllowed(group.getPlayMode(), SecurityUtils.getCurrentUser());

        group.setStatus(GroupStatus.LOCKED);
        group.setExpiresAt(null);

        Group savedGroup = groupRepository.save(group);
        GroupDetailDTO result = groupMapper.toDetailDTO(savedGroup);
        eventPublisher.publishEvent(new GroupBroadcastEvent(GroupEventType.GAME_SESSION_STARTED, result));
        sessionStartService.startSession(groupId);
        return result;
    }

    private void resetAudioCheckStatuses(Group group) {
        group.getMembers().forEach(member -> {
            member.setAudioCheckStatus(AudioCheckStatus.NOT_SHARED);
            member.setAudioCaptureId(null);
        });
    }

    private GroupDetailDTO saveAndBroadcast(Group group, GroupEventType eventType) {
        Group savedGroup = groupRepository.save(group);
        GroupDetailDTO result = groupMapper.toDetailDTO(savedGroup);
        eventPublisher.publishEvent(new GroupBroadcastEvent(eventType, result));
        return result;
    }

    public GroupDetailDTO recordGameSessionEnded(Long groupId) {
        return groupSessionStateService.recordGameSessionEnded(groupId);
    }

    public void leaveGroup(Long groupId) {
        Group group = groupRepository.findByIdForUpdate(groupId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.GROUP, groupId));
        Member member = requireMembership(group, SecurityUtils.getCurrentUser());
        leaveMembership(group, member).forEach(eventPublisher::publishEvent);
    }

    public void leaveGroupMembershipIfPresent(Long groupId, Long userId) {
        Optional<Group> lockedGroup = groupRepository.findByIdForUpdate(groupId);
        if (lockedGroup.isEmpty()) {
            return;
        }
        Group group = lockedGroup.get();
        group.getMembers().stream()
                .filter(member -> member.getUser().getId().equals(userId))
                .findFirst()
                .ifPresent(member -> leaveMembership(group, member).forEach(eventPublisher::publishEvent));
    }

    // Account deletion hands the group over under the group lock and publishes no group event.
    public void removeMembershipOfDeletedUser(User user) {
        memberRepository.findByUser(user).ifPresent(member -> {
            Group group = lockGroup(member.getGroup().getId());
            boolean wasAdmin = member.isAdmin();
            group.removeMember(member);
            if (!wasAdmin || promoteEarliestMember(group).isPresent()) {
                groupRepository.save(group);
            } else {
                groupRepository.delete(group);
            }
            // The member row must be gone before the user is removed, or Hibernate nulls its user_id first.
            groupRepository.flush();
        });
    }

    private Optional<Member> promoteEarliestMember(Group group) {
        if (group.playingMembers().isEmpty()) {
            group.setTvMemberId(null);
        }
        List<Member> candidates = group.playingMembers();
        Optional<Member> nextAdmin = candidates.stream()
                .filter(member -> member.getUser().getAuthProvider() != AuthProvider.GUEST)
                .min(Comparator.comparing(Member::getJoinedAt))
                .or(() -> candidates.stream()
                        .min(Comparator.comparing(Member::getJoinedAt)));
        nextAdmin.ifPresent(member -> member.setAdmin(true));
        return nextAdmin;
    }

    private List<GroupBroadcastEvent> leaveMembership(Group group, Member member) {
        boolean wasAdmin = member.isAdmin();
        User leavingUser = member.getUser();
        boolean isGuest = leavingUser.getAuthProvider() == AuthProvider.GUEST;
        boolean hasActiveSession = gameSessionRepository.findByGroupId(group.getId()).isPresent();

        group.removeMember(member);

        if (!wasAdmin) {
            Group savedGroup = groupRepository.save(group);
            if (isGuest && !hasActiveSession) {
                groupRepository.flush();
                groupSessionStateService.removeGuestOfRemovedMember(group.getId(), leavingUser.getId(), false);
            }
            return List.of(new GroupBroadcastEvent(
                    GroupEventType.MEMBER_LEFT, groupMapper.toDetailDTO(savedGroup)));
        }

        if (promoteEarliestMember(group).isPresent()) {
            Group savedGroup = groupRepository.save(group);
            if (isGuest && !hasActiveSession) {
                groupRepository.flush();
                groupSessionStateService.removeGuestOfRemovedMember(group.getId(), leavingUser.getId(), false);
            }
            GroupDetailDTO result = groupMapper.toDetailDTO(savedGroup);
            return List.of(
                    new GroupBroadcastEvent(GroupEventType.MEMBER_LEFT, result),
                    new GroupBroadcastEvent(GroupEventType.ADMIN_CHANGED, result));
        }

        if (!hasActiveSession) {
            if (isGuest) {
                groupRepository.flush();
                groupSessionStateService.removeGuestOfRemovedMember(group.getId(), leavingUser.getId(), false);
            }
            groupRepository.delete(group);
        }
        // Keep the empty group while a session exists to satisfy its foreign key;
        // session abandonment purges the session and reopens or cleans up the group.
        return List.of();
    }

    private List<GroupBroadcastEvent> leaveCurrentGroupForReplacement(Group currentGroup, User user) {
        Long currentGroupId = currentGroup.getId();
        Member currentMember = requireMembership(currentGroup, user);
        if (currentGroup.getStatus() == GroupStatus.LOCKED
                || gameSessionRepository.findByGroupId(currentGroupId).isPresent()) {
            throw new ConflictException("Cannot leave a group while a game session is running");
        }
        List<GroupBroadcastEvent> leaveEvents = leaveMembership(currentGroup, currentMember);
        groupRepository.flush();
        return leaveEvents;
    }

    // WebSocket listener entry point; resolves member by user ID without HTTP SecurityContext.
    public void disconnectMember(Long groupId, Long userId) {
        disconnectMember(groupId, userId, () -> false);
    }

    // Socket presence check runs under the group lock to avoid racing reconnects.
    public void disconnectMember(Long groupId, Long userId, BooleanSupplier hasOpenSocket) {
        Group group = lockGroup(groupId);
        if (hasOpenSocket.getAsBoolean()) {
            return;
        }
        Member member = requireMembershipByUserId(group, userId);
        setConnectedAndBroadcast(group, member, false);
    }

    public void reconnectMember(Long groupId, Long userId) {
        reconnectMember(groupId, userId, () -> true);
    }

    public void reconnectMember(Long groupId, Long userId, BooleanSupplier hasOpenSocket) {
        Group group = lockGroup(groupId);
        if (!hasOpenSocket.getAsBoolean()) {
            return;
        }
        Member member = requireMembershipByUserId(group, userId);
        setConnectedAndBroadcast(group, member, true);
    }

    public void changeMemberPicture(Long userId, String pictureUrl) {
        Optional<Long> groupId = memberRepository.findGroupIdByUserId(userId);
        if (groupId.isEmpty()) {
            return;
        }
        lockGroup(groupId.get());
        memberRepository.replaceAvatarUrlsOfUser(userId, pictureUrl);
        GroupDetailDTO result = groupMapper.toDetailDTO(findGroup(groupId.get()));
        eventPublisher.publishEvent(new GroupBroadcastEvent(GroupEventType.MEMBER_PICTURE_CHANGED, result));
    }

    public void changeMemberUsername(Long userId, String oldUsername, String newUsername) {
        Optional<Long> groupId = memberRepository.findGroupIdByUserId(userId);
        if (groupId.isEmpty()) {
            return;
        }
        lockGroup(groupId.get());
        memberRepository.replaceUsernameAsDisplayName(userId, oldUsername, newUsername);
        GroupDetailDTO result = groupMapper.toDetailDTO(findGroup(groupId.get()));
        eventPublisher.publishEvent(new GroupBroadcastEvent(GroupEventType.MEMBER_NAME_CHANGED, result));
    }

    @Transactional(readOnly = true)
    public boolean isGroupMember(Long groupId, Long userId) {
        return memberRepository.existsByGroupIdAndUserId(groupId, userId);
    }

    @Transactional(readOnly = true)
    public boolean isTvOfGroup(Long groupId, Long userId) {
        return memberRepository.existsTvOfGroup(groupId, userId);
    }

    private void setConnectedAndBroadcast(Group group, Member member, boolean connected) {
        if (member.isConnected() == connected) {
            return;
        }
        member.setConnected(connected);
        member.setDisconnectedAt(connected ? null : Instant.now());
        memberRepository.save(member);
        GroupDetailDTO result = groupMapper.toDetailDTO(group);
        eventPublisher.publishEvent(new GroupBroadcastEvent(GroupEventType.MEMBER_CONNECTION_CHANGED, result));
    }

    public GroupDetailDTO promoteMember(Long groupId, Long memberId) {
        Group group = lockGroup(groupId);
        Member currentAdmin = requireAdmin(group, SecurityUtils.getCurrentUser());

        if (currentAdmin.getId().equals(memberId)) {
            throw new IllegalArgumentException("This member is already the admin");
        }

        Member target = group.getMembers().stream()
                .filter(candidate -> candidate.getId().equals(memberId))
                .findFirst()
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.MEMBER, memberId));

        if (group.isTv(target)) {
            throw new ConflictException("The TV cannot be the host, because it has no controls");
        }

        currentAdmin.setAdmin(false);
        target.setAdmin(true);

        Group savedGroup = groupRepository.save(group);
        GroupDetailDTO result = groupMapper.toDetailDTO(savedGroup);
        eventPublisher.publishEvent(new GroupBroadcastEvent(GroupEventType.ADMIN_CHANGED, result));
        return result;
    }

    // Publishes GroupMemberRemovedEvent so open sockets close and re-check membership,
    // and so a removed player leaves a running game.
    public GroupDetailDTO removeMember(Long groupId, Long memberId) {
        Group group = lockGroup(groupId);
        Member admin = requireAdmin(group, SecurityUtils.getCurrentUser());

        if (admin.getId().equals(memberId)) {
            throw new IllegalArgumentException("Leave the group instead of removing yourself");
        }
        Member target = group.getMembers().stream()
                .filter(candidate -> candidate.getId().equals(memberId))
                .findFirst()
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.MEMBER, memberId));
        User removedUser = target.getUser();

        group.removeMember(target);
        group.getRemovedUserIds().add(removedUser.getId());

        Group savedGroup = groupRepository.save(group);
        GroupDetailDTO result = groupMapper.toDetailDTO(savedGroup);
        eventPublisher.publishEvent(new GroupBroadcastEvent(GroupEventType.MEMBER_REMOVED, result));
        eventPublisher.publishEvent(new GroupMemberRemovedEvent(groupId, removedUser.getId()));
        return result;
    }

    // Tracks voice room roster presence; WebRTC signaling is relayed by VoiceSignalingController.
    public void joinVoice(Long groupId) {
        setVoicePresenceAndBroadcast(groupId, true);
    }

    public void leaveVoice(Long groupId) {
        setVoicePresenceAndBroadcast(groupId, false);
    }

    public void reportAudioCapability(Long groupId, boolean canShareAudio) {
        Group group = findGroup(groupId);
        Member member = requireMembership(group, SecurityUtils.getCurrentUser());
        member.setCanShareAudio(canShareAudio);
        memberRepository.save(member);
        if (group.getStatus() == GroupStatus.AUDIO_CHECK) {
            eventPublisher.publishEvent(new GroupBroadcastEvent(GroupEventType.AUDIO_CHECK_UPDATED, groupMapper.toDetailDTO(group)));
        }
    }

    private void setVoicePresenceAndBroadcast(Long groupId, boolean inVoice) {
        Group group = findGroup(groupId);
        Member member = requireMembership(group, SecurityUtils.getCurrentUser());
        member.setInVoice(inVoice);
        memberRepository.save(member);
        GroupDetailDTO result = groupMapper.toDetailDTO(group);
        eventPublisher.publishEvent(new GroupBroadcastEvent(GroupEventType.VOICE_PRESENCE_CHANGED, result));
    }

    public void dropStaleVoicePresence() {
        Instant cutoff = Instant.now().minus(VOICE_DISCONNECT_GRACE);
        for (Member member : memberRepository.findInVoiceDisconnectedBefore(cutoff)) {
            member.setInVoice(false);
            memberRepository.save(member);
            Group group = member.getGroup();
            eventPublisher.publishEvent(new GroupBroadcastEvent(GroupEventType.VOICE_PRESENCE_CHANGED, groupMapper.toDetailDTO(group)));
        }
    }

    @Transactional(readOnly = true)
    public boolean hasVoiceMembersAwaitingGrace() {
        return memberRepository.existsInVoiceDisconnected();
    }

    @Transactional(readOnly = true)
    public boolean hasGroups() {
        return groupRepository.count() > 0;
    }

    public void deleteExpiredGroups() {
        List<Group> expiredGroups = groupRepository.findByExpiresAtBefore(Instant.now());
        expiredGroups.forEach(groupSessionStateService::removeGuestsOfGroup);
        groupRepository.deleteAll(expiredGroups);
    }

    private Member newMember(User user, String requestedDisplayName, String requestedAvatarUrl,
                              boolean isAdmin, Instant joinedAt) {
        Member member = new Member();
        member.setUser(user);
        member.setDisplayName(resolveDisplayName(requestedDisplayName, user));
        member.setAvatarUrl(resolveAvatarUrl(requestedAvatarUrl, user));
        member.setAdmin(isAdmin);
        member.setConnected(true);
        member.setInVoice(false);
        member.setJoinedAt(joinedAt);
        return member;
    }

    private void requireNoActiveMembership(User user) {
        if (memberRepository.existsByUser(user)) {
            throw new ConflictException("You are already a member of a group");
        }
    }

    private Group findGroup(Long groupId) {
        return groupRepository.findById(groupId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.GROUP, groupId));
    }

    private Group lockGroup(Long groupId) {
        return groupRepository.findByIdForUpdate(groupId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.GROUP, groupId));
    }

    private Member requireMembership(Group group, User user) {
        return requireMembershipByUserId(group, user.getId());
    }

    private Member requireMembershipByUserId(Group group, Long userId) {
        return group.getMembers().stream()
                .filter(member -> member.getUser().getId().equals(userId))
                .findFirst()
                .orElseThrow(() -> new AccessDeniedException(NOT_A_MEMBER_MESSAGE));
    }

    private Member requireAdmin(Group group, User user) {
        Member member = requireMembership(group, user);
        if (!member.isAdmin()) {
            throw new AccessDeniedException("Only the group admin can do this");
        }
        return member;
    }

    private Playlist findAccessiblePlaylist(Long playlistId) {
        Playlist playlist = playlistRepository.findById(playlistId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.PLAYLIST, playlistId));

        playlistAccessService.requireRead(playlist, SecurityUtils.getCurrentUser());
        return playlist;
    }

    private void validateWinConditionCardCount(int requestedCount, int memberCount) {
        int maxAllowed = WinConditionLimits.maximumCardCount(memberCount);

        if (requestedCount < MIN_WIN_CONDITION_CARD_COUNT || requestedCount > maxAllowed) {
            throw new IllegalArgumentException(
                    "Win-condition card count must be between " + MIN_WIN_CONDITION_CARD_COUNT
                            + " and " + maxAllowed + " for a group of this size");
        }
    }

    private String resolveDisplayName(String requested, User user) {
        return (requested != null && !requested.isBlank()) ? requested : user.getUsername();
    }

    private String resolveAvatarUrl(String requested, User user) {
        return (requested != null && !requested.isBlank()) ? requested : user.getPictureUrl();
    }
}

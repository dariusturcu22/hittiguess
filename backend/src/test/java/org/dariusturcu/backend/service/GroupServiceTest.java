package org.dariusturcu.backend.service;

import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.RateLimitExceededException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.model.group.CreateGroupRequest;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.PlayMode;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupDetailDTO;
import org.dariusturcu.backend.model.group.GroupInvitePreviewDTO;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.group.JoinGroupRequest;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.group.MemberDTO;
import org.dariusturcu.backend.model.group.UpdateGroupSettingsRequest;
import org.dariusturcu.backend.model.mapper.GroupMapper;
import org.dariusturcu.backend.model.mapper.PlaylistMapper;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.MemberRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.websocket.GroupBroadcastEvent;
import org.dariusturcu.backend.websocket.GroupEventType;
import org.dariusturcu.backend.websocket.GroupMemberRemovedEvent;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class GroupServiceTest {

    private static final String UNKNOWN_JOIN_CODE = "ZZZZ";
    private static final long FIRST_FILLER_USER_ID = 1000L;

    @Mock
    private GroupRepository groupRepository;
    @Mock
    private MemberRepository memberRepository;
    @Mock
    private GameSessionRepository gameSessionRepository;
    @Mock
    private PlaylistRepository playlistRepository;
    @Mock
    private ApplicationEventPublisher eventPublisher;
    @Mock
    private PlaylistAccessService playlistAccessService;
    @Mock
    private SessionStartService sessionStartService;

    private GroupMapper groupMapper;

    private GroupService groupService;
    private GuestService guestService;

    private User adminUser;
    private User otherUser;

    @BeforeEach
    void setUp() {
        adminUser = new User();
        adminUser.setId(1L);
        adminUser.setUsername("admin-user");
        adminUser.setImageUrl("admin-avatar.png");
        adminUser.setRole(Role.USER);

        otherUser = new User();
        otherUser.setId(2L);
        otherUser.setUsername("other-user");
        otherUser.setImageUrl("other-avatar.png");
        otherUser.setRole(Role.USER);

        groupMapper = new GroupMapper(new PlaylistMapper(null, null));
        guestService = org.mockito.Mockito.mock(GuestService.class);
        GroupSessionStateService groupSessionStateService = new GroupSessionStateService(
                groupRepository, groupMapper, eventPublisher, AdmissionGuards.unlimited(gameSessionRepository),
                guestService);
        groupService = new GroupService(groupRepository, memberRepository, gameSessionRepository, playlistRepository,
                groupMapper, eventPublisher, playlistAccessService, AdmissionGuards.unlimited(gameSessionRepository),
                new InviteCodeGenerator(), groupSessionStateService, sessionStartService,
                new RemotePlayModeAllowlist(RemotePlayModeAllowlist.ALL_ACCOUNTS));

        lenient().when(groupRepository.save(any(Group.class))).thenAnswer(invocation -> invocation.getArgument(0));
        lenient().when(memberRepository.save(any(Member.class))).thenAnswer(invocation -> invocation.getArgument(0));

        authenticateAs(adminUser);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private void authenticateAs(User user) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null)
        );
    }

    private Member memberOf(Group group, User user, boolean isAdmin, Instant joinedAt) {
        Member member = new Member();
        member.setId(user.getId() + 100);
        member.setUser(user);
        member.setDisplayName(user.getUsername());
        member.setAdmin(isAdmin);
        member.setConnected(true);
        member.setJoinedAt(joinedAt);
        group.addMember(member);
        return member;
    }

    private Group groupWithAdmin() {
        Group group = new Group();
        group.setId(10L);
        group.setInviteCode("invite-code");
        group.setJoinCode("ABCD");
        group.setStatus(GroupStatus.OPEN);
        group.setDjMode(DjMode.FIXED);
        group.setWinConditionCardCount(5);
        Instant now = Instant.now();
        group.setCreatedAt(now);
        group.setExpiresAt(now.plus(30, ChronoUnit.MINUTES));
        memberOf(group, adminUser, true, now);
        return group;
    }

    @Test
    void createGroupMakesCreatorAdminAndGeneratesCodes() {
        when(memberRepository.existsByUser(adminUser)).thenReturn(false);
        when(groupRepository.existsByJoinCode(anyString())).thenReturn(false);

        GroupDetailDTO result = groupService.createGroup(new CreateGroupRequest(null, null));

        assertThat(result.members()).hasSize(1);
        assertThat(result.members().getFirst().isAdmin()).isTrue();
        assertThat(result.members().getFirst().displayName()).isEqualTo("admin-user");
        assertThat(result.joinCode()).matches("^[A-Z]{4}$");
        assertThat(result.inviteCode()).isNotBlank();
        assertThat(result.status()).isEqualTo(GroupStatus.OPEN);
    }

    @Test
    void createGroupStartsInRotatingDjMode() {
        when(memberRepository.existsByUser(adminUser)).thenReturn(false);
        when(groupRepository.existsByJoinCode(anyString())).thenReturn(false);

        GroupDetailDTO result = groupService.createGroup(new CreateGroupRequest(null, null));

        assertThat(result.djMode()).isEqualTo(DjMode.ROTATING);
    }

    @Test
    void createGroupDefaultsToRoomPlayMode() {
        when(memberRepository.existsByUser(adminUser)).thenReturn(false);
        when(groupRepository.existsByJoinCode(anyString())).thenReturn(false);

        GroupDetailDTO result = groupService.createGroup(new CreateGroupRequest(null, null));

        assertThat(result.playMode()).isEqualTo(PlayMode.ROOM);
    }

    @Test
    void createGroupUsesRequestedDisplayNameAndAvatarWhenGiven() {
        when(memberRepository.existsByUser(adminUser)).thenReturn(false);
        when(groupRepository.existsByJoinCode(anyString())).thenReturn(false);

        GroupDetailDTO result = groupService.createGroup(new CreateGroupRequest("Custom Name", "custom.png"));

        assertThat(result.members().getFirst().displayName()).isEqualTo("Custom Name");
        assertThat(result.members().getFirst().avatarUrl()).isEqualTo("custom.png");
    }

    @Test
    void createGroupRejectsAUserAlreadyInAGroup() {
        when(memberRepository.existsByUser(adminUser)).thenReturn(true);

        assertThatThrownBy(() -> groupService.createGroup(new CreateGroupRequest(null, null)))
                .isInstanceOf(ConflictException.class);

        verify(groupRepository, never()).save(any());
    }

    @Test
    void joinCodeGenerationRetriesOnCollisionUntilAUniqueOneIsFound() {
        when(memberRepository.existsByUser(adminUser)).thenReturn(false);
        when(groupRepository.existsByJoinCode(anyString())).thenReturn(true, true, false);

        groupService.createGroup(new CreateGroupRequest(null, null));

        verify(groupRepository, times(3)).existsByJoinCode(anyString());
    }

    @Test
    void joinGroupRejectsAUserWhoAlreadyBelongsToADifferentGroup() {
        Group group = groupWithAdmin();
        Group otherGroup = new Group();
        otherGroup.setId(20L);
        Member membershipInOtherGroup = memberOf(otherGroup, otherUser, false, Instant.now());
        when(groupRepository.findByInviteCodeForUpdate("invite-code")).thenReturn(Optional.of(group));
        when(memberRepository.findByUser(otherUser)).thenReturn(Optional.of(membershipInOtherGroup));
        authenticateAs(otherUser);

        assertThatThrownBy(() -> groupService.joinGroup(new JoinGroupRequest("invite-code", null, null, null)))
                .isInstanceOf(ConflictException.class)
                .hasMessage("You are already in a group. Leave it first, then join this one.");
        assertThat(group.getMembers()).hasSize(1);
        verify(groupRepository, never()).save(any());
        verify(eventPublisher, never()).publishEvent(any());
    }

    @Test
    void joinGroupRejectsWhenBothCodesAreGiven() {
        authenticateAs(otherUser);

        assertThatThrownBy(() -> groupService.joinGroup(new JoinGroupRequest("invite", "JOIN", null, null)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void joinGroupRejectsWhenNeitherCodeIsGiven() {
        authenticateAs(otherUser);

        assertThatThrownBy(() -> groupService.joinGroup(new JoinGroupRequest(null, null, null, null)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void getInvitePreviewReturnsMemberCountAndMembersForAValidCode() {
        Group group = groupWithAdmin();
        when(groupRepository.findByInviteCode("invite-code")).thenReturn(Optional.of(group));

        GroupInvitePreviewDTO result = groupService.getInvitePreview("invite-code");

        assertThat(result.memberCount()).isEqualTo(1);
        assertThat(result.playMode()).isEqualTo(PlayMode.ROOM);
        assertThat(result.members()).hasSize(1);
        assertThat(result.members().getFirst().displayName()).isEqualTo("admin-user");
        assertThat(result.members().getFirst().isAdmin()).isTrue();
    }

    @Test
    void getInvitePreviewRejectsAnUnknownInviteCode() {
        when(groupRepository.findByInviteCode("unknown-code")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> groupService.getInvitePreview("unknown-code"))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void joinGroupByJoinCodeRejectsAGroupThatAlreadyStartedASession() {
        Group group = groupWithAdmin();
        group.setStatus(GroupStatus.LOCKED);
        when(groupRepository.findByJoinCodeForUpdate("ABCD")).thenReturn(Optional.of(group));
        authenticateAs(otherUser);

        assertThatThrownBy(() -> groupService.joinGroup(new JoinGroupRequest(null, "ABCD", null, null)))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void joinGroupByInviteLinkAddsAMemberDefaultingToAccountIdentity() {
        Group group = groupWithAdmin();
        when(groupRepository.findByInviteCodeForUpdate("invite-code")).thenReturn(Optional.of(group));
        authenticateAs(otherUser);

        GroupDetailDTO result = groupService.joinGroup(new JoinGroupRequest("invite-code", null, null, null));

        assertThat(result.members()).hasSize(2);
        assertThat(result.members().get(1).displayName()).isEqualTo("other-user");
        assertThat(result.members().get(1).isAdmin()).isFalse();
    }

    @Test
    void rejoiningTheCallersOwnGroupReturnsTheDetailWithoutAddingAMemberOrPublishingAnEvent() {
        Group group = groupWithAdmin();
        Member adminMember = group.getMembers().getFirst();
        when(groupRepository.findByInviteCodeForUpdate("invite-code")).thenReturn(Optional.of(group));
        when(memberRepository.findByUser(adminUser)).thenReturn(Optional.of(adminMember));

        GroupDetailDTO result = groupService.joinGroup(new JoinGroupRequest("invite-code", null, null, null));

        assertThat(result.members()).hasSize(1);
        assertThat(group.getMembers()).hasSize(1);
        verify(groupRepository, never()).save(any());
        verify(eventPublisher, never()).publishEvent(any());
    }

    @Test
    void aRemoteGroupRejectsAJoinPastTheRemoteLimit() {
        Group group = groupWithAdmin();
        group.setPlayMode(PlayMode.REMOTE);
        fillGroupTo(group, Group.MAX_REMOTE_MEMBERS);
        when(groupRepository.findByInviteCodeForUpdate("invite-code")).thenReturn(Optional.of(group));
        authenticateAs(otherUser);

        assertThatThrownBy(() -> groupService.joinGroup(new JoinGroupRequest("invite-code", null, null, null)))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("full");
        assertThat(group.getMembers()).hasSize(Group.MAX_REMOTE_MEMBERS);
    }

    @Test
    void aRoomGroupAcceptsItsLastFreeSlot() {
        Group group = groupWithAdmin();
        fillGroupTo(group, Group.MAX_ROOM_MEMBERS - 1);
        when(groupRepository.findByInviteCodeForUpdate("invite-code")).thenReturn(Optional.of(group));
        authenticateAs(otherUser);

        groupService.joinGroup(new JoinGroupRequest("invite-code", null, null, null));

        assertThat(group.getMembers()).hasSize(Group.MAX_ROOM_MEMBERS);
    }

    @Test
    void updateGroupSettingsRejectsRemotePlayForMoreThanTheRemoteLimit() {
        Group group = groupWithAdmin();
        fillGroupTo(group, Group.MAX_REMOTE_MEMBERS + 1);
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        assertThatThrownBy(() -> groupService.updateGroupSettings(
                10L, new UpdateGroupSettingsRequest(null, null, null, null, null, PlayMode.REMOTE)))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("Remote play");
        assertThat(group.getPlayMode()).isEqualTo(PlayMode.ROOM);
    }

    @Test
    void updateGroupSettingsAcceptsRemotePlayAtTheRemoteLimit() {
        Group group = groupWithAdmin();
        fillGroupTo(group, Group.MAX_REMOTE_MEMBERS);
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        GroupDetailDTO result = groupService.updateGroupSettings(
                10L, new UpdateGroupSettingsRequest(null, null, null, null, null, PlayMode.REMOTE));

        assertThat(result.playMode()).isEqualTo(PlayMode.REMOTE);
    }

    private void fillGroupTo(Group group, int memberCount) {
        for (int fillerNumber = group.getMembers().size(); fillerNumber < memberCount; fillerNumber++) {
            User filler = new User();
            filler.setId(FIRST_FILLER_USER_ID + fillerNumber);
            filler.setUsername("filler-" + fillerNumber);
            memberOf(group, filler, false, Instant.now());
        }
    }

    @Test
    void joinGroupRejectsAFullGroup() {
        Group group = groupWithAdmin();
        int remainingSlots = Group.MAX_ROOM_MEMBERS - group.getMembers().size();
        for (int fillerNumber = 0; fillerNumber < remainingSlots; fillerNumber++) {
            User filler = new User();
            filler.setId(FIRST_FILLER_USER_ID + fillerNumber);
            filler.setUsername("filler-" + fillerNumber);
            memberOf(group, filler, false, Instant.now());
        }
        when(groupRepository.findByInviteCodeForUpdate("invite-code")).thenReturn(Optional.of(group));
        authenticateAs(otherUser);

        assertThatThrownBy(() -> groupService.joinGroup(new JoinGroupRequest("invite-code", null, null, null)))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("full");
        assertThat(group.getMembers()).hasSize(Group.MAX_ROOM_MEMBERS);
        verify(eventPublisher, never()).publishEvent(any());
    }

    @Test
    void promoteMemberSwapsWhichMemberIsAdmin() {
        Group group = groupWithAdmin();
        Member secondMember = memberOf(group, otherUser, false, Instant.now());
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        GroupDetailDTO result = groupService.promoteMember(10L, secondMember.getId());

        assertThat(result.members().stream().filter(GroupServiceTest::isAdminMember).count()).isEqualTo(1);
        assertThat(secondMember.isAdmin()).isTrue();
        assertThat(group.getMembers().getFirst().isAdmin()).isFalse();
    }

    @Test
    void joinByCodeIsRefusedOnceTheAttemptLimitIsUsedUp() {
        when(groupRepository.findByJoinCodeForUpdate(UNKNOWN_JOIN_CODE)).thenReturn(Optional.empty());
        authenticateAs(otherUser);
        JoinGroupRequest guess = new JoinGroupRequest(null, UNKNOWN_JOIN_CODE, null, null);

        for (int attempt = 0; attempt < GroupService.MAX_JOIN_CODE_ATTEMPTS_PER_WINDOW; attempt++) {
            assertThatThrownBy(() -> groupService.joinGroup(guess)).isInstanceOf(ResourceNotFoundException.class);
        }

        assertThatThrownBy(() -> groupService.joinGroup(guess)).isInstanceOf(RateLimitExceededException.class);
        verify(groupRepository, times(GroupService.MAX_JOIN_CODE_ATTEMPTS_PER_WINDOW)).findByJoinCodeForUpdate(UNKNOWN_JOIN_CODE);
    }

    @Test
    void removeMemberTakesTheMemberOutAndClosesTheirSockets() {
        Group group = groupWithAdmin();
        Member secondMember = memberOf(group, otherUser, false, Instant.now());
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        GroupDetailDTO result = groupService.removeMember(10L, secondMember.getId());

        assertThat(result.members()).extracting(MemberDTO::userId).containsExactly(adminUser.getId());
        assertThat(group.getRemovedUserIds()).containsExactly(otherUser.getId());
        ArgumentCaptor<Object> events = ArgumentCaptor.forClass(Object.class);
        verify(eventPublisher, times(2)).publishEvent(events.capture());
        assertThat(events.getAllValues().getFirst())
                .isInstanceOfSatisfying(GroupBroadcastEvent.class,
                        event -> assertThat(event.type()).isEqualTo(GroupEventType.MEMBER_REMOVED));
        assertThat(events.getAllValues().getLast())
                .isEqualTo(new GroupMemberRemovedEvent(10L, otherUser.getId()));
    }

    @Test
    void removeMemberRejectsARequesterWhoIsNotAdmin() {
        Group group = groupWithAdmin();
        memberOf(group, otherUser, false, Instant.now());
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));
        Long adminMemberId = group.getMembers().getFirst().getId();
        authenticateAs(otherUser);

        assertThatThrownBy(() -> groupService.removeMember(10L, adminMemberId))
                .isInstanceOf(AccessDeniedException.class);
        assertThat(group.getMembers()).hasSize(2);
    }

    @Test
    void removeMemberRejectsTheAdminRemovingThemselves() {
        Group group = groupWithAdmin();
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));
        Long adminMemberId = group.getMembers().getFirst().getId();

        assertThatThrownBy(() -> groupService.removeMember(10L, adminMemberId))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void removeMemberLetsTheAdminRemoveAnAccountPlayerDuringAGameSession() {
        Group group = groupWithAdmin();
        Member secondMember = memberOf(group, otherUser, false, Instant.now());
        group.setStatus(GroupStatus.LOCKED);
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        GroupDetailDTO result = groupService.removeMember(10L, secondMember.getId());

        assertThat(result.members()).extracting(MemberDTO::userId).containsExactly(adminUser.getId());
        assertThat(group.getRemovedUserIds()).containsExactly(otherUser.getId());
        verify(eventPublisher).publishEvent(new GroupMemberRemovedEvent(10L, otherUser.getId()));
    }

    @Test
    void removeMemberLetsTheAdminRemoveAGuestDuringAGameSession() {
        Group group = groupWithAdmin();
        otherUser.setAuthProvider(AuthProvider.GUEST);
        Member guestMember = memberOf(group, otherUser, false, Instant.now());
        group.setStatus(GroupStatus.LOCKED);
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        GroupDetailDTO result = groupService.removeMember(10L, guestMember.getId());

        assertThat(result.members()).extracting(MemberDTO::userId).containsExactly(adminUser.getId());
        assertThat(group.getRemovedUserIds()).containsExactly(otherUser.getId());
        verify(eventPublisher).publishEvent(new GroupMemberRemovedEvent(10L, otherUser.getId()));
    }

    @Test
    void aRemovedUserCantRejoinTheGroup() {
        Group group = groupWithAdmin();
        group.getRemovedUserIds().add(otherUser.getId());
        when(groupRepository.findByInviteCodeForUpdate("invite-code")).thenReturn(Optional.of(group));
        authenticateAs(otherUser);

        assertThatThrownBy(() -> groupService.joinGroup(new JoinGroupRequest("invite-code", null, null, null)))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("removed");
        assertThat(group.getMembers()).hasSize(1);
    }

    private static boolean isAdminMember(MemberDTO memberDTO) {
        return memberDTO.isAdmin();
    }

    @Test
    void promoteMemberRejectsARequesterWhoIsNotAdmin() {
        Group group = groupWithAdmin();
        Member secondMember = memberOf(group, otherUser, false, Instant.now());
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));
        authenticateAs(otherUser);

        assertThatThrownBy(() -> groupService.promoteMember(10L, secondMember.getId()))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void promoteMemberRejectsPromotingTheCurrentAdmin() {
        Group group = groupWithAdmin();
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));
        Long currentAdminMemberId = group.getMembers().getFirst().getId();

        assertThatThrownBy(() -> groupService.promoteMember(10L, currentAdminMemberId))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void leaveGroupRemovesMembershipForANonAdmin() {
        Group group = groupWithAdmin();
        Member secondMember = memberOf(group, otherUser, false, Instant.now());
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));
        authenticateAs(otherUser);

        groupService.leaveGroup(10L);

        assertThat(group.getMembers()).doesNotContain(secondMember);
        verify(groupRepository, never()).delete(any());
    }

    @Test
    void leaveGroupPromotesTheEarliestJoinedRemainingMemberWhenTheAdminLeaves() {
        Group group = groupWithAdmin();
        Instant earlier = Instant.now().minus(10, ChronoUnit.MINUTES);
        Instant later = Instant.now().minus(1, ChronoUnit.MINUTES);
        User thirdUser = new User();
        thirdUser.setId(3L);
        thirdUser.setUsername("third-user");
        Member earlierJoiner = memberOf(group, otherUser, false, earlier);
        memberOf(group, thirdUser, false, later);
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        groupService.leaveGroup(10L);

        assertThat(group.getMembers()).hasSize(2);
        assertThat(earlierJoiner.isAdmin()).isTrue();
        verify(groupRepository, never()).delete(any());
    }

    @Test
    void leaveGroupPromotesANonGuestOverAnEarlierGuestWhenTheAdminLeaves() {
        Group group = groupWithAdmin();
        Instant earlier = Instant.now().minus(10, ChronoUnit.MINUTES);
        Instant later = Instant.now().minus(1, ChronoUnit.MINUTES);
        User guestUser = new User();
        guestUser.setId(3L);
        guestUser.setUsername("guest-user");
        guestUser.setAuthProvider(org.dariusturcu.backend.model.user.AuthProvider.GUEST);
        Member guestMember = memberOf(group, guestUser, false, earlier);
        Member accountMember = memberOf(group, otherUser, false, later);
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        groupService.leaveGroup(10L);

        assertThat(accountMember.isAdmin()).isTrue();
        assertThat(guestMember.isAdmin()).isFalse();
    }

    @Test
    void leaveGroupRemovesGuestRowsWhenAGuestLeavesAnOpenLobby() {
        Group group = groupWithAdmin();
        User guestUser = new User();
        guestUser.setId(3L);
        guestUser.setUsername("guest-user");
        guestUser.setAuthProvider(org.dariusturcu.backend.model.user.AuthProvider.GUEST);
        memberOf(group, guestUser, false, Instant.now());
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));
        when(gameSessionRepository.findByGroupId(10L)).thenReturn(Optional.empty());
        authenticateAs(guestUser);

        groupService.leaveGroup(10L);

        verify(guestService).removeGuestOfRemovedMember(10L, 3L, false);
    }

    @Test
    void leaveGroupKeepsGuestRowsWhenAGuestLeavesDuringAnActiveSession() {
        Group group = groupWithAdmin();
        User guestUser = new User();
        guestUser.setId(3L);
        guestUser.setUsername("guest-user");
        guestUser.setAuthProvider(org.dariusturcu.backend.model.user.AuthProvider.GUEST);
        memberOf(group, guestUser, false, Instant.now());
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));
        when(gameSessionRepository.findByGroupId(10L)).thenReturn(Optional.of(new org.dariusturcu.backend.model.session.GameSession()));
        authenticateAs(guestUser);

        groupService.leaveGroup(10L);

        verify(guestService, never()).removeGuestOfRemovedMember(any(), any(), any(Boolean.class));
    }

    @Test
    void leaveGroupDeletesTheGroupWhenTheAdminLeavesAndNoMembersRemain() {
        Group group = groupWithAdmin();
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        groupService.leaveGroup(10L);

        verify(groupRepository).delete(group);
        verify(groupRepository, never()).save(any());
    }

    @Test
    void leaveGroupLeavesTheGroupInPlaceWhenTheAdminLeavesAloneWhileAGameSessionStillExistsForIt() {
        Group group = groupWithAdmin();
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));
        GameSession session = new GameSession();
        session.setId(20L);
        session.setGroupId(10L);
        when(gameSessionRepository.findByGroupId(10L)).thenReturn(Optional.of(session));

        groupService.leaveGroup(10L);

        verify(groupRepository, never()).delete(any());
    }

    @Test
    void choosingADifficultyClearsTheChosenPlaylists() {
        Group group = groupWithAdmin();
        group.setPlaylists(new java.util.HashSet<>(List.of(new org.dariusturcu.backend.model.playlist.Playlist())));
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        groupService.updateGroupSettings(10L, new UpdateGroupSettingsRequest(
                null, null, null, null, org.dariusturcu.backend.difficulty.DifficultyTier.EASY));

        assertThat(group.getDifficultyTier()).isEqualTo(org.dariusturcu.backend.difficulty.DifficultyTier.EASY);
        assertThat(group.getPlaylists()).isEmpty();
    }

    @Test
    void updateGroupSettingsRejectsANonAdmin() {
        Group group = groupWithAdmin();
        memberOf(group, otherUser, false, Instant.now());
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));
        authenticateAs(otherUser);

        assertThatThrownBy(() -> groupService.updateGroupSettings(
                10L, new UpdateGroupSettingsRequest(null, DjMode.ROTATING, null, null)))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void updateGroupSettingsRejectsAWinConditionCountBelowTheMinimum() {
        Group group = groupWithAdmin();
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        assertThatThrownBy(() -> groupService.updateGroupSettings(
                10L, new UpdateGroupSettingsRequest(null, null, 4, null)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void updateGroupSettingsRejectsAWinConditionCountAboveTheSmallGroupMaximum() {
        Group group = groupWithAdmin();
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        assertThatThrownBy(() -> groupService.updateGroupSettings(
                10L, new UpdateGroupSettingsRequest(null, null, 21, null)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void updateGroupSettingsAcceptsTheMinimumBoundaryForASmallGroup() {
        Group group = groupWithAdmin();
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        GroupDetailDTO result = groupService.updateGroupSettings(
                10L, new UpdateGroupSettingsRequest(null, null, 5, null));

        assertThat(result.winConditionCardCount()).isEqualTo(5);
    }

    @Test
    void updateGroupSettingsAcceptsTheMaximumBoundaryForASmallGroup() {
        Group group = groupWithAdmin();
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        GroupDetailDTO result = groupService.updateGroupSettings(
                10L, new UpdateGroupSettingsRequest(null, null, 20, null));

        assertThat(result.winConditionCardCount()).isEqualTo(20);
    }

    @Test
    void updateGroupSettingsRejectsAWinConditionCountAboveTheLargeGroupMaximum() {
        Group group = groupWithAdmin();
        memberOf(group, otherUser, false, Instant.now());
        User thirdUser = new User();
        thirdUser.setId(3L);
        User fourthUser = new User();
        fourthUser.setId(4L);
        memberOf(group, thirdUser, false, Instant.now());
        memberOf(group, fourthUser, false, Instant.now());
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        assertThatThrownBy(() -> groupService.updateGroupSettings(
                10L, new UpdateGroupSettingsRequest(null, null, 16, null)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void updateGroupSettingsAcceptsTheMaximumBoundaryForALargeGroup() {
        Group group = groupWithAdmin();
        memberOf(group, otherUser, false, Instant.now());
        User thirdUser = new User();
        thirdUser.setId(3L);
        User fourthUser = new User();
        fourthUser.setId(4L);
        memberOf(group, thirdUser, false, Instant.now());
        memberOf(group, fourthUser, false, Instant.now());
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        GroupDetailDTO result = groupService.updateGroupSettings(
                10L, new UpdateGroupSettingsRequest(null, null, 15, null));

        assertThat(result.winConditionCardCount()).isEqualTo(15);
    }

    @Test
    void updateGroupSettingsAppliesALargeGroupMaximumOnceFourOrMoreMembersHaveJoined() {
        Group group = groupWithAdmin();
        memberOf(group, otherUser, false, Instant.now());
        User thirdUser = new User();
        thirdUser.setId(3L);
        User fourthUser = new User();
        fourthUser.setId(4L);
        memberOf(group, thirdUser, false, Instant.now());
        memberOf(group, fourthUser, false, Instant.now());
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        assertThatThrownBy(() -> groupService.updateGroupSettings(
                10L, new UpdateGroupSettingsRequest(null, null, 20, null)))
                .isInstanceOf(IllegalArgumentException.class);

        GroupDetailDTO result = groupService.updateGroupSettings(
                10L, new UpdateGroupSettingsRequest(null, null, 15, null));
        assertThat(result.winConditionCardCount()).isEqualTo(15);
    }

    @Test
    void startGameSessionLocksTheGroupAndClearsThePreSessionTimer() {
        Group group = groupWithAdmin();
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        GroupDetailDTO result = groupService.startGameSession(10L);

        assertThat(result.status()).isEqualTo(GroupStatus.LOCKED);
        assertThat(result.expiresAt()).isNull();
    }

    @Test
    void recordGameSessionEndedRestartsTheBetweenSessionTimer() {
        Group group = groupWithAdmin();
        group.setStatus(GroupStatus.LOCKED);
        group.setExpiresAt(null);
        when(groupRepository.findById(10L)).thenReturn(Optional.of(group));

        GroupDetailDTO result = groupService.recordGameSessionEnded(10L);

        assertThat(result.expiresAt()).isAfter(Instant.now());
        assertThat(result.status()).isEqualTo(GroupStatus.OPEN);
    }

    @Test
    void recordGameSessionEndedWorksWithoutAnAuthenticatedUser() {
        Group group = groupWithAdmin();
        group.setStatus(GroupStatus.LOCKED);
        group.setExpiresAt(null);
        when(groupRepository.findById(10L)).thenReturn(Optional.of(group));
        SecurityContextHolder.clearContext();

        GroupDetailDTO result = groupService.recordGameSessionEnded(10L);

        assertThat(result.status()).isEqualTo(GroupStatus.OPEN);
        assertThat(result.expiresAt()).isAfter(Instant.now());
    }

    @Test
    void deleteExpiredGroupsDeletesOnlyGroupsPastTheirExpiry() {
        Group expiredGroup = groupWithAdmin();
        when(groupRepository.findByExpiresAtBefore(any(Instant.class))).thenReturn(List.of(expiredGroup));

        groupService.deleteExpiredGroups();

        ArgumentCaptor<List<Group>> captor = ArgumentCaptor.forClass(List.class);
        verify(guestService).removeGuestsOfGroup(expiredGroup);
        verify(groupRepository).deleteAll(captor.capture());
        assertThat(captor.getValue()).containsExactly(expiredGroup);
    }

    @Test
    void getGroupRejectsANonMember() {
        Group group = groupWithAdmin();
        when(groupRepository.findById(10L)).thenReturn(Optional.of(group));
        authenticateAs(otherUser);

        assertThatThrownBy(() -> groupService.getGroup(10L))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void getGroupThrowsWhenTheGroupDoesNotExist() {
        when(groupRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> groupService.getGroup(99L))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void requireCurrentUserMembershipAcceptsAMemberWithoutLoadingTheGroup() {
        when(groupRepository.existsById(10L)).thenReturn(true);
        when(memberRepository.existsByGroupIdAndUserId(10L, adminUser.getId())).thenReturn(true);

        groupService.requireCurrentUserMembership(10L);

        verify(groupRepository, never()).findById(10L);
    }

    @Test
    void requireCurrentUserMembershipRejectsANonMemberAndAMissingGroup() {
        when(groupRepository.existsById(10L)).thenReturn(true);

        assertThatThrownBy(() -> groupService.requireCurrentUserMembership(10L))
                .isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> groupService.requireCurrentUserMembership(99L))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void joinGroupPublishesAMemberJoinedEvent() {
        Group group = groupWithAdmin();
        when(groupRepository.findByInviteCodeForUpdate("invite-code")).thenReturn(Optional.of(group));
        authenticateAs(otherUser);

        groupService.joinGroup(new JoinGroupRequest("invite-code", null, null, null));

        ArgumentCaptor<GroupBroadcastEvent> captor = ArgumentCaptor.forClass(GroupBroadcastEvent.class);
        verify(eventPublisher).publishEvent(captor.capture());
        assertThat(captor.getValue().type()).isEqualTo(GroupEventType.MEMBER_JOINED);
        assertThat(captor.getValue().group().members()).hasSize(2);
    }

    @Test
    void leaveGroupPublishesAMemberLeftEventForANonAdmin() {
        Group group = groupWithAdmin();
        memberOf(group, otherUser, false, Instant.now());
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));
        authenticateAs(otherUser);

        groupService.leaveGroup(10L);

        ArgumentCaptor<GroupBroadcastEvent> captor = ArgumentCaptor.forClass(GroupBroadcastEvent.class);
        verify(eventPublisher).publishEvent(captor.capture());
        assertThat(captor.getValue().type()).isEqualTo(GroupEventType.MEMBER_LEFT);
    }

    @Test
    void leaveGroupPublishesBothMemberLeftAndAdminChangedWhenTheAdminLeaves() {
        Group group = groupWithAdmin();
        memberOf(group, otherUser, false, Instant.now());
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        groupService.leaveGroup(10L);

        ArgumentCaptor<GroupBroadcastEvent> captor = ArgumentCaptor.forClass(GroupBroadcastEvent.class);
        verify(eventPublisher, times(2)).publishEvent(captor.capture());
        assertThat(captor.getAllValues())
                .extracting(GroupBroadcastEvent::type)
                .containsExactlyInAnyOrder(GroupEventType.MEMBER_LEFT, GroupEventType.ADMIN_CHANGED);
    }

    @Test
    void leaveGroupPublishesNoEventWhenTheGroupIsDeleted() {
        Group group = groupWithAdmin();
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        groupService.leaveGroup(10L);

        verify(eventPublisher, never()).publishEvent(any());
    }

    @Test
    void updateGroupSettingsPublishesASettingsChangedEvent() {
        Group group = groupWithAdmin();
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        groupService.updateGroupSettings(10L, new UpdateGroupSettingsRequest(null, DjMode.ROTATING, null, null));

        ArgumentCaptor<GroupBroadcastEvent> captor = ArgumentCaptor.forClass(GroupBroadcastEvent.class);
        verify(eventPublisher).publishEvent(captor.capture());
        assertThat(captor.getValue().type()).isEqualTo(GroupEventType.SETTINGS_CHANGED);
    }

    @Test
    void updateGroupSettingsStoresTheChosenFixedDj() {
        Group group = groupWithAdmin();
        Member secondMember = memberOf(group, otherUser, false, Instant.now());
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        groupService.updateGroupSettings(
                10L, new UpdateGroupSettingsRequest(null, DjMode.FIXED, null, secondMember.getId()));

        assertThat(group.getFixedDjMemberId()).isEqualTo(secondMember.getId());
    }

    @Test
    void updateGroupSettingsRejectsAFixedDjWhoIsNotAMember() {
        Group group = groupWithAdmin();
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        assertThatThrownBy(() -> groupService.updateGroupSettings(
                        10L, new UpdateGroupSettingsRequest(null, DjMode.FIXED, null, 999L)))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThat(group.getFixedDjMemberId()).isNull();
    }

    @Test
    void updateGroupSettingsSwitchesToRotatingEvenWhenTheStoredFixedDjHasLeft() {
        Group group = groupWithAdmin();
        group.setFixedDjMemberId(999L);
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        groupService.updateGroupSettings(
                10L, new UpdateGroupSettingsRequest(null, DjMode.ROTATING, null, group.getFixedDjMemberId()));

        assertThat(group.getDjMode()).isEqualTo(DjMode.ROTATING);
    }

    @Test
    void startGameSessionPublishesAGameSessionStartedEvent() {
        Group group = groupWithAdmin();
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        groupService.startGameSession(10L);

        ArgumentCaptor<GroupBroadcastEvent> captor = ArgumentCaptor.forClass(GroupBroadcastEvent.class);
        verify(eventPublisher).publishEvent(captor.capture());
        assertThat(captor.getValue().type()).isEqualTo(GroupEventType.GAME_SESSION_STARTED);
    }

    @Test
    void promoteMemberPublishesAnAdminChangedEvent() {
        Group group = groupWithAdmin();
        Member secondMember = memberOf(group, otherUser, false, Instant.now());
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        groupService.promoteMember(10L, secondMember.getId());

        ArgumentCaptor<GroupBroadcastEvent> captor = ArgumentCaptor.forClass(GroupBroadcastEvent.class);
        verify(eventPublisher).publishEvent(captor.capture());
        assertThat(captor.getValue().type()).isEqualTo(GroupEventType.ADMIN_CHANGED);
    }

    @Test
    void disconnectMemberFlipsTheConnectionFlagByUserIdWithoutRemovingMembership() {
        Group group = groupWithAdmin();
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        groupService.disconnectMember(10L, adminUser.getId());

        Member adminMember = group.getMembers().getFirst();
        assertThat(adminMember.isConnected()).isFalse();
        assertThat(group.getMembers()).contains(adminMember);
        verify(groupRepository, never()).delete(any());
        verify(groupRepository, never()).save(any());

        ArgumentCaptor<GroupBroadcastEvent> captor = ArgumentCaptor.forClass(GroupBroadcastEvent.class);
        verify(eventPublisher).publishEvent(captor.capture());
        assertThat(captor.getValue().type()).isEqualTo(GroupEventType.MEMBER_CONNECTION_CHANGED);
    }

    @Test
    void disconnectMemberRecordsWhenTheSocketDropped() {
        Group group = groupWithAdmin();
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        groupService.disconnectMember(10L, adminUser.getId());

        assertThat(group.getMembers().getFirst().getDisconnectedAt()).isNotNull();
    }

    @Test
    void reconnectingClearsTheDisconnectTimestamp() {
        Group group = groupWithAdmin();
        Member adminMember = group.getMembers().getFirst();
        adminMember.setConnected(false);
        adminMember.setDisconnectedAt(Instant.now().minusSeconds(30));
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        groupService.reconnectMember(10L, adminUser.getId());

        assertThat(adminMember.getDisconnectedAt()).isNull();
    }

    @Test
    void dropStaleVoicePresenceTakesAMemberOutOfTheCallAndBroadcastsIt() {
        Group group = groupWithAdmin();
        Member adminMember = group.getMembers().getFirst();
        adminMember.setInVoice(true);
        adminMember.setConnected(false);
        adminMember.setDisconnectedAt(Instant.now().minusSeconds(180));
        when(memberRepository.findInVoiceDisconnectedBefore(any(Instant.class))).thenReturn(List.of(adminMember));

        groupService.dropStaleVoicePresence();

        assertThat(adminMember.isInVoice()).isFalse();
        verify(memberRepository).save(adminMember);
        ArgumentCaptor<GroupBroadcastEvent> captor = ArgumentCaptor.forClass(GroupBroadcastEvent.class);
        verify(eventPublisher).publishEvent(captor.capture());
        assertThat(captor.getValue().type()).isEqualTo(GroupEventType.VOICE_PRESENCE_CHANGED);
    }

    @Test
    void dropStaleVoicePresenceUsesATwoMinuteCutoff() {
        when(memberRepository.findInVoiceDisconnectedBefore(any(Instant.class))).thenReturn(List.of());

        groupService.dropStaleVoicePresence();

        ArgumentCaptor<Instant> captor = ArgumentCaptor.forClass(Instant.class);
        verify(memberRepository).findInVoiceDisconnectedBefore(captor.capture());
        assertThat(captor.getValue()).isBetween(Instant.now().minusSeconds(125), Instant.now().minusSeconds(115));
    }

    @Test
    void reportAudioCapabilityStoresWhetherTheMembersBrowserCanCaptureAudio() {
        Group group = groupWithAdmin();
        when(groupRepository.findById(10L)).thenReturn(Optional.of(group));
        authenticateAs(adminUser);

        groupService.reportAudioCapability(10L, false);

        Member adminMember = group.getMembers().getFirst();
        assertThat(adminMember.isCanShareAudio()).isFalse();
        verify(memberRepository).save(adminMember);
        verify(eventPublisher, never()).publishEvent(any());
    }

    @Test
    void reportAudioCapabilityRejectsANonMember() {
        Group group = groupWithAdmin();
        when(groupRepository.findById(10L)).thenReturn(Optional.of(group));
        authenticateAs(otherUser);

        assertThatThrownBy(() -> groupService.reportAudioCapability(10L, false))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void disconnectMemberRejectsAUserWhoIsNotAMember() {
        Group group = groupWithAdmin();
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        assertThatThrownBy(() -> groupService.disconnectMember(10L, otherUser.getId()))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void reconnectMemberFlipsTheConnectionFlagByUserIdBackToTrue() {
        Group group = groupWithAdmin();
        Member adminMember = group.getMembers().getFirst();
        adminMember.setConnected(false);
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        groupService.reconnectMember(10L, adminUser.getId());

        assertThat(adminMember.isConnected()).isTrue();

        ArgumentCaptor<GroupBroadcastEvent> captor = ArgumentCaptor.forClass(GroupBroadcastEvent.class);
        verify(eventPublisher).publishEvent(captor.capture());
        assertThat(captor.getValue().type()).isEqualTo(GroupEventType.MEMBER_CONNECTION_CHANGED);
    }

    @Test
    void reconnectMemberRejectsAUserWhoIsNotAMember() {
        Group group = groupWithAdmin();
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        assertThatThrownBy(() -> groupService.reconnectMember(10L, otherUser.getId()))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void disconnectingWhileAnotherSocketIsOpenWritesAndBroadcastsNothing() {
        Group group = groupWithAdmin();
        Member adminMember = group.getMembers().getFirst();
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        groupService.disconnectMember(10L, adminUser.getId(), () -> true);

        assertThat(adminMember.isConnected()).isTrue();
        verify(memberRepository, never()).save(any());
        verify(eventPublisher, never()).publishEvent(any());
    }

    @Test
    void disconnectingAnAlreadyAwayMemberBroadcastsNothing() {
        Group group = groupWithAdmin();
        Member adminMember = group.getMembers().getFirst();
        adminMember.setConnected(false);
        adminMember.setDisconnectedAt(Instant.now().minusSeconds(30));
        Instant firstDisconnect = adminMember.getDisconnectedAt();
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        groupService.disconnectMember(10L, adminUser.getId(), () -> false);

        assertThat(adminMember.getDisconnectedAt()).isEqualTo(firstDisconnect);
        verify(memberRepository, never()).save(any());
        verify(eventPublisher, never()).publishEvent(any());
    }

    @Test
    void reconnectingAnAlreadyConnectedMemberBroadcastsNothing() {
        Group group = groupWithAdmin();
        Member adminMember = group.getMembers().getFirst();
        assertThat(adminMember.isConnected()).isTrue();
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        groupService.reconnectMember(10L, adminUser.getId(), () -> true);

        verify(memberRepository, never()).save(any());
        verify(eventPublisher, never()).publishEvent(any());
    }

    @Test
    void reconnectingWithoutAnOpenSocketWritesAndBroadcastsNothing() {
        Group group = groupWithAdmin();
        Member adminMember = group.getMembers().getFirst();
        adminMember.setConnected(false);
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));

        groupService.reconnectMember(10L, adminUser.getId(), () -> false);

        assertThat(adminMember.isConnected()).isFalse();
        verify(memberRepository, never()).save(any());
        verify(eventPublisher, never()).publishEvent(any());
    }

    @Test
    void createGroupWithReplaceCurrentGroupLeavesOldGroupAndPromotesRemainingMember() {
        Group oldGroup = groupWithAdmin();
        Member adminMember = oldGroup.getMembers().getFirst();
        Member secondMember = memberOf(oldGroup, otherUser, false, Instant.now());
        when(memberRepository.findByUser(adminUser)).thenReturn(Optional.of(adminMember));
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(oldGroup));
        when(groupRepository.existsByJoinCode(anyString())).thenReturn(false);

        GroupDetailDTO result = groupService.createGroup(new CreateGroupRequest("New Admin", null, true));

        assertThat(result.members()).hasSize(1);
        assertThat(result.members().getFirst().displayName()).isEqualTo("New Admin");
        assertThat(oldGroup.getMembers()).doesNotContain(adminMember);
        assertThat(secondMember.isAdmin()).isTrue();

        ArgumentCaptor<GroupBroadcastEvent> eventsCaptor = ArgumentCaptor.forClass(GroupBroadcastEvent.class);
        verify(eventPublisher, times(2)).publishEvent(eventsCaptor.capture());
        assertThat(eventsCaptor.getAllValues())
                .extracting(GroupBroadcastEvent::type)
                .containsExactlyInAnyOrder(GroupEventType.MEMBER_LEFT, GroupEventType.ADMIN_CHANGED);
    }

    @Test
    void createGroupWithReplaceCurrentGroupBroadcastsNothingWhenSavingNewGroupFails() {
        Group oldGroup = groupWithAdmin();
        Member adminMember = oldGroup.getMembers().getFirst();
        when(memberRepository.findByUser(adminUser)).thenReturn(Optional.of(adminMember));
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(oldGroup));
        when(groupRepository.existsByJoinCode(anyString())).thenReturn(false);
        when(groupRepository.save(any(Group.class))).thenAnswer(invocation -> {
            Group candidateGroup = invocation.getArgument(0);
            if (candidateGroup.getId() == null) {
                throw new RuntimeException("Database error saving new group");
            }
            return candidateGroup;
        });

        assertThatThrownBy(() -> groupService.createGroup(new CreateGroupRequest(null, null, true)))
                .isInstanceOf(RuntimeException.class);

        verify(eventPublisher, never()).publishEvent(any());
    }

    @Test
    void createGroupWithReplaceCurrentGroupWhenCallerHasNoGroupCreatesNormally() {
        when(memberRepository.findByUser(adminUser)).thenReturn(Optional.empty());
        when(groupRepository.existsByJoinCode(anyString())).thenReturn(false);

        GroupDetailDTO result = groupService.createGroup(new CreateGroupRequest(null, null, true));

        assertThat(result.members()).hasSize(1);
        assertThat(result.members().getFirst().isAdmin()).isTrue();
    }

    @Test
    void createGroupWithReplaceCurrentGroupRejectsWhenCurrentGroupHasRunningGame() {
        Group oldGroup = groupWithAdmin();
        oldGroup.setStatus(GroupStatus.LOCKED);
        Member adminMember = oldGroup.getMembers().getFirst();
        when(memberRepository.findByUser(adminUser)).thenReturn(Optional.of(adminMember));
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(oldGroup));

        assertThatThrownBy(() -> groupService.createGroup(new CreateGroupRequest(null, null, true)))
                .isInstanceOf(ConflictException.class);

        assertThat(oldGroup.getMembers()).contains(adminMember);
        verify(eventPublisher, never()).publishEvent(any());
    }

    @Test
    void joinGroupWithReplaceCurrentGroupMovesCallerToTargetGroup() {
        Group oldGroup = groupWithAdmin();
        Member secondMember = memberOf(oldGroup, otherUser, false, Instant.now());

        User thirdUser = new User();
        thirdUser.setId(3L);
        thirdUser.setUsername("third-user");
        thirdUser.setImageUrl("third-avatar.png");
        thirdUser.setRole(Role.USER);

        Group targetGroup = new Group();
        targetGroup.setId(20L);
        targetGroup.setInviteCode("target-invite");
        targetGroup.setJoinCode("WXYZ");
        targetGroup.setStatus(GroupStatus.OPEN);
        targetGroup.setDjMode(DjMode.FIXED);
        targetGroup.setWinConditionCardCount(5);
        memberOf(targetGroup, thirdUser, true, Instant.now());

        when(groupRepository.findByInviteCode("target-invite")).thenReturn(Optional.of(targetGroup));
        when(memberRepository.findByUser(otherUser)).thenReturn(Optional.of(secondMember));
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(oldGroup));
        when(groupRepository.findByIdForUpdate(20L)).thenReturn(Optional.of(targetGroup));
        authenticateAs(otherUser);

        GroupDetailDTO result = groupService.joinGroup(new JoinGroupRequest("target-invite", null, null, null, true));

        assertThat(result.members()).hasSize(2);
        assertThat(oldGroup.getMembers()).doesNotContain(secondMember);
        assertThat(targetGroup.getMembers()).extracting(member -> member.getUser().getId())
                .contains(otherUser.getId());

        ArgumentCaptor<GroupBroadcastEvent> eventsCaptor = ArgumentCaptor.forClass(GroupBroadcastEvent.class);
        verify(eventPublisher, times(2)).publishEvent(eventsCaptor.capture());
        assertThat(eventsCaptor.getAllValues())
                .extracting(GroupBroadcastEvent::type)
                .containsExactly(GroupEventType.MEMBER_LEFT, GroupEventType.MEMBER_JOINED);
    }

    @Test
    void joinGroupWithReplaceCurrentGroupToFullGroupLeavesCallerInOldGroupAndBroadcastsNothing() {
        Group oldGroup = groupWithAdmin();
        Member secondMember = memberOf(oldGroup, otherUser, false, Instant.now());

        Group targetGroup = new Group();
        targetGroup.setId(20L);
        targetGroup.setStatus(GroupStatus.OPEN);
        for (int fillerIndex = 0; fillerIndex < Group.MAX_ROOM_MEMBERS; fillerIndex++) {
            User fillerUser = new User();
            fillerUser.setId(FIRST_FILLER_USER_ID + fillerIndex);
            fillerUser.setUsername("filler-" + fillerIndex);
            memberOf(targetGroup, fillerUser, fillerIndex == 0, Instant.now());
        }

        when(groupRepository.findByInviteCode("target-invite")).thenReturn(Optional.of(targetGroup));
        when(memberRepository.findByUser(otherUser)).thenReturn(Optional.of(secondMember));
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(oldGroup));
        when(groupRepository.findByIdForUpdate(20L)).thenReturn(Optional.of(targetGroup));
        authenticateAs(otherUser);

        assertThatThrownBy(() -> groupService.joinGroup(new JoinGroupRequest("target-invite", null, null, null, true)))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("full");

        assertThat(oldGroup.getMembers()).contains(secondMember);
        verify(eventPublisher, never()).publishEvent(any());
    }

    @Test
    void joinGroupWithReplaceCurrentGroupWithInvalidCodeLeavesCallerInOldGroupAndBroadcastsNothing() {
        Group oldGroup = groupWithAdmin();
        Member secondMember = memberOf(oldGroup, otherUser, false, Instant.now());
        when(memberRepository.findByUser(otherUser)).thenReturn(Optional.of(secondMember));
        when(groupRepository.findByInviteCode("invalid-invite")).thenReturn(Optional.empty());
        authenticateAs(otherUser);

        assertThatThrownBy(() -> groupService.joinGroup(new JoinGroupRequest("invalid-invite", null, null, null, true)))
                .isInstanceOf(ResourceNotFoundException.class);

        assertThat(oldGroup.getMembers()).contains(secondMember);
        verify(eventPublisher, never()).publishEvent(any());
    }

    @Test
    void joinGroupWithReplaceCurrentGroupRejectsWhenCurrentGroupHasRunningGame() {
        Group oldGroup = groupWithAdmin();
        oldGroup.setStatus(GroupStatus.LOCKED);
        Member secondMember = memberOf(oldGroup, otherUser, false, Instant.now());

        Group targetGroup = new Group();
        targetGroup.setId(20L);
        targetGroup.setStatus(GroupStatus.OPEN);
        memberOf(targetGroup, adminUser, true, Instant.now());

        when(groupRepository.findByInviteCode("target-invite")).thenReturn(Optional.of(targetGroup));
        when(memberRepository.findByUser(otherUser)).thenReturn(Optional.of(secondMember));
        when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(oldGroup));
        when(groupRepository.findByIdForUpdate(20L)).thenReturn(Optional.of(targetGroup));
        authenticateAs(otherUser);

        assertThatThrownBy(() -> groupService.joinGroup(new JoinGroupRequest("target-invite", null, null, null, true)))
                .isInstanceOf(ConflictException.class);

        assertThat(oldGroup.getMembers()).contains(secondMember);
        verify(eventPublisher, never()).publishEvent(any());
    }

    private static UpdateGroupSettingsRequest tvRequest(DjMode djMode, Integer cardCount, Long fixedDjMemberId,
                                                        PlayMode playMode, Boolean tvEnabled, Long tvMemberId) {
        return new UpdateGroupSettingsRequest(null, djMode, cardCount, fixedDjMemberId, null, playMode, tvEnabled, tvMemberId);
    }

    private static UpdateGroupSettingsRequest tvRequest(Boolean tvEnabled, Long tvMemberId) {
        return tvRequest(null, null, null, null, tvEnabled, tvMemberId);
    }

    private Group openGroupWithTv(Member[] tvHolder) {
        Group group = groupWithAdmin();
        tvHolder[0] = memberOf(group, otherUser, false, Instant.now());
        lenient().when(groupRepository.findByIdForUpdate(10L)).thenReturn(Optional.of(group));
        lenient().when(groupRepository.findById(10L)).thenReturn(Optional.of(group));
        groupService.updateGroupSettings(10L, tvRequest(true, tvHolder[0].getId()));
        return group;
    }

    @Test
    void theHostTurnsTheTvOnAndOff() {
        Member[] tv = new Member[1];
        Group group = openGroupWithTv(tv);
        assertThat(group.getTvMemberId()).isEqualTo(tv[0].getId());
        assertThat(group.playingMembers()).doesNotContain(tv[0]);

        GroupDetailDTO unchanged = groupService.updateGroupSettings(10L, tvRequest(null, null));
        assertThat(unchanged.tvMemberId()).isEqualTo(tv[0].getId());
        assertThat(groupService.updateGroupSettings(10L, tvRequest(false, null)).tvMemberId()).isNull();
    }

    @Test
    void theTvMustBeAMemberWhoIsNotTheHost() {
        Group group = openGroupWithTv(new Member[1]);
        groupService.updateGroupSettings(10L, tvRequest(false, null));
        Long hostMemberId = group.getAdmin().orElseThrow().getId();

        assertThatThrownBy(() -> groupService.updateGroupSettings(10L, tvRequest(true, hostMemberId)))
                .isInstanceOf(ConflictException.class).hasMessageContaining("host");
        assertThatThrownBy(() -> groupService.updateGroupSettings(10L, tvRequest(true, 999L)))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> groupService.updateGroupSettings(10L, tvRequest(true, null)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(group.getTvMemberId()).isNull();
    }

    @Test
    void theTvCannotBeTheFixedDj() {
        Member[] tv = new Member[1];
        Group group = openGroupWithTv(tv);

        assertThatThrownBy(() -> groupService.updateGroupSettings(
                10L, tvRequest(DjMode.FIXED, null, tv[0].getId(), null, null, null)))
                .isInstanceOf(ConflictException.class).hasMessageContaining("DJ");

        groupService.updateGroupSettings(10L, tvRequest(DjMode.ROTATING, null, null, null, null, null));
        assertThat(group.getFixedDjMemberId()).isNull();
    }

    @Test
    void remoteModeTurnsTheTvOffAndRefusesANewOne() {
        Member[] tv = new Member[1];
        Group group = openGroupWithTv(tv);

        assertThatThrownBy(() -> groupService.updateGroupSettings(
                10L, tvRequest(null, null, null, PlayMode.REMOTE, true, tv[0].getId())))
                .isInstanceOf(ConflictException.class);
        groupService.updateGroupSettings(10L, tvRequest(null, null, null, PlayMode.REMOTE, null, null));

        assertThat(group.getTvMemberId()).isNull();
    }

    @Test
    void theTvLeavesRoomForSixteenPlayersAndStaysOnWhileTheyAllPlay() {
        Group group = openGroupWithTv(new Member[1]);
        fillGroupTo(group, Group.MAX_ROOM_MEMBERS);
        assertThat(group.isFull()).isFalse();
        fillGroupTo(group, Group.MAX_ROOM_MEMBERS + 1);
        assertThat(group.isFull()).isTrue();

        assertThatThrownBy(() -> groupService.updateGroupSettings(10L, tvRequest(false, null)))
                .isInstanceOf(ConflictException.class).hasMessageContaining("16 players");
    }

    @Test
    void theCardLimitCountsPlayersAndNotTheTv() {
        Group group = openGroupWithTv(new Member[1]);
        fillGroupTo(group, 4);

        groupService.updateGroupSettings(10L, tvRequest(null, 20, null, null, null, null));
        assertThat(group.getWinConditionCardCount()).isEqualTo(20);
        assertThatThrownBy(() -> groupService.updateGroupSettings(10L, tvRequest(null, 20, null, null, false, null)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void theHostRoleNeverGoesToTheTv() {
        Member[] tv = new Member[1];
        openGroupWithTv(tv);

        assertThatThrownBy(() -> groupService.promoteMember(10L, tv[0].getId()))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void theLastMemberBecomesANormalHostWhenItWasTheTv() {
        Member[] tv = new Member[1];
        Group group = openGroupWithTv(tv);

        groupService.leaveGroup(10L);

        assertThat(group.getAdmin()).contains(tv[0]);
        assertThat(group.getTvMemberId()).isNull();
    }

    @Test
    void aMemberWhoLeavesIsNoLongerTheTvOrTheFixedDj() {
        Member[] tv = new Member[1];
        Group group = openGroupWithTv(tv);
        authenticateAs(otherUser);
        groupService.leaveGroup(10L);
        assertThat(group.getTvMemberId()).isNull();

        Member dj = memberOf(group, otherUser, false, Instant.now());
        group.setFixedDjMemberId(dj.getId());
        group.removeMember(dj);
        assertThat(group.getFixedDjMemberId()).isNull();
    }
}

package org.dariusturcu.backend.service;

import org.springframework.context.ApplicationEventPublisher;
import org.mockito.ArgumentCaptor;
import org.dariusturcu.backend.websocket.GroupEventType;
import org.dariusturcu.backend.websocket.GroupBroadcastEvent;
import org.dariusturcu.backend.model.mapper.GroupMapper;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.group.Guest;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.group.PlayMode;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.GuestRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.util.JwtUtil;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class GuestServiceTest {

    @Mock
    private GroupRepository groupRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private GuestRepository guestRepository;
    @Mock
    private JwtUtil jwtUtil;
    @Mock
    private GroupMapper groupMapper;
    @Mock
    private ApplicationEventPublisher eventPublisher;

    private GuestService guestService;

    @BeforeEach
    void setUp() {
        guestService = new GuestService(groupRepository, userRepository, guestRepository, jwtUtil,
                groupMapper, eventPublisher);
    }

    @Test
    void theChosenPictureBecomesTheMembersAvatar() {
        Group group = new Group();
        group.setId(9L);
        group.setStatus(GroupStatus.OPEN);
        group.setPlayMode(PlayMode.ROOM);
        when(groupRepository.findByJoinCodeForUpdate("ABCD")).thenReturn(Optional.of(group));
        when(userRepository.save(org.mockito.ArgumentMatchers.any())).thenAnswer(invocation -> invocation.getArgument(0));

        guestService.join("abcd", "Sam", "owl", null);

        assertThat(group.getMembers()).extracting(Member::getAvatarUrl).containsExactly("guest-picture:owl");
    }

    @Test
    void joinRefusesARemoteModeGroup() {
        Group group = new Group();
        group.setId(9L);
        group.setStatus(GroupStatus.OPEN);
        group.setPlayMode(PlayMode.REMOTE);
        when(groupRepository.findByJoinCodeForUpdate("ABCD")).thenReturn(Optional.of(group));

        assertThatThrownBy(() -> guestService.join("abcd", "Sam", "fox", null))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("room-mode");
        verify(userRepository, never()).save(org.mockito.ArgumentMatchers.any());
        verify(guestRepository, never()).save(org.mockito.ArgumentMatchers.any());
    }

    @Test
    void joinAnnouncesTheNewMemberToTheGroup() {
        Group group = new Group();
        group.setId(9L);
        group.setStatus(GroupStatus.OPEN);
        group.setPlayMode(PlayMode.ROOM);
        when(groupRepository.findByJoinCodeForUpdate("ABCD")).thenReturn(Optional.of(group));
        when(userRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
        when(groupRepository.save(group)).thenReturn(group);

        guestService.join("abcd", "Sam", "fox", null);

        ArgumentCaptor<GroupBroadcastEvent> published = ArgumentCaptor.forClass(GroupBroadcastEvent.class);
        verify(eventPublisher).publishEvent(published.capture());
        assertThat(published.getValue().type()).isEqualTo(GroupEventType.MEMBER_JOINED);
        verify(groupMapper).toDetailDTO(group, (Long) null);
    }

    @Test
    void joinKeepsATakenNameOnTheMemberAndSuffixesTheAccount() {
        Group group = new Group();
        group.setId(9L);
        group.setStatus(GroupStatus.OPEN);
        group.setPlayMode(PlayMode.ROOM);
        when(groupRepository.findByJoinCodeForUpdate("ABCD")).thenReturn(Optional.of(group));
        when(userRepository.findByUsernameIgnoreCase("Sam")).thenReturn(List.of(new User()));
        ArgumentCaptor<User> savedUser = ArgumentCaptor.forClass(User.class);
        when(userRepository.save(savedUser.capture())).thenAnswer(invocation -> invocation.getArgument(0));
        when(groupRepository.save(group)).thenReturn(group);

        guestService.join("abcd", "Sam", "fox", null);

        assertThat(savedUser.getValue().getUsername()).startsWith("Sam#");
        assertThat(group.getMembers()).extracting(member -> member.getDisplayName()).containsExactly("Sam");
    }

    @Test
    void aBrowserThatHoldsASeatGetsItBackAfterTheStart() {
        Guest guest = guestInGroup(9L);
        Group group = guest.getGroup();
        group.setStatus(GroupStatus.LOCKED);
        group.setPlayMode(PlayMode.ROOM);
        Member member = new Member();
        member.setUser(guest.getUser());
        group.getMembers().add(member);
        when(groupRepository.findByJoinCodeForUpdate("ABCD")).thenReturn(Optional.of(group));
        when(guestRepository.findByTokenHash(any())).thenReturn(Optional.of(guest));
        when(jwtUtil.generateToken(guest.getUser())).thenReturn("access");

        GuestService.GuestSession session = guestService.join("abcd", "Sam", "fox", "held-token");

        assertThat(session.groupId()).isEqualTo(9L);
        assertThat(session.restoreToken()).isEqualTo("held-token");
        verify(userRepository, never()).save(any());
        verify(guestRepository, never()).save(any());
    }

    @Test
    void aSeatInAnotherGroupDoesNotOpenAStartedGame() {
        Guest guest = guestInGroup(7L);
        Group group = new Group();
        group.setId(9L);
        group.setStatus(GroupStatus.LOCKED);
        group.setPlayMode(PlayMode.ROOM);
        when(groupRepository.findByJoinCodeForUpdate("ABCD")).thenReturn(Optional.of(group));
        when(guestRepository.findByTokenHash(any())).thenReturn(Optional.of(guest));

        assertThatThrownBy(() -> guestService.join("abcd", "Sam", "fox", "held-token"))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("already started");
    }

    @Test
    void aGuestWhoLeftTheGroupDoesNotGetTheSeatBack() {
        Guest guest = guestInGroup(9L);
        Group group = guest.getGroup();
        group.setStatus(GroupStatus.LOCKED);
        group.setPlayMode(PlayMode.ROOM);
        when(groupRepository.findByJoinCodeForUpdate("ABCD")).thenReturn(Optional.of(group));
        when(guestRepository.findByTokenHash(any())).thenReturn(Optional.of(guest));

        assertThatThrownBy(() -> guestService.join("abcd", "Sam", "fox", "held-token"))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("already started");
    }

    @Test
    void restoreRefusesARemovedGuest() {
        Guest guest = guestInGroup(7L);
        guest.setRemovedAt(Instant.now());
        when(guestRepository.findByTokenHash(org.mockito.ArgumentMatchers.anyString())).thenReturn(Optional.of(guest));

        assertThatThrownBy(() -> guestService.restore("token"))
                .isInstanceOf(ResourceNotFoundException.class);
        verify(jwtUtil, never()).generateToken(org.mockito.ArgumentMatchers.any());
    }

    @Test
    void restoreRefusesAGuestWhoLeftDuringTheGame() {
        when(guestRepository.findByTokenHash(any())).thenReturn(Optional.of(guestInGroup(7L)));

        assertThatThrownBy(() -> guestService.restore("token"))
                .isInstanceOf(ResourceNotFoundException.class);
        verify(jwtUtil, never()).generateToken(any());
    }

    @Test
    void restoreGivesAGuestWithASeatANewAccessToken() {
        Guest guest = guestInGroup(7L);
        giveSeat(guest);
        when(guestRepository.findByTokenHash(any())).thenReturn(Optional.of(guest));
        when(jwtUtil.generateToken(guest.getUser())).thenReturn("access");

        assertThat(guestService.restore("token").accessToken()).isEqualTo("access");
    }

    @Test
    void removingAGuestFromAnOpenLobbyDeletesTheGuestAndItsUser() {
        Guest guest = guestInGroup(7L);
        when(guestRepository.findByUserId(11L)).thenReturn(Optional.of(guest));

        guestService.removeGuestOfRemovedMember(7L, 11L, false);

        verify(guestRepository).delete(guest);
        verify(userRepository).delete(guest.getUser());
        verify(userRepository, never()).incrementTokenVersion(11L);
    }

    @Test
    void removingAGuestDuringAGameInvalidatesItsAccessToken() {
        Guest guest = guestInGroup(7L);
        when(guestRepository.findByUserId(11L)).thenReturn(Optional.of(guest));

        guestService.removeGuestOfRemovedMember(7L, 11L, true);

        assertThat(guest.getRemovedAt()).isNotNull();
        verify(userRepository).incrementTokenVersion(11L);
        verify(guestRepository).save(guest);
        verify(guestRepository, never()).delete(guest);
        verify(userRepository, never()).delete(guest.getUser());
    }

    @Test
    void removingAGuestDuringAGameMarksTheGuestRemovedAndKeepsRowsForGameEndCleanup() {
        Guest guest = guestInGroup(7L);
        when(guestRepository.findByUserId(11L)).thenReturn(Optional.of(guest));

        guestService.removeGuestOfRemovedMember(7L, 11L, true);

        assertThat(guest.getRemovedAt()).isNotNull();
        verify(guestRepository).save(guest);
        verify(guestRepository, never()).delete(guest);
        verify(userRepository, never()).delete(guest.getUser());
    }

    @Test
    void removingANonGuestDoesNothing() {
        when(guestRepository.findByUserId(11L)).thenReturn(Optional.empty());

        guestService.removeGuestOfRemovedMember(7L, 11L, true);

        verify(guestRepository, never()).save(org.mockito.ArgumentMatchers.any());
        verify(userRepository, never()).delete(org.mockito.ArgumentMatchers.any());
    }

    @Test
    void theGameEndKeepsAGuestThatStillHoldsASeat() {
        Guest guest = guestInGroup(7L);
        Group group = guest.getGroup();
        giveSeat(guest);
        when(guestRepository.findByGroupId(7L)).thenReturn(List.of(guest));

        guestService.removeDepartedGuestsOfGroup(group);

        assertThat(group.getMembers()).hasSize(1);
        verify(guestRepository, never()).deleteAll(any());
        verify(userRepository, never()).delete(any());
    }

    @Test
    void theGameEndDeletesAGuestThatLeftDuringTheGame() {
        Guest guest = guestInGroup(7L);
        when(guestRepository.findByGroupId(7L)).thenReturn(List.of(guest));

        guestService.removeDepartedGuestsOfGroup(guest.getGroup());

        verify(guestRepository).deleteAll(List.of(guest));
        verify(userRepository).delete(guest.getUser());
    }

    @Test
    void theGameEndDeletesAGuestThatWasRemovedDuringTheGame() {
        Guest guest = guestInGroup(7L);
        giveSeat(guest);
        guest.setRemovedAt(Instant.now());
        when(guestRepository.findByGroupId(7L)).thenReturn(List.of(guest));

        guestService.removeDepartedGuestsOfGroup(guest.getGroup());

        assertThat(guest.getGroup().getMembers()).isEmpty();
        verify(guestRepository).deleteAll(List.of(guest));
        verify(userRepository).delete(guest.getUser());
    }

    @Test
    void closingTheLobbyDeletesAGuestThatHoldsASeat() {
        Guest guest = guestInGroup(7L);
        giveSeat(guest);
        when(guestRepository.findByGroupId(7L)).thenReturn(List.of(guest));

        guestService.removeGuestsOfGroup(guest.getGroup());

        assertThat(guest.getGroup().getMembers()).isEmpty();
        verify(guestRepository).deleteAll(List.of(guest));
        verify(userRepository).delete(guest.getUser());
    }

    @Test
    void theCodeCheckRefusesAnUnknownCode() {
        when(groupRepository.findByJoinCode("ABCD")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> guestService.checkCode("abcd", null)).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void theCodeCheckRefusesAGameThatAlreadyStarted() {
        Group group = guestInGroup(9L).getGroup();
        group.setPlayMode(PlayMode.ROOM);
        group.setStatus(GroupStatus.LOCKED);
        when(groupRepository.findByJoinCode("ABCD")).thenReturn(Optional.of(group));

        assertThatThrownBy(() -> guestService.checkCode("abcd", null)).isInstanceOf(ConflictException.class);
    }

    @Test
    void theCodeCheckLetsAGuestBackToItsOwnSeatAfterTheStart() {
        Guest guest = guestInGroup(9L);
        giveSeat(guest);
        guest.getGroup().setPlayMode(PlayMode.ROOM);
        guest.getGroup().setStatus(GroupStatus.LOCKED);
        when(groupRepository.findByJoinCode("ABCD")).thenReturn(Optional.of(guest.getGroup()));
        when(guestRepository.findByTokenHash(any())).thenReturn(Optional.of(guest));

        guestService.checkCode("abcd", "held-token");

        verify(guestRepository, never()).save(any());
        verify(groupRepository, never()).save(any());
    }

    private void giveSeat(Guest guest) {
        Member member = new Member();
        member.setUser(guest.getUser());
        guest.getGroup().addMember(member);
    }

    private Guest guestInGroup(Long groupId) {
        Group group = new Group();
        group.setId(groupId);
        User user = new User();
        user.setId(11L);
        user.setUsername("Sam");
        Guest guest = new Guest();
        guest.setGroup(group);
        guest.setUser(user);
        guest.setPictureId("fox");
        return guest;
    }
}

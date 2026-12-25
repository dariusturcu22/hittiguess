package org.dariusturcu.backend.service;

import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.group.Guest;
import org.dariusturcu.backend.model.group.PlayMode;
import org.dariusturcu.backend.model.group.MemberDTO;
import org.dariusturcu.backend.model.mapper.GroupMapper;
import org.dariusturcu.backend.model.mapper.PlaylistMapper;
import org.dariusturcu.backend.websocket.GroupBroadcastEvent;
import org.dariusturcu.backend.websocket.GroupEventType;
import org.mockito.ArgumentCaptor;
import org.springframework.context.ApplicationEventPublisher;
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
    private ApplicationEventPublisher eventPublisher;

    private GuestService guestService;

    @BeforeEach
    void setUp() {
        guestService = new GuestService(groupRepository, userRepository, guestRepository, jwtUtil,
                new GroupMapper(new PlaylistMapper(null, null)), eventPublisher);
    }

    @Test
    void joinTellsTheLobbyThatAMemberJoined() {
        Group group = new Group();
        group.setId(9L);
        group.setStatus(GroupStatus.OPEN);
        group.setPlayMode(PlayMode.ROOM);
        when(groupRepository.findByJoinCodeForUpdate("ABCD")).thenReturn(Optional.of(group));
        when(userRepository.findByUsernameIgnoreCase("Sam")).thenReturn(List.of());
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(groupRepository.save(group)).thenReturn(group);

        guestService.join("abcd", "Sam", "fox");

        ArgumentCaptor<GroupBroadcastEvent> event = ArgumentCaptor.forClass(GroupBroadcastEvent.class);
        verify(eventPublisher).publishEvent(event.capture());
        assertThat(event.getValue().type()).isEqualTo(GroupEventType.MEMBER_JOINED);
        assertThat(event.getValue().group().members()).extracting(MemberDTO::displayName).containsExactly("Sam");
    }

    @Test
    void joinRefusesARemoteModeGroup() {
        Group group = new Group();
        group.setId(9L);
        group.setStatus(GroupStatus.OPEN);
        group.setPlayMode(PlayMode.REMOTE);
        when(groupRepository.findByJoinCodeForUpdate("ABCD")).thenReturn(Optional.of(group));

        assertThatThrownBy(() -> guestService.join("abcd", "Sam", "fox"))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("room-mode");
        verify(userRepository, never()).save(org.mockito.ArgumentMatchers.any());
        verify(guestRepository, never()).save(org.mockito.ArgumentMatchers.any());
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

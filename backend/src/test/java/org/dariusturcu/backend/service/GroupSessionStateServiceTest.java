package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.group.AudioCheckStatus;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupDetailDTO;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.group.PlayMode;
import org.dariusturcu.backend.model.mapper.GroupMapper;
import org.dariusturcu.backend.model.mapper.PlaylistMapper;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.websocket.GroupBroadcastEvent;
import org.dariusturcu.backend.websocket.GroupEventType;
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
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class GroupSessionStateServiceTest {

    private static final long GROUP_ID = 10L;
    private static final long ADMIN_ID = 1L;
    private static final long OTHER_MEMBER_ID = 2L;
    private static final Instant NOW = Instant.now();
    private static final String CAPTURE_ID = "capture-one";

    @Mock
    private GroupRepository groupRepository;
    @Mock
    private ApplicationEventPublisher eventPublisher;
    @Mock
    private GameSessionAdmissionGuard admissionGuard;

    private GroupSessionStateService service;
    private Group group;
    private User admin;
    private User otherMember;
    private final GuestService guestService = org.mockito.Mockito.mock(GuestService.class);

    @BeforeEach
    void setUp() {
        GroupMapper groupMapper = new GroupMapper(new PlaylistMapper(null, null));
        service = new GroupSessionStateService(groupRepository, groupMapper, eventPublisher, admissionGuard, guestService);
        admin = user(ADMIN_ID);
        otherMember = user(OTHER_MEMBER_ID);
        group = new Group();
        group.setId(GROUP_ID);
        group.setInviteCode("invite");
        group.setJoinCode("ABCD");
        group.setStatus(GroupStatus.OPEN);
        group.setDjMode(DjMode.ROTATING);
        group.setWinConditionCardCount(5);
        group.addMember(member(admin, true));
        group.addMember(member(otherMember, false));
        lenient().when(groupRepository.findByIdForUpdate(GROUP_ID)).thenReturn(Optional.of(group));
        lenient().when(groupRepository.save(any(Group.class))).thenAnswer(invocation -> invocation.getArgument(0));
        authenticateAs(admin);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void beginAudioCheckOpensTheCheckAndResetsMemberAudioState() {
        group.getMembers().getFirst().setAudioCheckStatus(AudioCheckStatus.OK);
        group.getMembers().getFirst().setAudioCaptureId(CAPTURE_ID);

        GroupDetailDTO result = service.beginAudioCheck(GROUP_ID);

        assertThat(result.status()).isEqualTo(GroupStatus.AUDIO_CHECK);
        assertThat(group.getStatus()).isEqualTo(GroupStatus.AUDIO_CHECK);
        assertThat(group.getExpiresAt()).isCloseTo(NOW.plus(30, ChronoUnit.MINUTES),
                org.assertj.core.api.Assertions.within(5, ChronoUnit.SECONDS));
        assertThat(group.getMembers()).allSatisfy(member -> {
            assertThat(member.getAudioCheckStatus()).isEqualTo(AudioCheckStatus.NOT_SHARED);
            assertThat(member.getAudioCaptureId()).isNull();
        });
        assertThat(publishedGroupEvent().type()).isEqualTo(GroupEventType.AUDIO_CHECK_STARTED);
        verify(admissionGuard).requireAdmissionCapacity();
    }

    @Test
    void startRoomSessionLocksTheGroupAndBroadcastsTheGameStart() {
        group.setPlayMode(PlayMode.ROOM);
        group.setExpiresAt(NOW.plus(30, ChronoUnit.MINUTES));

        GroupDetailDTO result = service.startRoomSession(GROUP_ID);

        assertThat(result.status()).isEqualTo(GroupStatus.LOCKED);
        assertThat(result.playMode()).isEqualTo(PlayMode.ROOM);
        assertThat(group.getStatus()).isEqualTo(GroupStatus.LOCKED);
        assertThat(group.getExpiresAt()).isNull();
        assertThat(publishedGroupEvent().type()).isEqualTo(GroupEventType.GAME_SESSION_STARTED);
        verify(admissionGuard, org.mockito.Mockito.never()).requireAdmissionCapacity();
    }

    @Test
    void aNonAdminCannotStartARoomSession() {
        authenticateAs(otherMember);

        assertThatThrownBy(() -> service.startRoomSession(GROUP_ID))
                .isInstanceOf(AccessDeniedException.class);
        assertThat(group.getStatus()).isEqualTo(GroupStatus.OPEN);
    }

    @Test
    void aNonAdminCannotBeginTheAudioCheck() {
        authenticateAs(otherMember);

        assertThatThrownBy(() -> service.beginAudioCheck(GROUP_ID))
                .isInstanceOf(AccessDeniedException.class);
        assertThat(group.getStatus()).isEqualTo(GroupStatus.OPEN);
    }

    @Test
    void recordGameSessionEndedReopensTheGroupWithABetweenSessionWindow() {
        group.setStatus(GroupStatus.LOCKED);
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));

        GroupDetailDTO result = service.recordGameSessionEnded(GROUP_ID);

        assertThat(result.status()).isEqualTo(GroupStatus.OPEN);
        assertThat(group.getExpiresAt()).isCloseTo(NOW.plus(30, ChronoUnit.MINUTES),
                org.assertj.core.api.Assertions.within(5, ChronoUnit.SECONDS));
        assertThat(publishedGroupEvent().type()).isEqualTo(GroupEventType.GAME_SESSION_ENDED);
        verify(guestService).removeDepartedGuestsOfGroup(group);
        verify(guestService, org.mockito.Mockito.never()).removeGuestsOfGroup(any());
    }

    private GroupBroadcastEvent publishedGroupEvent() {
        ArgumentCaptor<GroupBroadcastEvent> event = ArgumentCaptor.forClass(GroupBroadcastEvent.class);
        verify(eventPublisher).publishEvent(event.capture());
        return event.getValue();
    }

    private User user(long id) {
        User user = new User();
        user.setId(id);
        user.setUsername("user-" + id);
        user.setRole(Role.USER);
        return user;
    }

    private Member member(User user, boolean admin) {
        Member member = new Member();
        member.setId(user.getId() + 100L);
        member.setUser(user);
        member.setDisplayName(user.getUsername());
        member.setAdmin(admin);
        member.setConnected(true);
        member.setJoinedAt(NOW);
        return member;
    }

    private void authenticateAs(User user) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null));
    }
}

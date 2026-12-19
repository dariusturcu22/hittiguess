package org.dariusturcu.backend.group;

import org.dariusturcu.backend.service.AdmissionGuards;
import org.dariusturcu.backend.service.InviteCodeGenerator;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.model.group.CreateGroupRequest;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.GroupDetailDTO;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.group.JoinGroupRequest;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.group.MemberDTO;
import org.dariusturcu.backend.model.group.UpdateGroupSettingsRequest;
import org.dariusturcu.backend.model.mapper.GroupMapper;
import org.dariusturcu.backend.model.mapper.SongMapper;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.MemberRepository;
import org.dariusturcu.backend.repository.PlaylistMembershipRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.GroupService;
import org.dariusturcu.backend.service.PlaylistAccessService;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.boot.security.oauth2.client.autoconfigure.OAuth2ClientAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Propagation;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.SQLException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Exercises GroupService lifecycle, expiry sweeps, and leave vs disconnect against Postgres using a minimal JPA context. */
@Testcontainers
@SpringBootTest(classes = GroupLifecycleIntegrationTest.JpaTestConfig.class)
@Transactional
class GroupLifecycleIntegrationTest {

    @Configuration
    @EnableAutoConfiguration(exclude = OAuth2ClientAutoConfiguration.class)
    @EntityScan("org.dariusturcu.backend.model")
    @EnableJpaRepositories(basePackageClasses = GroupRepository.class)
    @ComponentScan(basePackages = "org.dariusturcu.backend.model.mapper")
    static class JpaTestConfig {
        @Bean
        SongMapper songMapper() {
            return new SongMapper();
        }

        @Bean
        org.dariusturcu.backend.service.RemotePlayModeAllowlist remotePlayModeAllowlist() {
            return new org.dariusturcu.backend.service.RemotePlayModeAllowlist(
                    org.dariusturcu.backend.service.RemotePlayModeAllowlist.ALL_ACCOUNTS);
        }

        @Bean
        PlaylistAccessService playlistAccessService(PlaylistMembershipRepository playlistMembershipRepository) {
            return new PlaylistAccessService(playlistMembershipRepository);
        }

        @Bean
        org.dariusturcu.backend.service.GroupSessionStateService groupSessionStateService(
                GroupRepository groupRepository, GroupMapper groupMapper,
                ApplicationEventPublisher eventPublisher, GameSessionRepository gameSessionRepository) {
            return new org.dariusturcu.backend.service.GroupSessionStateService(
                    groupRepository, groupMapper, eventPublisher, AdmissionGuards.unlimited(gameSessionRepository),
                    org.mockito.Mockito.mock(org.dariusturcu.backend.service.GuestService.class));
        }

        @Bean
        GroupService groupService(GroupRepository groupRepository, MemberRepository memberRepository, GameSessionRepository gameSessionRepository,
                                   PlaylistRepository playlistRepository, GroupMapper groupMapper,
                                   ApplicationEventPublisher eventPublisher, PlaylistAccessService playlistAccessService,
                                   org.dariusturcu.backend.service.GroupSessionStateService groupSessionStateService) {
            return new GroupService(groupRepository, memberRepository, gameSessionRepository, playlistRepository, groupMapper, eventPublisher, playlistAccessService, AdmissionGuards.unlimited(gameSessionRepository), new InviteCodeGenerator(), groupSessionStateService, org.mockito.Mockito.mock(org.dariusturcu.backend.service.SessionStartService.class), new org.dariusturcu.backend.service.RemotePlayModeAllowlist(org.dariusturcu.backend.service.RemotePlayModeAllowlist.ALL_ACCOUNTS));
        }
    }

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("pgvector/pgvector:pg18");

    // Runs Flyway before Spring context startup so schema exists before @BeforeAll.
    @DynamicPropertySource
    static void configureDataSource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("spring.flyway.enabled", () -> false);
    }

    @BeforeAll
    static void migrate() throws SQLException {
        Flyway.configure()
                .dataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())
                .load()
                .migrate();
    }

    @Autowired
    private GroupService groupService;
    @Autowired
    private GroupRepository groupRepository;
    @Autowired
    private MemberRepository memberRepository;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private PlaylistRepository playlistRepository;

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private User persistUser(String username) {
        User user = new User();
        user.setUsername(username);
        user.setRole(Role.USER);
        user.setAuthProvider(AuthProvider.LOCAL);
        user.setImageUrl(username + "-avatar.png");
        return userRepository.save(user);
    }

    private void authenticateAs(User user) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null));
    }

    @Test
    void fullLifecycleCreateJoinByBothCodesUpdateSettingsAndStartASession() {
        User admin = persistUser("lifecycle-admin");
        User inviteLinkJoiner = persistUser("lifecycle-invite-joiner");
        User joinCodeJoiner = persistUser("lifecycle-code-joiner");

        authenticateAs(admin);
        GroupDetailDTO created = groupService.createGroup(new CreateGroupRequest(null, null));
        assertThat(created.status()).isEqualTo(GroupStatus.OPEN);
        assertThat(created.joinCode()).matches("^[A-Z]{4}$");

        authenticateAs(inviteLinkJoiner);
        GroupDetailDTO afterInviteJoin = groupService.joinGroup(
                new JoinGroupRequest(created.inviteCode(), null, "Invite Joiner Name", null));
        assertThat(afterInviteJoin.members()).hasSize(2);

        authenticateAs(joinCodeJoiner);
        GroupDetailDTO afterCodeJoin = groupService.joinGroup(
                new JoinGroupRequest(null, created.joinCode(), null, null));
        assertThat(afterCodeJoin.members()).hasSize(3);
        MemberDTO codeJoinerMember = afterCodeJoin.members().stream()
                .filter(member -> member.displayName().equals("lifecycle-code-joiner"))
                .findFirst()
                .orElseThrow();
        assertThat(codeJoinerMember.isAdmin()).isFalse();

        Playlist playlist = new Playlist();
        playlist.setName("Lifecycle Playlist");
        playlist.setColor("112233");
        playlist.setInviteCode("lifecycle-playlist-invite");
        playlist.setOwner(admin);
        Playlist savedPlaylist = playlistRepository.save(playlist);

        assertThat(created.djMode()).isEqualTo(DjMode.ROTATING);

        authenticateAs(admin);
        GroupDetailDTO afterSettingsUpdate = groupService.updateGroupSettings(
                created.id(),
                new UpdateGroupSettingsRequest(Set.of(savedPlaylist.getId()), DjMode.ROTATING, 10, null));
        assertThat(afterSettingsUpdate.djMode()).isEqualTo(DjMode.ROTATING);
        assertThat(afterSettingsUpdate.winConditionCardCount()).isEqualTo(10);
        assertThat(afterSettingsUpdate.playlists()).extracting("id").containsExactly(savedPlaylist.getId());

        authenticateAs(inviteLinkJoiner);
        assertThatThrownBy(() -> groupService.updateGroupSettings(
                created.id(), new UpdateGroupSettingsRequest(null, DjMode.FIXED, null, null)))
                .isInstanceOf(AccessDeniedException.class);

        authenticateAs(admin);
        GroupDetailDTO afterStart = groupService.startGameSession(created.id());
        assertThat(afterStart.status()).isEqualTo(GroupStatus.LOCKED);
        assertThat(afterStart.expiresAt()).isNull();

        User lateJoiner = persistUser("lifecycle-late-joiner");
        authenticateAs(lateJoiner);
        assertThatThrownBy(() -> groupService.joinGroup(new JoinGroupRequest(null, created.joinCode(), null, null)))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void thePreSessionTimerDeletesAGroupOnceTheSweepRunsPastItsExpiry() {
        User admin = persistUser("pre-session-timer-admin");
        authenticateAs(admin);
        GroupDetailDTO created = groupService.createGroup(new CreateGroupRequest(null, null));

        var group = groupRepository.findById(created.id()).orElseThrow();
        group.setExpiresAt(Instant.now().minus(1, ChronoUnit.MINUTES));
        groupRepository.save(group);

        groupService.deleteExpiredGroups();

        assertThat(groupRepository.findById(created.id())).isEmpty();
    }

    @Test
    void theBetweenSessionTimerDeletesAGroupAndItsMembersOnceTheSweepRunsPastItsExpiry() {
        User admin = persistUser("between-session-timer-admin");
        User otherMember = persistUser("between-session-timer-member");

        authenticateAs(admin);
        GroupDetailDTO created = groupService.createGroup(new CreateGroupRequest(null, null));
        authenticateAs(otherMember);
        groupService.joinGroup(new JoinGroupRequest(created.inviteCode(), null, null, null));

        authenticateAs(admin);
        groupService.startGameSession(created.id());
        groupService.recordGameSessionEnded(created.id());

        var group = groupRepository.findById(created.id()).orElseThrow();
        group.setExpiresAt(Instant.now().minus(1, ChronoUnit.MINUTES));
        groupRepository.save(group);

        groupService.deleteExpiredGroups();

        assertThat(groupRepository.findById(created.id())).isEmpty();
    }

    @Test
    void aGroupNotYetPastItsExpiryIsUntouchedBySweep() {
        User admin = persistUser("not-expired-admin");
        authenticateAs(admin);
        GroupDetailDTO created = groupService.createGroup(new CreateGroupRequest(null, null));

        groupService.deleteExpiredGroups();

        assertThat(groupRepository.findById(created.id())).isPresent();
    }

    @Test
    void explicitLeaveRemovesMembershipWhileDisconnectOnlyFlipsTheConnectionFlag() {
        User admin = persistUser("leave-vs-disconnect-admin");
        User otherMember = persistUser("leave-vs-disconnect-member");

        authenticateAs(admin);
        GroupDetailDTO created = groupService.createGroup(new CreateGroupRequest(null, null));
        authenticateAs(otherMember);
        groupService.joinGroup(new JoinGroupRequest(created.inviteCode(), null, null, null));

        groupService.disconnectMember(created.id(), otherMember.getId());
        GroupDetailDTO afterDisconnect = groupService.getGroup(created.id());
        MemberDTO disconnectedMember = afterDisconnect.members().stream()
                .filter(member -> !member.isAdmin())
                .findFirst()
                .orElseThrow();
        assertThat(disconnectedMember.isConnected()).isFalse();
        assertThat(afterDisconnect.members()).hasSize(2);

        groupService.leaveGroup(created.id());

        authenticateAs(admin);
        GroupDetailDTO afterLeave = groupService.getGroup(created.id());
        assertThat(afterLeave.members()).hasSize(1);
    }

    @Test
    void aMemberDisconnectedFromTheCallForOverTwoMinutesIsDroppedFromVoiceWhileARecentDropIsKept() {
        User admin = persistUser("voice-sweep-admin");
        User staleMember = persistUser("voice-sweep-stale");
        User recentMember = persistUser("voice-sweep-recent");

        authenticateAs(admin);
        GroupDetailDTO created = groupService.createGroup(new CreateGroupRequest(null, null));
        authenticateAs(staleMember);
        groupService.joinGroup(new JoinGroupRequest(created.inviteCode(), null, null, null));
        groupService.joinVoice(created.id());
        groupService.disconnectMember(created.id(), staleMember.getId());
        authenticateAs(recentMember);
        groupService.joinGroup(new JoinGroupRequest(created.inviteCode(), null, null, null));
        groupService.joinVoice(created.id());
        groupService.disconnectMember(created.id(), recentMember.getId());

        Member stale = memberRepository.findByUser(staleMember).orElseThrow();
        stale.setDisconnectedAt(Instant.now().minus(3, ChronoUnit.MINUTES));
        memberRepository.save(stale);

        groupService.dropStaleVoicePresence();

        assertThat(memberRepository.findByUser(staleMember).orElseThrow().isInVoice()).isFalse();
        assertThat(memberRepository.findByUser(recentMember).orElseThrow().isInVoice()).isTrue();
    }

    @Test
    void theExpirySweepSeesAGroupOnlyWhileOneExists() {
        assertThat(groupService.hasGroups()).isFalse();
        User admin = persistUser("has-groups-admin");
        authenticateAs(admin);
        GroupDetailDTO created = groupService.createGroup(new CreateGroupRequest(null, null));
        assertThat(groupService.hasGroups()).isTrue();

        var group = groupRepository.findById(created.id()).orElseThrow();
        group.setExpiresAt(Instant.now().minus(1, ChronoUnit.MINUTES));
        groupRepository.save(group);
        groupService.deleteExpiredGroups();

        assertThat(groupService.hasGroups()).isFalse();
    }

    @Test
    void theVoiceSweepStaysAwakeOnlyWhileADisconnectedMemberIsStillMarkedInVoice() {
        User admin = persistUser("voice-pending-admin");
        User voiceMember = persistUser("voice-pending-member");
        authenticateAs(admin);
        GroupDetailDTO created = groupService.createGroup(new CreateGroupRequest(null, null));
        authenticateAs(voiceMember);
        groupService.joinGroup(new JoinGroupRequest(created.inviteCode(), null, null, null));
        groupService.joinVoice(created.id());
        assertThat(groupService.hasVoiceMembersAwaitingGrace()).isFalse();

        groupService.disconnectMember(created.id(), voiceMember.getId());
        assertThat(groupService.hasVoiceMembersAwaitingGrace()).isTrue();

        Member stale = memberRepository.findByUser(voiceMember).orElseThrow();
        stale.setDisconnectedAt(Instant.now().minus(3, ChronoUnit.MINUTES));
        memberRepository.save(stale);
        groupService.dropStaleVoicePresence();

        assertThat(groupService.hasVoiceMembersAwaitingGrace()).isFalse();
    }

    @Test
    void creatingAGroupWithReplaceCurrentGroupLeavesThePreviousGroupAndPromotesTheNextMember() {
        User firstAdmin = persistUser("replace-create-admin");
        User secondMember = persistUser("replace-create-second");

        authenticateAs(firstAdmin);
        GroupDetailDTO firstGroup = groupService.createGroup(new CreateGroupRequest(null, null));
        authenticateAs(secondMember);
        groupService.joinGroup(new JoinGroupRequest(firstGroup.inviteCode(), null, null, null));

        authenticateAs(firstAdmin);
        GroupDetailDTO secondGroup = groupService.createGroup(new CreateGroupRequest(null, null, true));

        assertThat(secondGroup.id()).isNotEqualTo(firstGroup.id());
        assertThat(secondGroup.members()).hasSize(1);
        assertThat(secondGroup.members().getFirst().displayName()).isEqualTo("replace-create-admin");

        authenticateAs(secondMember);
        GroupDetailDTO updatedFirstGroup = groupService.getGroup(firstGroup.id());
        assertThat(updatedFirstGroup.members()).hasSize(1);
        MemberDTO promotedMember = updatedFirstGroup.members().getFirst();
        assertThat(promotedMember.displayName()).isEqualTo("replace-create-second");
        assertThat(promotedMember.isAdmin()).isTrue();
    }

    @Test
    void joiningAnotherGroupWithReplaceCurrentGroupLeavesThePreviousGroupAndDeletesEmptyGroup() {
        User targetAdmin = persistUser("replace-join-target-admin");
        User movingUser = persistUser("replace-join-moving-user");

        authenticateAs(targetAdmin);
        GroupDetailDTO targetGroup = groupService.createGroup(new CreateGroupRequest(null, null));

        authenticateAs(movingUser);
        GroupDetailDTO initialGroup = groupService.createGroup(new CreateGroupRequest(null, null));

        GroupDetailDTO joinedGroup = groupService.joinGroup(
                new JoinGroupRequest(targetGroup.inviteCode(), null, null, null, true));

        assertThat(joinedGroup.id()).isEqualTo(targetGroup.id());
        assertThat(joinedGroup.members()).hasSize(2);
        assertThat(groupRepository.findById(initialGroup.id())).isEmpty();
    }

    private static final int CONCURRENT_SWAP_THREADS = 2;
    private static final int READY_TIMEOUT_SECONDS = 5;
    private static final int SWAP_TIMEOUT_SECONDS = 10;

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void concurrentOppositeGroupSwapsSucceedOrFailWithConflictNeverDeadlock() throws Exception {
        User firstAdmin = persistUser("swap-first-admin-" + System.nanoTime());
        User secondAdmin = persistUser("swap-second-admin-" + System.nanoTime());
        User firstSwapper = persistUser("swap-first-swapper-" + System.nanoTime());
        User secondSwapper = persistUser("swap-second-swapper-" + System.nanoTime());

        authenticateAs(firstAdmin);
        GroupDetailDTO firstGroup = groupService.createGroup(new CreateGroupRequest(null, null));
        authenticateAs(firstSwapper);
        groupService.joinGroup(new JoinGroupRequest(firstGroup.inviteCode(), null, null, null));

        authenticateAs(secondAdmin);
        GroupDetailDTO secondGroup = groupService.createGroup(new CreateGroupRequest(null, null));
        authenticateAs(secondSwapper);
        groupService.joinGroup(new JoinGroupRequest(secondGroup.inviteCode(), null, null, null));

        ExecutorService executorService = Executors.newFixedThreadPool(CONCURRENT_SWAP_THREADS);
        CountDownLatch readyLatch = new CountDownLatch(CONCURRENT_SWAP_THREADS);
        CountDownLatch startLatch = new CountDownLatch(1);
        CountDownLatch doneLatch = new CountDownLatch(CONCURRENT_SWAP_THREADS);

        List<Throwable> thrownErrors = Collections.synchronizedList(new ArrayList<>());
        List<GroupDetailDTO> successfulResults = Collections.synchronizedList(new ArrayList<>());

        executorService.submit(() -> {
            authenticateAs(firstSwapper);
            readyLatch.countDown();
            try {
                startLatch.await();
                GroupDetailDTO result = groupService.joinGroup(
                        new JoinGroupRequest(secondGroup.inviteCode(), null, null, null, true));
                successfulResults.add(result);
            } catch (Throwable throwable) {
                thrownErrors.add(throwable);
            } finally {
                doneLatch.countDown();
            }
        });

        executorService.submit(() -> {
            authenticateAs(secondSwapper);
            readyLatch.countDown();
            try {
                startLatch.await();
                GroupDetailDTO result = groupService.joinGroup(
                        new JoinGroupRequest(firstGroup.inviteCode(), null, null, null, true));
                successfulResults.add(result);
            } catch (Throwable throwable) {
                thrownErrors.add(throwable);
            } finally {
                doneLatch.countDown();
            }
        });

        readyLatch.await(READY_TIMEOUT_SECONDS, TimeUnit.SECONDS);
        startLatch.countDown();
        boolean completedInTime = doneLatch.await(SWAP_TIMEOUT_SECONDS, TimeUnit.SECONDS);
        executorService.shutdown();

        assertThat(completedInTime).isTrue();
        assertThat(successfulResults.size() + thrownErrors.size()).isEqualTo(CONCURRENT_SWAP_THREADS);
        for (Throwable throwable : thrownErrors) {
            assertThat(throwable).isInstanceOf(ConflictException.class);
        }
    }
}

package org.dariusturcu.backend.session;

import org.dariusturcu.backend.repository.SongConfirmationRepository;
import org.dariusturcu.backend.repository.SongReportRepository;
import org.dariusturcu.backend.service.AbuseVisibilityEvents;
import org.dariusturcu.backend.service.SongReportService;
import org.dariusturcu.backend.difficulty.DifficultyTunedSongSelector;
import org.dariusturcu.backend.model.mapper.GroupMapper;
import org.dariusturcu.backend.model.mapper.SessionMapper;
import org.dariusturcu.backend.repository.BetRepository;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.GuessRepository;
import org.dariusturcu.backend.repository.GuestRepository;
import org.dariusturcu.backend.repository.MemberRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.RoundRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.util.JwtUtil;
import org.dariusturcu.backend.service.AdmissionGuards;
import org.dariusturcu.backend.service.GameSongList;
import org.dariusturcu.backend.service.GameSessionQueryService;
import org.dariusturcu.backend.service.GameSessionRoundEngine;
import org.dariusturcu.backend.service.GameSessionService;
import org.dariusturcu.backend.service.GameSessionStore;
import org.dariusturcu.backend.service.GroupService;
import org.dariusturcu.backend.service.GroupSessionStateService;
import org.dariusturcu.backend.service.GuestService;
import org.dariusturcu.backend.service.InviteCodeGenerator;
import org.dariusturcu.backend.service.PlacementPreviewGate;
import org.dariusturcu.backend.service.PlacementPreviewService;
import org.dariusturcu.backend.service.PlayModePolicy;
import org.dariusturcu.backend.service.PlaylistAccessService;
import org.dariusturcu.backend.service.RemotePlayModeAllowlist;
import org.dariusturcu.backend.service.RemotePlayModePolicy;
import org.dariusturcu.backend.service.SessionAudioPauseService;
import org.dariusturcu.backend.service.SessionGuessService;
import org.dariusturcu.backend.service.SessionLifecycleService;
import org.dariusturcu.backend.service.SessionPresenceService;
import org.dariusturcu.backend.service.SessionResultsStore;
import org.dariusturcu.backend.service.SessionStartService;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class SessionFlowTestConfig {

    @Bean
    public PlayModePolicy playModePolicy() {
        return new RemotePlayModePolicy();
    }

    @Bean
    public PlacementPreviewGate placementPreviewGate() {
        return new PlacementPreviewGate();
    }

    @Bean
    public GameSongList gameSongList() {
        return new GameSongList();
    }

    // Full application tests scan this class too, so their real token service must win over the mock.
    @Bean
    public GuestService guestService(
            GroupRepository groupRepository,
            UserRepository userRepository,
            GuestRepository guestRepository,
            ObjectProvider<JwtUtil> jwtUtil,
            GroupMapper groupMapper,
            ApplicationEventPublisher eventPublisher) {
        return new GuestService(groupRepository, userRepository, guestRepository,
                jwtUtil.getIfAvailable(() -> org.mockito.Mockito.mock(JwtUtil.class)), groupMapper, eventPublisher);
    }

    @Bean
    public GroupSessionStateService groupSessionStateService(
            GroupRepository groupRepository,
            GroupMapper groupMapper,
            ApplicationEventPublisher eventPublisher,
            GameSessionRepository gameSessionRepository,
            GuestService guestService) {
        return new GroupSessionStateService(groupRepository, groupMapper, eventPublisher,
                AdmissionGuards.unlimited(gameSessionRepository),
                guestService);
    }

    @Bean
    public GameSessionStore gameSessionStore(
            GameSessionRepository gameSessionRepository,
            PlayerRepository playerRepository,
            RoundRepository roundRepository,
            ApplicationEventPublisher eventPublisher,
            SessionMapper sessionMapper,
            PlacementPreviewGate placementPreviewGate) {
        return new GameSessionStore(gameSessionRepository, playerRepository, roundRepository, eventPublisher,
                sessionMapper, placementPreviewGate);
    }

    @Bean
    public SessionLifecycleService sessionLifecycleService(
            GameSessionStore gameSessionStore,
            GameSessionRepository gameSessionRepository,
            PlayerRepository playerRepository,
            RoundRepository roundRepository,
            SessionResultsStore sessionResultsStore,
            ApplicationEventPublisher eventPublisher,
            GroupSessionStateService groupSessionStateService) {
        return new SessionLifecycleService(gameSessionStore, gameSessionRepository, playerRepository,
                roundRepository, sessionResultsStore, eventPublisher, groupSessionStateService);
    }

    @Bean
    public SessionAudioPauseService sessionAudioPauseService(
            GameSessionStore gameSessionStore,
            GameSessionRepository gameSessionRepository,
            RoundRepository roundRepository,
            PlayerRepository playerRepository,
            PlayModePolicy playModePolicy) {
        return new SessionAudioPauseService(gameSessionStore, gameSessionRepository, roundRepository,
                playerRepository, playModePolicy);
    }

    @Bean
    public GameSessionRoundEngine gameSessionRoundEngine(
            GameSessionRepository gameSessionRepository,
            PlayerRepository playerRepository,
            RoundRepository roundRepository,
            BetRepository betRepository,
            SongRepository songRepository,
            GameSessionStore gameSessionStore,
            SessionAudioPauseService sessionAudioPauseService,
            SessionLifecycleService sessionLifecycleService,
            SessionGuessService sessionGuessService,
            SongReportService songReportService,
            ApplicationEventPublisher eventPublisher) {
        return new GameSessionRoundEngine(gameSessionRepository, playerRepository, roundRepository,
                betRepository, songRepository, gameSessionStore, sessionAudioPauseService,
                sessionLifecycleService, sessionGuessService, songReportService, eventPublisher);
    }

    @Bean
    public SongReportService songReportService(
            SongReportRepository songReportRepository,
            SongConfirmationRepository songConfirmationRepository,
            SongRepository songRepository) {
        return new SongReportService(songReportRepository, songConfirmationRepository, songRepository,
                org.mockito.Mockito.mock(AbuseVisibilityEvents.class));
    }

    @Bean
    public SessionGuessService sessionGuessService(
            GameSessionStore gameSessionStore,
            GuessRepository guessRepository,
            PlayerRepository playerRepository,
            ApplicationEventPublisher eventPublisher) {
        return new SessionGuessService(gameSessionStore, guessRepository, playerRepository, eventPublisher);
    }

    @Bean
    public GameSessionQueryService gameSessionQueryService(
            GameSessionStore gameSessionStore,
            GameSessionRepository gameSessionRepository,
            SessionMapper sessionMapper) {
        return new GameSessionQueryService(gameSessionStore, gameSessionRepository, sessionMapper);
    }

    @Bean
    public PlacementPreviewService placementPreviewService(
            GameSessionQueryService gameSessionQueryService,
            PlacementPreviewGate placementPreviewGate,
            ApplicationEventPublisher eventPublisher) {
        return new PlacementPreviewService(gameSessionQueryService, placementPreviewGate, eventPublisher);
    }

    @Bean
    public SessionPresenceService sessionPresenceService(
            GameSessionStore gameSessionStore,
            GameSessionRepository gameSessionRepository,
            PlayerRepository playerRepository,
            RoundRepository roundRepository,
            GameSessionRoundEngine gameSessionRoundEngine,
            SessionLifecycleService sessionLifecycleService,
            SessionAudioPauseService sessionAudioPauseService,
            GroupService groupService) {
        return new SessionPresenceService(gameSessionStore, gameSessionRepository, playerRepository,
                roundRepository, gameSessionRoundEngine, sessionLifecycleService, sessionAudioPauseService,
                groupService);
    }

    @Bean
    public SessionStartService sessionStartService(
            GameSessionRepository gameSessionRepository,
            GroupRepository groupRepository,
            DifficultyTunedSongSelector difficultySelector,
            GameSongList gameSongList,
            GameSessionRoundEngine gameSessionRoundEngine,
            GroupSessionStateService groupSessionStateService,
            PlaylistRepository playlistRepository,
            PlaylistAccessService playlistAccessService,
            ApplicationEventPublisher eventPublisher) {
        return new SessionStartService(gameSessionRepository, groupRepository, difficultySelector,
                gameSongList, gameSessionRoundEngine, groupSessionStateService,
                AdmissionGuards.unlimited(gameSessionRepository),
                new RemotePlayModeAllowlist(RemotePlayModeAllowlist.ALL_ACCOUNTS), playlistRepository,
                playlistAccessService, eventPublisher);
    }

    @Bean
    public GroupService groupService(
            GroupRepository groupRepository,
            MemberRepository memberRepository,
            GameSessionRepository gameSessionRepository,
            PlaylistRepository playlistRepository,
            GroupMapper groupMapper,
            ApplicationEventPublisher eventPublisher,
            PlaylistAccessService playlistAccessService,
            GroupSessionStateService groupSessionStateService,
            SessionStartService sessionStartService) {
        return new GroupService(groupRepository, memberRepository, gameSessionRepository, playlistRepository,
                groupMapper, eventPublisher, playlistAccessService,
                AdmissionGuards.unlimited(gameSessionRepository), new InviteCodeGenerator(),
                groupSessionStateService, sessionStartService,
                new RemotePlayModeAllowlist(RemotePlayModeAllowlist.ALL_ACCOUNTS));
    }

    @Bean
    public GameSessionService gameSessionService(
            SessionStartService sessionStartService,
            GameSessionRoundEngine gameSessionRoundEngine,
            SessionPresenceService sessionPresenceService,
            SessionAudioPauseService sessionAudioPauseService,
            SessionGuessService sessionGuessService,
            GameSessionQueryService gameSessionQueryService,
            PlacementPreviewService placementPreviewService,
            SessionLifecycleService sessionLifecycleService) {
        return new GameSessionService(sessionStartService, gameSessionRoundEngine, sessionPresenceService,
                sessionAudioPauseService, sessionGuessService, gameSessionQueryService,
                placementPreviewService, sessionLifecycleService);
    }
}

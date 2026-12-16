package org.dariusturcu.backend.service;

import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.model.mapper.SessionMapper;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerCard;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundLinkOutDTO;
import org.dariusturcu.backend.model.session.RoundStatus;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class GameSessionQueryServiceTest {

    private static final long SESSION_ID = 1L;
    private static final long GROUP_ID = 2L;
    private static final long ROUND_ID = 3L;
    private static final long ACTIVE_PLAYER_ID = 4L;
    private static final long ACTIVE_USER_ID = 14L;
    private static final long OTHER_PLAYER_ID = 5L;
    private static final long OTHER_USER_ID = 15L;
    private static final int ROUND_NUMBER = 2;
    private static final int RELEASE_YEAR = 1999;
    private static final String YOUTUBE_ID = "dQw4w9WgXcQ";
    private static final String TITLE = "Round Song";
    private static final String COLOR = "abcdef";

    @Mock
    private GameSessionStore gameSessionStore;
    @Mock
    private GameSessionRepository gameSessionRepository;
    @Mock
    private SessionMapper sessionMapper;

    private GameSessionQueryService service;

    @BeforeEach
    void setUp() {
        service = new GameSessionQueryService(gameSessionStore, gameSessionRepository, sessionMapper);
    }

    @Test
    void readsDelegateToTheSharedStore() {
        GameSession session = new GameSession();
        Round round = new Round();
        when(gameSessionStore.getSession(SESSION_ID)).thenReturn(session);
        when(gameSessionStore.getActiveSessionForGroup(GROUP_ID)).thenReturn(session);
        when(gameSessionStore.getCurrentRound(session)).thenReturn(round);

        assertThat(service.getSession(SESSION_ID)).isSameAs(session);
        assertThat(service.getActiveSessionForGroup(GROUP_ID)).isSameAs(session);
        assertThat(service.getCurrentRoundOrNull(session)).isSameAs(round);
    }

    @Test
    void loadPlacementPreviewEntryReadsOnlyARunningAwaitingPlacementRound() {
        GameSession session = new GameSession();
        session.setStatus(SessionStatus.IN_PROGRESS);
        Round round = awaitingRound(session);
        when(gameSessionRepository.findById(SESSION_ID)).thenReturn(Optional.of(session));
        when(gameSessionStore.getCurrentRound(session)).thenReturn(round);

        Optional<PlacementPreviewGate.Entry> entry = service.loadPlacementPreviewEntry(SESSION_ID);

        assertThat(entry).isPresent();
        assertThat(entry.get().roundId()).isEqualTo(ROUND_ID);
        assertThat(entry.get().activePlayerUserId()).isEqualTo(ACTIVE_USER_ID);
        assertThat(entry.get().activePlayerId()).isEqualTo(ACTIVE_PLAYER_ID);
        assertThat(entry.get().activePlayerTimelineSize()).isEqualTo(1);

        session.setStatus(SessionStatus.COMPLETED);
        assertThat(service.loadPlacementPreviewEntry(SESSION_ID)).isEmpty();
    }

    @Test
    void loadPlacementPreviewEntryIsEmptyBetweenRounds() {
        GameSession session = new GameSession();
        session.setStatus(SessionStatus.IN_PROGRESS);
        Round round = awaitingRound(session);
        round.setStatus(RoundStatus.COUNTDOWN);
        when(gameSessionRepository.findById(SESSION_ID)).thenReturn(Optional.of(session));
        when(gameSessionStore.getCurrentRound(session)).thenReturn(round);

        assertThat(service.loadPlacementPreviewEntry(SESSION_ID)).isEmpty();
    }

    @Test
    void theRoundDjReceivesTheWatchUrlWhilePlaybackIsOpen() {
        GameSession session = new GameSession();
        Player activePlayer = player(session, ACTIVE_PLAYER_ID, ACTIVE_USER_ID, 0);
        Player djPlayer = player(session, OTHER_PLAYER_ID, OTHER_USER_ID, 1);
        Round round = awaitingRound(session);
        round.setDjPlayer(djPlayer);
        round.setSong(song());
        when(gameSessionStore.getSession(SESSION_ID)).thenReturn(session);
        when(gameSessionStore.findPlayerByUserId(session, OTHER_USER_ID)).thenReturn(djPlayer);
        when(gameSessionStore.requireCurrentRound(session)).thenReturn(round);
        when(sessionMapper.artistNames(round.getSong())).thenReturn("Artist One");

        RoundLinkOutDTO linkOut = service.getCurrentRoundLinkOut(SESSION_ID, OTHER_USER_ID);

        assertThat(linkOut.youtubeId()).isEqualTo(YOUTUBE_ID);
        assertThat(linkOut.watchUrl()).isEqualTo("https://www.youtube.com/watch?v=" + YOUTUBE_ID);
        assertThat(linkOut.artist()).isEqualTo("Artist One");
        assertThat(linkOut.title()).isEqualTo(TITLE);
        assertThat(linkOut.releaseYear()).isEqualTo(RELEASE_YEAR);
    }

    @Test
    void aNonDjAndARevealedRoundAreRefused() {
        GameSession session = new GameSession();
        Player activePlayer = player(session, ACTIVE_PLAYER_ID, ACTIVE_USER_ID, 0);
        Player djPlayer = player(session, OTHER_PLAYER_ID, OTHER_USER_ID, 1);
        Round round = awaitingRound(session);
        round.setDjPlayer(djPlayer);
        when(gameSessionStore.getSession(SESSION_ID)).thenReturn(session);
        when(gameSessionStore.findPlayerByUserId(session, ACTIVE_USER_ID)).thenReturn(activePlayer);
        when(gameSessionStore.requireCurrentRound(session)).thenReturn(round);
        when(gameSessionStore.findPlayerByUserId(session, OTHER_USER_ID)).thenReturn(djPlayer);

        assertThatThrownBy(() -> service.getCurrentRoundLinkOut(SESSION_ID, ACTIVE_USER_ID))
                .isInstanceOf(AccessDeniedException.class);

        round.setStatus(RoundStatus.REVEALED);
        assertThatThrownBy(() -> service.getCurrentRoundLinkOut(SESSION_ID, OTHER_USER_ID))
                .isInstanceOf(ConflictException.class);
    }

    private Round awaitingRound(GameSession session) {
        Player activePlayer = player(session, ACTIVE_PLAYER_ID, ACTIVE_USER_ID, 0);
        Player djPlayer = player(session, OTHER_PLAYER_ID, OTHER_USER_ID, 1);
        Song anchorSong = new Song();
        anchorSong.setReleaseYear(1990);
        activePlayer.addCard(PlayerCard.of(anchorSong));
        Round round = new Round();
        round.setId(ROUND_ID);
        round.setSession(session);
        round.setRoundNumber(ROUND_NUMBER);
        round.setActivePlayer(activePlayer);
        round.setDjPlayer(djPlayer);
        round.setStatus(RoundStatus.AWAITING_PLACEMENT);
        return round;
    }

    private Player player(GameSession session, long id, long userId, int turnOrder) {
        User user = new User();
        user.setId(userId);
        Player player = new Player();
        player.setId(id);
        player.setUser(user);
        player.setTurnOrder(turnOrder);
        player.setTimeline(new ArrayList<>());
        player.setSession(session);
        session.getPlayers().add(player);
        return player;
    }

    private Song song() {
        Song song = new Song();
        song.setYoutubeId(YOUTUBE_ID);
        song.setTitle(TITLE);
        song.setReleaseYear(RELEASE_YEAR);
        song.setColor(COLOR);
        return song;
    }
}

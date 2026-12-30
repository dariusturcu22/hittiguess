package org.dariusturcu.backend.service;

import org.dariusturcu.backend.analytics.AnalyticsEventType;
import org.dariusturcu.backend.analytics.UsageEvent;
import org.dariusturcu.backend.difficulty.DifficultyTier;
import org.dariusturcu.backend.difficulty.DifficultyTunedSongSelector;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.model.group.AudioCheckStatus;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupDetailDTO;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.group.PlayMode;
import org.dariusturcu.backend.model.group.SongCheckDTO;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerCard;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.VerificationStatus;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import java.util.Set;
import java.util.stream.LongStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SessionStartServiceTest {

    private static final long GROUP_ID = 10L;
    private static final long ADMIN_USER_ID = 1L;
    private static final long OTHER_USER_ID = 2L;
    private static final int WIN_CONDITION_CARD_COUNT = 2;
    private static final int SONG_COUNT_HEADROOM = 3;
    private static final int REQUIRED_SONG_COUNT = 2 * WIN_CONDITION_CARD_COUNT * SONG_COUNT_HEADROOM;
    private static final long FIRST_SONG_ID = 101L;
    private static final long LAST_SONG_ID = FIRST_SONG_ID + REQUIRED_SONG_COUNT - 1;
    private static final Long UNSAVED_PLAYLIST_ID = 31L;
    private static final Long OTHER_UNSAVED_PLAYLIST_ID = 32L;
    private static final int STARTING_TOKEN_COUNT = 2;
    private static final long SHUFFLE_SEED = 7L;
    private static final int LARGE_GROUP_PLAYER_COUNT = 4;
    private static final int LARGE_POOL_SIZE =
            LARGE_GROUP_PLAYER_COUNT * WinConditionLimits.MAX_CARD_COUNT_LARGE_GROUP * SONG_COUNT_HEADROOM;

    @Mock
    private GameSessionRepository gameSessionRepository;
    @Mock
    private GroupRepository groupRepository;
    @Mock
    private DifficultyTunedSongSelector difficultySelector;
    @Mock
    private GameSessionRoundEngine gameSessionRoundEngine;
    @Mock
    private GroupSessionStateService groupSessionStateService;
    @Mock
    private GameSessionAdmissionGuard admissionGuard;
    @Mock
    private PlaylistRepository playlistRepository;
    @Mock
    private PlaylistAccessService playlistAccessService;

    @Mock
    private ApplicationEventPublisher eventPublisher;

    private SessionStartService service;
    private final Map<Long, Song> songsById = new HashMap<>();
    private long nextPlayerId = 1_000L;

    @BeforeEach
    void setUp() {
        service = new SessionStartService(gameSessionRepository, groupRepository, difficultySelector,
                new GameSongList(new Random(SHUFFLE_SEED)), gameSessionRoundEngine, groupSessionStateService,
                admissionGuard, new RemotePlayModeAllowlist(RemotePlayModeAllowlist.ALL_ACCOUNTS), playlistRepository,
                playlistAccessService, eventPublisher);
        lenient().when(gameSessionRepository.save(any(GameSession.class))).thenAnswer(invocation -> {
            GameSession savedSession = invocation.getArgument(0);
            for (Player player : savedSession.getPlayers()) {
                if (player.getId() == null) {
                    player.setId(nextPlayerId++);
                }
            }
            return savedSession;
        });
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void aPlaylistStartBuildsPlayersFromConnectedMembersAndStartsTheFirstRotatingRound() {
        Group group = group(DjMode.ROTATING, songIds(REQUIRED_SONG_COUNT));
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));

        GameSession session = service.startSession(GROUP_ID);

        assertThat(session.getGroupId()).isEqualTo(GROUP_ID);
        assertThat(session.getStatus().name()).isEqualTo("IN_PROGRESS");
        assertThat(session.getDjMode()).isEqualTo(DjMode.ROTATING);
        assertThat(session.getWinConditionCardCount()).isEqualTo(WIN_CONDITION_CARD_COUNT);
        assertThat(session.getCurrentRoundNumber()).isZero();
        assertThat(session.getCurrentGameRoundNumber()).isEqualTo(1);
        assertThat(session.getPlayers()).hasSize(2);
        assertThat(session.getPlayers()).allSatisfy(player -> {
            assertThat(player.getTokenCount()).isEqualTo(STARTING_TOKEN_COUNT);
            assertThat(player.getStatus().name()).isEqualTo("ACTIVE");
            assertThat(player.isConnected()).isTrue();
            assertThat(player.getTimeline()).hasSize(1);
            assertThat(player.getTotalArtistsGuessed()).isZero();
            assertThat(player.getTotalTitlesGuessed()).isZero();
        });
        assertThat(session.getPlayers().getFirst().getUser().getId()).isEqualTo(ADMIN_USER_ID);
        assertThat(session.getPlayers().getFirst().getAudioStatus()).isEqualTo(AudioCheckStatus.OK);
        assertThat(session.getPlayers().getFirst().getAudioCaptureId()).isEqualTo("capture-admin");
        assertThat(session.getPlayers().getLast().getAudioStatus()).isNull();
        assertThat(session.getSongQueue()).hasSize(REQUIRED_SONG_COUNT - 2);
        verify(eventPublisher).publishEvent(UsageEvent.of(AnalyticsEventType.GAME_SESSION_STARTED));
        verify(gameSessionRoundEngine).createRound(eq(session), eq(session.getPlayers().getFirst()),
                eq(session.getPlayers().getLast()));
    }

    @Test
    void aFixedDjGroupExcludesTheDjFromTheFirstActiveTurn() {
        Group group = group(DjMode.FIXED, songIds(REQUIRED_SONG_COUNT));
        group.setFixedDjMemberId(group.getMembers().getLast().getId());
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));

        GameSession session = service.startSession(GROUP_ID);

        Player fixedDj = session.getPlayers().getLast();
        assertThat(session.getFixedDjPlayerId()).isEqualTo(fixedDj.getId());
        verify(gameSessionRoundEngine).createRound(eq(session), eq(session.getPlayers().getFirst()), eq(fixedDj));
    }

    @Test
    void aStartRefusesFewerThanTwoConnectedMembersOrTooSmallAPool() {
        Group lonelyGroup = group(DjMode.ROTATING, songIds(REQUIRED_SONG_COUNT));
        lonelyGroup.getMembers().getLast().setConnected(false);
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(lonelyGroup));

        assertThatThrownBy(() -> service.startSession(GROUP_ID)).isInstanceOf(ConflictException.class);

        Group shortPoolGroup = group(DjMode.ROTATING, songIds(REQUIRED_SONG_COUNT - 1));
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(shortPoolGroup));

        assertThatThrownBy(() -> service.startSession(GROUP_ID)).isInstanceOf(ConflictException.class);
        verify(admissionGuard, org.mockito.Mockito.times(2)).requireAdmissionCapacity();
    }

    @Test
    void aSongWithNoYearNeverEntersAGame() {
        Group group = group(DjMode.ROTATING, songIds(REQUIRED_SONG_COUNT + 1));
        songsById.get(LAST_SONG_ID + 1).setReleaseYear(Song.NO_RELEASE_YEAR);
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));

        GameSession session = service.startSession(GROUP_ID);

        assertThat(session.getSongQueue()).hasSize(REQUIRED_SONG_COUNT - 2).doesNotContain(LAST_SONG_ID + 1);
        assertThat(session.getPlayers()).flatExtracting(Player::getTimeline)
                .allSatisfy(card -> assertThat(((PlayerCard) card).getReleaseYear()).isPositive());
    }

    @Test
    void unconfirmedSongsPlayUnlessTheGroupChoseConfirmedYearsOnly() {
        Group group = group(DjMode.ROTATING, songIds(REQUIRED_SONG_COUNT + 2));
        songsById.get(LAST_SONG_ID + 1).setVerificationStatus(VerificationStatus.UNVERIFIED);
        songsById.get(LAST_SONG_ID + 2).setVerificationStatus(VerificationStatus.NEEDS_REVIEW);
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));

        assertThat(playedSongCount(service.startSession(GROUP_ID))).isEqualTo(REQUIRED_SONG_COUNT + 2);

        group.setConfirmedYearsOnly(true);
        GameSession confirmedSession = service.startSession(GROUP_ID);

        assertThat(playedSongCount(confirmedSession)).isEqualTo(REQUIRED_SONG_COUNT);
        assertThat(confirmedSession.getSongQueue()).doesNotContain(LAST_SONG_ID + 1, LAST_SONG_ID + 2);
    }

    @Test
    void theSongCheckGivesBothCountsForEitherAnswer() {
        Group group = group(DjMode.ROTATING, songIds(REQUIRED_SONG_COUNT + 1));
        songsById.get(103L).setVerificationStatus(VerificationStatus.UNVERIFIED);
        songsById.get(104L).setVerificationStatus(VerificationStatus.UNVERIFIED);
        songsById.get(LAST_SONG_ID + 1).setReleaseYear(Song.NO_RELEASE_YEAR);
        authenticateAs(group.getMembers().getFirst().getUser());
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));

        assertThat(service.checkSongs(GROUP_ID)).isEqualTo(new SongCheckDTO(
                REQUIRED_SONG_COUNT, REQUIRED_SONG_COUNT, 2, true, REQUIRED_SONG_COUNT, REQUIRED_SONG_COUNT - 2));

        group.setConfirmedYearsOnly(true);

        assertThat(service.checkSongs(GROUP_ID)).isEqualTo(new SongCheckDTO(
                REQUIRED_SONG_COUNT - 2, REQUIRED_SONG_COUNT, 2, false, REQUIRED_SONG_COUNT, REQUIRED_SONG_COUNT - 2));
        assertThatThrownBy(() -> service.startSession(GROUP_ID)).isInstanceOf(ConflictException.class);
    }

    private static int playedSongCount(GameSession session) {
        return session.getSongQueue().size() + session.getPlayers().stream().mapToInt(player -> player.getTimeline().size()).sum();
    }

    @Test
    void songsWithNoYearDoNotCountTowardsTheNeededSongs() {
        Group group = group(DjMode.ROTATING, songIds(REQUIRED_SONG_COUNT));
        songsById.get(104L).setReleaseYear(Song.NO_RELEASE_YEAR);
        authenticateAs(group.getMembers().getFirst().getUser());
        when(groupRepository.findByIdForUpdate(GROUP_ID)).thenReturn(Optional.of(group));

        assertThatThrownBy(() -> service.beginAudioCheck(GROUP_ID))
                .isInstanceOf(ConflictException.class)
                .hasMessage("Not enough songs. This game needs " + REQUIRED_SONG_COUNT + ", and you have " + (REQUIRED_SONG_COUNT - 1) + ".");
    }

    @Test
    void theSongCheckCountsOnlyPlayableSongsAgainstWhatAStartNeeds() {
        Group group = group(DjMode.ROTATING, songIds(REQUIRED_SONG_COUNT));
        songsById.get(104L).setReleaseYear(Song.NO_RELEASE_YEAR);
        authenticateAs(group.getMembers().getFirst().getUser());
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));

        assertThat(service.checkSongs(GROUP_ID)).isEqualTo(new SongCheckDTO(REQUIRED_SONG_COUNT - 1, REQUIRED_SONG_COUNT, 2, false));

        songsById.get(104L).setReleaseYear(1990);

        assertThat(service.checkSongs(GROUP_ID)).isEqualTo(new SongCheckDTO(REQUIRED_SONG_COUNT, REQUIRED_SONG_COUNT, 2, true));
    }

    @Test
    void theSongCheckOfAnAdminWaitingAloneCountsTheFewestPlayersAGameAllows() {
        Group group = group(DjMode.ROTATING, List.of());
        group.getMembers().getLast().setConnected(false);
        authenticateAs(group.getMembers().getFirst().getUser());
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));

        assertThat(service.checkSongs(GROUP_ID)).isEqualTo(new SongCheckDTO(0, REQUIRED_SONG_COUNT, 2, false));
    }

    @Test
    void anUnsavedChoiceIsCountedInsteadOfTheSavedOne() {
        Group group = group(DjMode.ROTATING, List.of());
        authenticateAs(group.getMembers().getFirst().getUser());
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));
        when(playlistRepository.findById(UNSAVED_PLAYLIST_ID)).thenReturn(Optional.of(playlistOf(songIds(REQUIRED_SONG_COUNT - 1))));
        when(playlistRepository.findById(OTHER_UNSAVED_PLAYLIST_ID)).thenReturn(Optional.of(playlistOf(List.of(LAST_SONG_ID))));

        assertThat(service.checkSongs(GROUP_ID, null, Set.of(UNSAVED_PLAYLIST_ID), false))
                .isEqualTo(new SongCheckDTO(REQUIRED_SONG_COUNT - 1, REQUIRED_SONG_COUNT, 2, false));
        assertThat(service.checkSongs(GROUP_ID, null, Set.of(UNSAVED_PLAYLIST_ID, OTHER_UNSAVED_PLAYLIST_ID), false))
                .isEqualTo(new SongCheckDTO(REQUIRED_SONG_COUNT, REQUIRED_SONG_COUNT, 2, true));
    }

    @Test
    void anUnsavedDifficultyIsCountedFromTheCatalog() {
        Group group = group(DjMode.ROTATING, songIds(REQUIRED_SONG_COUNT));
        authenticateAs(group.getMembers().getFirst().getUser());
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));
        when(difficultySelector.countPreparedInternational(DifficultyTier.HARD, REQUIRED_SONG_COUNT)).thenReturn(7);

        assertThat(service.checkSongs(GROUP_ID, DifficultyTier.HARD, null, false))
                .isEqualTo(new SongCheckDTO(7, REQUIRED_SONG_COUNT, 2, false));
    }

    @Test
    void aDifficultyPoolThatLosesDuplicatesStillStarts() {
        Group group = group(DjMode.ROTATING, List.of());
        group.setDifficultyTier(DifficultyTier.HARD);
        authenticateAs(group.getMembers().getFirst().getUser());
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));
        List<Song> preparedSongs = songs(songIds(REQUIRED_SONG_COUNT).stream().mapToLong(Long::longValue).toArray());
        preparedSongs.getLast().setTitle(preparedSongs.getFirst().getTitle());
        when(difficultySelector.countPreparedInternational(DifficultyTier.HARD, REQUIRED_SONG_COUNT)).thenReturn(REQUIRED_SONG_COUNT);
        when(difficultySelector.selectPreparedInternational(DifficultyTier.HARD, REQUIRED_SONG_COUNT)).thenReturn(preparedSongs);

        assertThat(service.checkSongs(GROUP_ID).enoughSongs()).isTrue();
        assertThat(playedSongCount(service.startSession(GROUP_ID))).isEqualTo(REQUIRED_SONG_COUNT - 1);
    }

    @Test
    void anUnsavedChoiceMayNotUseADeletedOrPrivatePlaylist() {
        Group group = group(DjMode.ROTATING, List.of());
        authenticateAs(group.getMembers().getFirst().getUser());
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));
        when(playlistRepository.findById(UNSAVED_PLAYLIST_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.checkSongs(GROUP_ID, null, Set.of(UNSAVED_PLAYLIST_ID), false))
                .isInstanceOf(ResourceNotFoundException.class);

        Playlist privatePlaylist = playlistOf(List.of(FIRST_SONG_ID));
        when(playlistRepository.findById(UNSAVED_PLAYLIST_ID)).thenReturn(Optional.of(privatePlaylist));
        doThrow(new AccessDeniedException("private")).when(playlistAccessService).requireRead(eq(privatePlaylist), any());

        assertThatThrownBy(() -> service.checkSongs(GROUP_ID, null, Set.of(UNSAVED_PLAYLIST_ID), false))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void onlyTheAdminMayCheckTheSongs() {
        Group group = group(DjMode.ROTATING, List.of(101L));
        authenticateAs(group.getMembers().getLast().getUser());
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));

        assertThatThrownBy(() -> service.checkSongs(GROUP_ID)).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void aStartLowersASavedCardTargetToTheLimitForThePlayersWhoJoined() {
        Group group = group(DjMode.ROTATING, LongStream.range(0, LARGE_POOL_SIZE).map(offset -> offset + 1_000).boxed().toList());
        Instant joinedAt = Instant.now();
        for (long userId = OTHER_USER_ID + 1; userId <= LARGE_GROUP_PLAYER_COUNT; userId++) {
            member(group, user(userId, "player-" + userId), false, joinedAt.plusSeconds(userId),
                    AudioCheckStatus.NOT_SHARED, null);
        }
        group.setWinConditionCardCount(WinConditionLimits.MAX_CARD_COUNT_SMALL_GROUP);
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));

        GameSession session = service.startSession(GROUP_ID);

        assertThat(session.getWinConditionCardCount()).isEqualTo(WinConditionLimits.MAX_CARD_COUNT_LARGE_GROUP);
    }

    @Test
    void beginAudioCheckValidatesThePoolAndDelegatesTheStateChange() {
        Group group = group(DjMode.ROTATING, List.of());
        Playlist playlist = new Playlist();
        songs(songIds(REQUIRED_SONG_COUNT).stream().mapToLong(Long::longValue).toArray()).forEach(playlist::addSong);
        group.getPlaylists().add(playlist);
        group.setStatus(GroupStatus.OPEN);
        authenticateAs(group.getMembers().getFirst().getUser());
        when(groupRepository.findByIdForUpdate(GROUP_ID)).thenReturn(Optional.of(group));
        GroupDetailDTO detail = mock(GroupDetailDTO.class);
        when(groupSessionStateService.beginAudioCheck(GROUP_ID)).thenReturn(detail);

        GroupDetailDTO result = service.beginAudioCheck(GROUP_ID);

        assertThat(result).isSameAs(detail);
        verify(admissionGuard).requireAdmissionCapacity();
        verify(groupSessionStateService).beginAudioCheck(GROUP_ID);
    }

    @Test
    void beginAudioCheckStartsARoomSessionWithoutTheAudioCheck() {
        Group group = group(DjMode.ROTATING, songIds(REQUIRED_SONG_COUNT));
        group.setPlayMode(PlayMode.ROOM);
        authenticateAs(group.getMembers().getFirst().getUser());
        when(groupRepository.findByIdForUpdate(GROUP_ID)).thenReturn(Optional.of(group));
        GroupDetailDTO started = mock(GroupDetailDTO.class);
        when(groupSessionStateService.startRoomSession(GROUP_ID)).thenReturn(started);

        GroupDetailDTO result = service.beginAudioCheck(GROUP_ID);

        assertThat(result).isSameAs(started);
        verify(groupSessionStateService).startRoomSession(GROUP_ID);
        verify(groupSessionStateService, org.mockito.Mockito.never()).beginAudioCheck(anyLong());
        org.mockito.ArgumentCaptor<GameSession> savedSession =
                org.mockito.ArgumentCaptor.forClass(GameSession.class);
        verify(gameSessionRepository).save(savedSession.capture());
        assertThat(savedSession.getValue().getPlayMode()).isEqualTo(PlayMode.ROOM);
        assertThat(savedSession.getValue().getDjMode()).isEqualTo(DjMode.ROTATING);
        assertThat(savedSession.getValue().getPlayers()).allSatisfy(player -> {
            assertThat(player.isCanDj()).isFalse();
            assertThat(player.getAudioStatus()).isNull();
            assertThat(player.getAudioCaptureId()).isNull();
        });
    }

    @Test
    void aRoomSessionKeepsTheFixedDjChosenInTheLobby() {
        Group group = group(DjMode.FIXED, songIds(REQUIRED_SONG_COUNT));
        group.setPlayMode(PlayMode.ROOM);
        group.setFixedDjMemberId(group.getMembers().getLast().getId());
        authenticateAs(group.getMembers().getFirst().getUser());
        when(groupRepository.findByIdForUpdate(GROUP_ID)).thenReturn(Optional.of(group));
        when(groupSessionStateService.startRoomSession(GROUP_ID)).thenReturn(mock(GroupDetailDTO.class));

        service.beginAudioCheck(GROUP_ID);

        org.mockito.ArgumentCaptor<GameSession> savedSession =
                org.mockito.ArgumentCaptor.forClass(GameSession.class);
        verify(gameSessionRepository, org.mockito.Mockito.atLeastOnce()).save(savedSession.capture());
        GameSession session = savedSession.getValue();
        assertThat(session.getDjMode()).isEqualTo(DjMode.FIXED);
        assertThat(session.getPlayers().getLast().getDisplayName())
                .isEqualTo(group.getMembers().getLast().getDisplayName());
        verify(gameSessionRoundEngine).createRound(eq(session), eq(session.getPlayers().getFirst()),
                eq(session.getPlayers().getLast()));
    }

    @Test
    void beginAudioCheckRefusesANonAdmin() {
        Group group = group(DjMode.ROTATING, List.of());
        authenticateAs(group.getMembers().getLast().getUser());
        when(groupRepository.findByIdForUpdate(GROUP_ID)).thenReturn(Optional.of(group));

        assertThatThrownBy(() -> service.beginAudioCheck(GROUP_ID))
                .isInstanceOf(AccessDeniedException.class);
        verify(groupSessionStateService, org.mockito.Mockito.never()).beginAudioCheck(anyLong());
    }

    private Group group(DjMode djMode, List<Long> playlistSongIds) {
        Group group = new Group();
        group.setId(GROUP_ID);
        group.setDjMode(djMode);
        group.setPlayMode(PlayMode.REMOTE);
        group.setWinConditionCardCount(WIN_CONDITION_CARD_COUNT);
        group.setStatus(GroupStatus.OPEN);
        Instant joinedAt = Instant.now().minusSeconds(60);
        User admin = user(ADMIN_USER_ID, "admin");
        Member adminMember = member(group, admin, true, joinedAt, AudioCheckStatus.OK, "capture-admin");
        User other = user(OTHER_USER_ID, "other");
        member(group, other, false, joinedAt.plusSeconds(1), AudioCheckStatus.NOT_SHARED, null);
        if (!playlistSongIds.isEmpty()) {
            group.getPlaylists().add(playlistOf(playlistSongIds));
        }
        return group;
    }

    private static List<Long> songIds(int songCount) {
        return LongStream.range(FIRST_SONG_ID, FIRST_SONG_ID + songCount).boxed().toList();
    }

    private Playlist playlistOf(List<Long> songIds) {
        Playlist playlist = new Playlist();
        songs(songIds.stream().mapToLong(Long::longValue).toArray()).forEach(playlist::addSong);
        return playlist;
    }

    private Member member(Group group, User user, boolean admin, Instant joinedAt,
                          AudioCheckStatus audioStatus, String captureId) {
        Member member = new Member();
        member.setId(user.getId() + 100L);
        member.setUser(user);
        member.setDisplayName(user.getUsername());
        member.setAdmin(admin);
        member.setConnected(true);
        member.setJoinedAt(joinedAt);
        member.setAudioCheckStatus(audioStatus);
        member.setAudioCaptureId(captureId);
        member.setCanShareAudio(true);
        group.addMember(member);
        return member;
    }

    private User user(long id, String username) {
        User user = new User();
        user.setId(id);
        user.setUsername(username);
        user.setRole(Role.USER);
        return user;
    }

    private List<Song> songs(long... ids) {
        return java.util.Arrays.stream(ids).mapToObj(songId -> {
            Song song = new Song();
            song.setId(songId);
            song.setTitle("Song " + songId);
            song.setReleaseYear(1990);
            song.setVerificationStatus(VerificationStatus.VERIFIED);
            songsById.put(songId, song);
            return song;
        }).toList();
    }

    private void authenticateAs(User user) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null));
    }
}

package org.dariusturcu.backend.service;

import org.dariusturcu.backend.difficulty.DifficultyTier;
import org.dariusturcu.backend.difficulty.DifficultyTunedSongSelector;
import org.dariusturcu.backend.difficulty.ScoredSong;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.model.group.AudioCheckStatus;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupDetailDTO;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.GenerateDifficultySetRequest;
import org.dariusturcu.backend.model.session.GeneratedSongPreviewDTO;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.SongArtist;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Random;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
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
    private static final int STARTING_TOKEN_COUNT = 2;
    private static final long SHUFFLE_SEED = 7L;

    @Mock
    private GameSessionRepository gameSessionRepository;
    @Mock
    private GroupRepository groupRepository;
    @Mock
    private SongRepository songRepository;
    @Mock
    private PlaylistRepository playlistRepository;
    @Mock
    private PlaylistAccessService playlistAccessService;
    @Mock
    private PlaylistExpansionService playlistExpansionService;
    @Mock
    private DifficultyTunedSongSelector difficultySelector;
    @Mock
    private GameSessionRoundEngine gameSessionRoundEngine;
    @Mock
    private GroupSessionStateService groupSessionStateService;
    @Mock
    private GameSessionAdmissionGuard admissionGuard;

    private SessionStartService service;
    private final Map<Long, Song> songsById = new HashMap<>();
    private long nextPlayerId = 1_000L;

    @BeforeEach
    void setUp() {
        service = new SessionStartService(gameSessionRepository, groupRepository, songRepository,
                playlistRepository, playlistAccessService, playlistExpansionService, difficultySelector,
                new GameSongList(new Random(SHUFFLE_SEED)), gameSessionRoundEngine, groupSessionStateService,
                admissionGuard);
        lenient().when(gameSessionRepository.save(any(GameSession.class))).thenAnswer(invocation -> {
            GameSession savedSession = invocation.getArgument(0);
            for (Player player : savedSession.getPlayers()) {
                if (player.getId() == null) {
                    player.setId(nextPlayerId++);
                }
            }
            return savedSession;
        });
        lenient().when(songRepository.findById(anyLong()))
                .thenAnswer(invocation -> Optional.ofNullable(songsById.get((Long) invocation.getArgument(0))));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void aStagedStartBuildsPlayersFromConnectedMembersAndStartsTheFirstRotatingRound() {
        Group group = group(DjMode.ROTATING, List.of(101L, 102L, 103L, 104L));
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
        assertThat(session.getPlayers().get(0).getUser().getId()).isEqualTo(ADMIN_USER_ID);
        assertThat(session.getPlayers().get(0).getAudioStatus()).isEqualTo(AudioCheckStatus.OK);
        assertThat(session.getPlayers().get(0).getAudioCaptureId()).isEqualTo("capture-admin");
        assertThat(session.getPlayers().get(1).getAudioStatus()).isNull();
        assertThat(session.getSongQueue()).hasSize(2);
        assertThat(group.getStagedSongIds()).isEmpty();
        verify(groupRepository).save(group);
        verify(gameSessionRoundEngine).createRound(eq(session), eq(session.getPlayers().get(0)),
                eq(session.getPlayers().get(1)));
    }

    @Test
    void aFixedDjGroupExcludesTheDjFromTheFirstActiveTurn() {
        Group group = group(DjMode.FIXED, List.of(101L, 102L, 103L, 104L));
        group.setFixedDjMemberId(group.getMembers().get(1).getId());
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));

        GameSession session = service.startSession(GROUP_ID);

        Player fixedDj = session.getPlayers().get(1);
        assertThat(session.getFixedDjPlayerId()).isEqualTo(fixedDj.getId());
        verify(gameSessionRoundEngine).createRound(eq(session), eq(session.getPlayers().get(0)), eq(fixedDj));
    }

    @Test
    void aStartRefusesFewerThanTwoConnectedMembersOrTooSmallAPool() {
        Group lonelyGroup = group(DjMode.ROTATING, List.of(101L, 102L, 103L, 104L));
        lonelyGroup.getMembers().get(1).setConnected(false);
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(lonelyGroup));

        assertThatThrownBy(() -> service.startSession(GROUP_ID)).isInstanceOf(ConflictException.class);

        Group shortPoolGroup = group(DjMode.ROTATING, List.of(101L, 102L, 103L));
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(shortPoolGroup));

        assertThatThrownBy(() -> service.startSession(GROUP_ID)).isInstanceOf(ConflictException.class);
        verify(admissionGuard, org.mockito.Mockito.times(2)).requireAdmissionCapacity();
    }

    @Test
    void beginAudioCheckClearsTheStageAndDelegatesTheStateChangeAfterPoolValidation() {
        Group group = group(DjMode.ROTATING, List.of());
        Playlist playlist = new Playlist();
        songs(201L, 202L, 203L, 204L).forEach(playlist::addSong);
        group.getPlaylists().add(playlist);
        group.setStatus(GroupStatus.OPEN);
        authenticateAs(group.getMembers().get(0).getUser());
        when(groupRepository.findByIdForUpdate(GROUP_ID)).thenReturn(Optional.of(group));
        GroupDetailDTO detail = mock(GroupDetailDTO.class);
        when(groupSessionStateService.beginAudioCheck(GROUP_ID)).thenReturn(detail);

        GroupDetailDTO result = service.beginAudioCheck(GROUP_ID);

        assertThat(result).isSameAs(detail);
        verify(admissionGuard).requireAdmissionCapacity();
        verify(groupSessionStateService).beginAudioCheck(GROUP_ID);
    }

    @Test
    void beginAudioCheckRefusesANonAdmin() {
        Group group = group(DjMode.ROTATING, List.of());
        authenticateAs(group.getMembers().get(1).getUser());
        when(groupRepository.findByIdForUpdate(GROUP_ID)).thenReturn(Optional.of(group));

        assertThatThrownBy(() -> service.beginAudioCheck(GROUP_ID))
                .isInstanceOf(AccessDeniedException.class);
        verify(groupSessionStateService, org.mockito.Mockito.never()).beginAudioCheck(anyLong());
    }

    @Test
    void aDifficultySetPreviewReportsOnlySongIdentityAndNeedsATierAndEnoughSongs() {
        Group group = group(DjMode.ROTATING, List.of());
        authenticateAs(group.getMembers().get(0).getUser());
        when(groupRepository.findById(GROUP_ID)).thenReturn(Optional.of(group));

        assertThatThrownBy(() -> service.generateDifficultySet(GROUP_ID,
                new GenerateDifficultySetRequest(null, 2)))
                .isInstanceOf(ResponseStatusException.class);

        Song song = songs(301L).get(0);
        SongArtist artist = new SongArtist();
        artist.setName("Main Artist");
        artist.setDisplayOrder(0);
        artist.setSong(song);
        song.getArtists().add(artist);
        when(difficultySelector.selectInternationalForGroup(any(), eq(DifficultyTier.EASY), eq(2)))
                .thenReturn(List.of(new ScoredSong(song, 0.8, DifficultyTier.EASY)));

        assertThatThrownBy(() -> service.generateDifficultySet(GROUP_ID,
                new GenerateDifficultySetRequest(DifficultyTier.EASY, 2)))
                .isInstanceOf(ConflictException.class);

        when(difficultySelector.selectInternationalForGroup(any(), eq(DifficultyTier.EASY), eq(1)))
                .thenReturn(List.of(new ScoredSong(song, 0.8, DifficultyTier.EASY)));

        List<GeneratedSongPreviewDTO> previews = service.generateDifficultySet(GROUP_ID,
                new GenerateDifficultySetRequest(DifficultyTier.EASY, 1));

        assertThat(previews).containsExactly(new GeneratedSongPreviewDTO(301L, "Song 301", List.of("Main Artist"), 1990));
    }

    @Test
    void startSessionWithSongsValidatesTheRequestStagesTheIdsAndStartsTheAudioCheck() {
        Group group = group(DjMode.ROTATING, List.of());
        group.setDifficultyTier(DifficultyTier.HARD);
        authenticateAs(group.getMembers().get(0).getUser());
        when(groupRepository.findByIdForUpdate(GROUP_ID)).thenReturn(Optional.of(group));
        songs(301L, 302L, 303L, 304L);
        GroupDetailDTO detail = mock(GroupDetailDTO.class);
        when(groupSessionStateService.beginAudioCheck(GROUP_ID)).thenReturn(detail);

        assertThatThrownBy(() -> service.startSessionWithSongs(GROUP_ID,
                new org.dariusturcu.backend.model.session.StartSessionWithSongsRequest(List.of())))
                .isInstanceOf(ResponseStatusException.class);

        GroupDetailDTO result = service.startSessionWithSongs(GROUP_ID,
                new org.dariusturcu.backend.model.session.StartSessionWithSongsRequest(List.of(301L, 302L, 303L, 304L)));

        assertThat(result).isSameAs(detail);
        assertThat(group.getDifficultyTier()).isNull();
        assertThat(group.getStagedSongIds()).containsExactly(301L, 302L, 303L, 304L);
        verify(groupSessionStateService).beginAudioCheck(GROUP_ID);
    }

    private Group group(DjMode djMode, List<Long> stagedSongIds) {
        Group group = new Group();
        group.setId(GROUP_ID);
        group.setDjMode(djMode);
        group.setWinConditionCardCount(WIN_CONDITION_CARD_COUNT);
        group.setStatus(GroupStatus.OPEN);
        Instant joinedAt = Instant.now().minusSeconds(60);
        User admin = user(ADMIN_USER_ID, "admin");
        Member adminMember = member(group, admin, true, joinedAt, AudioCheckStatus.OK, "capture-admin");
        User other = user(OTHER_USER_ID, "other");
        member(group, other, false, joinedAt.plusSeconds(1), AudioCheckStatus.NOT_SHARED, null);
        group.getStagedSongIds().addAll(stagedSongIds);
        for (Long songId : stagedSongIds) {
            if (!songsById.containsKey(songId)) {
                songs(songId);
            }
        }
        return group;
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
            songsById.put(songId, song);
            return song;
        }).toList();
    }

    private void authenticateAs(User user) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null));
    }
}

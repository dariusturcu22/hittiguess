package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.analytics.AnalyticsEventType;
import org.dariusturcu.backend.analytics.UsageEvent;
import org.dariusturcu.backend.difficulty.DifficultyTier;
import org.dariusturcu.backend.difficulty.DifficultyTunedSongSelector;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.exception.ResourceType;
import org.dariusturcu.backend.model.group.AudioCheckStatus;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupDetailDTO;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.group.PlayMode;
import org.dariusturcu.backend.model.group.SongCheckDTO;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerCard;
import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.security.util.SecurityUtils;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Transactional
public class SessionStartService {

    private static final int SONG_COUNT_HEADROOM = 3;
    private static final int MINIMUM_PLAYERS = 2;
    private static final int STARTING_TOKEN_COUNT = 2;
    private static final int FIRST_GAME_ROUND_NUMBER = 1;

    private final GameSessionRepository gameSessionRepository;
    private final GroupRepository groupRepository;
    private final DifficultyTunedSongSelector difficultySelector;
    private final GameSongList gameSongList;
    private final GameSessionRoundEngine gameSessionRoundEngine;
    private final GroupSessionStateService groupSessionStateService;
    private final GameSessionAdmissionGuard admissionGuard;
    private final RemotePlayModeAllowlist remotePlayModeAllowlist;
    private final PlaylistRepository playlistRepository;
    private final PlaylistAccessService playlistAccessService;
    private final ApplicationEventPublisher eventPublisher;

    public GameSession startSession(Long groupId) {
        admissionGuard.requireAdmissionCapacity();
        Group group = findGroup(groupId);
        remotePlayModeAllowlist.requireAllowed(group.getPlayMode(), groupAdminUser(group));

        List<Member> connectedMembers = connectedMembers(group);
        if (connectedMembers.size() < MINIMUM_PLAYERS) {
            throw new ConflictException("Not enough connected players to start a game");
        }

        List<Song> selectedPool = selectCandidatePool(group, connectedMembers.size());
        List<Song> songPool = gameSongList.build(selectedPool);
        requireEnoughSongs(checkSongs(group, group.getDifficultyTier(), songPool.size(), connectedMembers.size()));
        return createSession(group, connectedMembers, songPool);
    }

    private GameSession createSession(Group group, List<Member> connectedMembers, List<Song> songPool) {
        PlayMode playMode = group.getPlayMode() == null ? PlayMode.REMOTE : group.getPlayMode();
        boolean isRoomMode = playMode == PlayMode.ROOM;
        DjMode djMode = group.getDjMode();
        GameSession session = new GameSession();
        session.setGroupId(group.getId());
        session.setDifficultyTier(group.getDifficultyTier());
        session.setStatus(SessionStatus.IN_PROGRESS);
        session.setPlayMode(playMode);
        session.setDjMode(djMode);
        session.setWinConditionCardCount(cardTarget(group, connectedMembers.size()));
        session.setCurrentRoundNumber(0);
        session.setCurrentGameRoundNumber(FIRST_GAME_ROUND_NUMBER);
        session.setCreatedAt(GameSessionTime.now());

        int turnOrder = 0;
        for (Member member : connectedMembers) {
            Player player = new Player();
            player.setUser(member.getUser());
            player.setDisplayName(member.getDisplayName());
            player.setAvatarUrl(member.getAvatarUrl());
            player.setTurnOrder(turnOrder++);
            player.setTokenCount(STARTING_TOKEN_COUNT);
            player.setStatus(PlayerStatus.ACTIVE);
            player.setConnected(true);
            player.setCanDj(!isRoomMode && member.isCanShareAudio());
            boolean passedAudio = !isRoomMode && member.effectiveAudioCheckStatus() == AudioCheckStatus.OK;
            player.setAudioStatus(passedAudio ? AudioCheckStatus.OK : null);
            player.setAudioCaptureId(passedAudio ? member.getAudioCaptureId() : null);
            player.setTotalArtistsGuessed(0);
            player.setTotalTitlesGuessed(0);
            session.addPlayer(player);
        }

        for (Player player : session.getPlayers()) {
            Song anchorSong = songPool.remove(0);
            player.addCard(PlayerCard.of(anchorSong));
        }
        List<Long> songQueue = songPool.stream().map(Song::getId).collect(Collectors.toCollection(ArrayList::new));
        session.setSongQueue(songQueue);

        GameSession savedSession = gameSessionRepository.save(session);

        List<Player> ordered = savedSession.getPlayers().stream()
                .sorted(Comparator.comparingInt(Player::getTurnOrder))
                .toList();

        Player firstActive;
        Player firstDj;
        if (djMode == DjMode.FIXED) {
            firstDj = fixedDjPlayer(group, ordered);
            savedSession.setFixedDjPlayerId(firstDj.getId());
            firstDj.setHeldFixedDj(true);
            savedSession = gameSessionRepository.save(savedSession);
            firstActive = ordered.get((ordered.indexOf(firstDj) + 1) % ordered.size());
        } else {
            firstActive = ordered.get(0);
            firstDj = preferredFirstDj(ordered, firstActive);
        }

        gameSessionRoundEngine.createRound(savedSession, firstActive, firstDj);
        eventPublisher.publishEvent(UsageEvent.of(AnalyticsEventType.GAME_SESSION_STARTED));
        return savedSession;
    }

    public GroupDetailDTO beginAudioCheck(Long groupId) {
        admissionGuard.requireAdmissionCapacity();
        Group group = groupRepository.findByIdForUpdate(groupId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.GROUP, groupId));
        requireGroupAdmin(group);
        remotePlayModeAllowlist.requireAllowed(group.getPlayMode(), SecurityUtils.getCurrentUser());
        List<Member> connectedMembers = connectedMembers(group);
        if (connectedMembers.size() < MINIMUM_PLAYERS) {
            throw new ConflictException("Not enough connected players to start a game");
        }
        List<Song> candidatePool = selectCandidatePool(group, connectedMembers.size());
        requireEnoughSongs(checkSongs(group, group.getDifficultyTier(), gameSongList.playable(candidatePool).size(),
                connectedMembers.size()));
        if (group.getPlayMode() == PlayMode.ROOM) {
            List<Song> songPool = gameSongList.build(candidatePool);
            GroupDetailDTO startedGroup = groupSessionStateService.startRoomSession(groupId);
            createSession(group, connectedMembers, songPool);
            return startedGroup;
        }
        return groupSessionStateService.beginAudioCheck(groupId);
    }

    // Answers with the counts a start would use, for the players connected now or the fewest a game allows.
    @Transactional(readOnly = true)
    public SongCheckDTO checkSongs(Long groupId) {
        Group group = findGroup(groupId);
        requireGroupAdmin(group);
        return checkSongs(group, group.getDifficultyTier(), group.getPlaylists(), group.isConfirmedYearsOnly());
    }

    /** The same answer for a difficulty or playlists that the admin has not saved yet. */
    @Transactional(readOnly = true)
    public SongCheckDTO checkSongs(Long groupId, DifficultyTier difficultyTier, Set<Long> playlistIds,
            boolean confirmedYearsOnly) {
        Group group = findGroup(groupId);
        requireGroupAdmin(group);
        List<Playlist> playlists = difficultyTier == null ? readablePlaylists(playlistIds) : List.of();
        return checkSongs(group, difficultyTier, playlists, confirmedYearsOnly);
    }

    private List<Playlist> readablePlaylists(Set<Long> playlistIds) {
        User currentUser = SecurityUtils.getCurrentUser();
        List<Playlist> playlists = new ArrayList<>();
        for (Long playlistId : playlistIds) {
            Playlist playlist = playlistRepository.findById(playlistId)
                    .orElseThrow(() -> new ResourceNotFoundException(ResourceType.PLAYLIST, playlistId));
            playlistAccessService.requireRead(playlist, currentUser);
            playlists.add(playlist);
        }
        return playlists;
    }

    private SongCheckDTO checkSongs(Group group, DifficultyTier difficultyTier, Collection<Playlist> playlists,
            boolean confirmedYearsOnly) {
        int playerCount = Math.max(MINIMUM_PLAYERS, connectedMembers(group).size());
        if (difficultyTier != null) {
            int poolSize = songCountWithHeadroom(group, playerCount);
            int availableSongCount = difficultySelector.countPreparedInternational(difficultyTier, poolSize);
            if (availableSongCount < poolSize) {
                return new SongCheckDTO(availableSongCount, poolSize, playerCount, false);
            }
        }
        if (difficultyTier != null) {
            List<Song> catalogSongs = selectCandidatePool(group, difficultyTier, playlists, playerCount);
            return checkSongs(group, difficultyTier, gameSongList.playable(catalogSongs).size(), playerCount);
        }
        int allSongCount = gameSongList.playable(playlistSongPool(playlists, false)).size();
        int confirmedSongCount = gameSongList.playable(playlistSongPool(playlists, true)).size();
        SongCheckDTO songCheck = checkSongs(group, null, confirmedYearsOnly ? confirmedSongCount : allSongCount, playerCount);
        return new SongCheckDTO(songCheck.availableSongCount(), songCheck.requiredSongCount(), playerCount,
                songCheck.enoughSongs(), allSongCount, confirmedSongCount);
    }

    private List<Song> selectCandidatePool(Group group, int playerCount) {
        return selectCandidatePool(group, group.getDifficultyTier(), group.getPlaylists(), playerCount);
    }

    private List<Song> selectCandidatePool(Group group, DifficultyTier difficultyTier,
            Collection<Playlist> playlists, int playerCount) {
        return difficultyTier == null ? playlistSongPool(playlists, group.isConfirmedYearsOnly())
                : difficultySelector.selectPreparedInternational(difficultyTier, songCountWithHeadroom(group, playerCount));
    }

    // A wrong guess uses up a song too, so a game needs more songs than the cards on full timelines.
    private int songCountWithHeadroom(Group group, int playerCount) {
        return songCountForFullTimelines(group, playerCount) * SONG_COUNT_HEADROOM;
    }

    private int songCountForFullTimelines(Group group, int playerCount) {
        return playerCount * cardTarget(group, playerCount);
    }

    // Members can join after the target is saved, so the limit applies again to the players who start.
    private int cardTarget(Group group, int playerCount) {
        return Math.min(group.getWinConditionCardCount(), WinConditionLimits.maximumCardCount(playerCount));
    }

    // A difficulty pool is selected with headroom, and duplicates that leave it afterwards do not refuse the start.
    private SongCheckDTO checkSongs(Group group, DifficultyTier difficultyTier, int availableSongCount, int playerCount) {
        int requiredSongCount = difficultyTier == null ? songCountWithHeadroom(group, playerCount)
                : songCountForFullTimelines(group, playerCount);
        return new SongCheckDTO(availableSongCount, requiredSongCount, playerCount, availableSongCount >= requiredSongCount);
    }

    private void requireEnoughSongs(SongCheckDTO songCheck) {
        if (!songCheck.enoughSongs()) {
            throw new ConflictException("Not enough songs. This game needs " + songCheck.requiredSongCount()
                    + ", and you have " + songCheck.availableSongCount() + ".");
        }
    }

    private Group findGroup(Long groupId) {
        return groupRepository.findById(groupId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.GROUP, groupId));
    }

    private List<Member> connectedMembers(Group group) {
        return group.playingMembers().stream()
                .filter(Member::isConnected)
                .sorted(Comparator.comparing(Member::getJoinedAt))
                .toList();
    }

    private List<Song> playlistSongPool(Collection<Playlist> playlists, boolean confirmedYearsOnly) {
        return playlists.stream()
                .flatMap(playlist -> playlist.getSongs().stream())
                .filter(song -> !confirmedYearsOnly || song.hasConfirmedYear())
                .distinct()
                .collect(Collectors.toCollection(ArrayList::new));
    }

    private void requireGroupAdmin(Group group) {
        Long currentUserId = SecurityUtils.getCurrentUserId();
        boolean isAdmin = group.getMembers().stream()
                .anyMatch(member -> member.getUser().getId().equals(currentUserId) && member.isAdmin());
        if (!isAdmin) {
            throw new AccessDeniedException("Only the host can do this");
        }
    }

    private User groupAdminUser(Group group) {
        return group.getAdmin()
                .map(Member::getUser)
                .orElse(null);
    }

    private Player fixedDjPlayer(Group group, List<Player> ordered) {
        Long fixedDjMemberId = group.getFixedDjMemberId();
        if (fixedDjMemberId == null) {
            return ordered.get(0);
        }
        Long fixedDjUserId = group.getMembers().stream()
                .filter(member -> member.getId().equals(fixedDjMemberId))
                .map(member -> member.getUser().getId())
                .findFirst()
                .orElse(null);
        if (fixedDjUserId == null) {
            return ordered.get(0);
        }
        return ordered.stream()
                .filter(player -> player.getUser().getId().equals(fixedDjUserId))
                .findFirst()
                .orElse(ordered.get(0));
    }

    private Player preferredFirstDj(List<Player> ordered, Player firstActive) {
        List<Player> others = ordered.stream().filter(player -> player != firstActive).toList();
        return others.stream().filter(Player::isCanDj).findFirst().orElse(others.getFirst());
    }
}

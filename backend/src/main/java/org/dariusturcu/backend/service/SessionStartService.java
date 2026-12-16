package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.difficulty.DifficultyTunedSongSelector;
import org.dariusturcu.backend.difficulty.ScoredSong;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.exception.ResourceType;
import org.dariusturcu.backend.model.group.AudioCheckStatus;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupDetailDTO;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.GenerateDifficultySetRequest;
import org.dariusturcu.backend.model.session.GeneratedSongPreviewDTO;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerCard;
import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.model.session.StartCustomSessionRequest;
import org.dariusturcu.backend.model.session.StartSessionWithSongsRequest;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.SongArtist;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.security.util.SecurityUtils;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Transactional
public class SessionStartService {

    private static final int DIFFICULTY_POOL_HEADROOM = 3;
    private static final int MINIMUM_PLAYERS = 2;
    private static final int STARTING_TOKEN_COUNT = 2;
    private static final int FIRST_GAME_ROUND_NUMBER = 1;

    private final GameSessionRepository gameSessionRepository;
    private final GroupRepository groupRepository;
    private final SongRepository songRepository;
    private final PlaylistRepository playlistRepository;
    private final PlaylistAccessService playlistAccessService;
    private final PlaylistExpansionService playlistExpansionService;
    private final DifficultyTunedSongSelector difficultySelector;
    private final GameSongList gameSongList;
    private final GameSessionRoundEngine gameSessionRoundEngine;
    private final GroupSessionStateService groupSessionStateService;
    private final GameSessionAdmissionGuard admissionGuard;

    public GameSession startSession(Long groupId) {
        admissionGuard.requireAdmissionCapacity();
        Group group = findGroup(groupId);

        List<Member> connectedMembers = connectedMembers(group);
        if (connectedMembers.size() < MINIMUM_PLAYERS) {
            throw new ConflictException("Not enough connected members to start a session");
        }

        List<Song> selectedPool = !group.getStagedSongIds().isEmpty()
                ? resolvePoolSongs(group.getStagedSongIds())
                : group.getDifficultyTier() == null ? defaultSongPool(group)
                        : difficultySelector.selectPreparedInternational(group.getDifficultyTier(),
                        connectedMembers.size() * group.getWinConditionCardCount() * DIFFICULTY_POOL_HEADROOM);
        List<Song> songPool = gameSongList.build(selectedPool);
        requireEnoughSongs(songPool.size(), connectedMembers.size(), group.getWinConditionCardCount());

        GameSession session = new GameSession();
        session.setGroupId(groupId);
        session.setDifficultyTier(group.getDifficultyTier());
        session.setStatus(SessionStatus.IN_PROGRESS);
        session.setDjMode(group.getDjMode());
        session.setWinConditionCardCount(group.getWinConditionCardCount());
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
            player.setCanDj(member.isCanShareAudio());
            boolean passedAudio = member.effectiveAudioCheckStatus() == AudioCheckStatus.OK;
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
        if (!group.getStagedSongIds().isEmpty()) {
            group.getStagedSongIds().clear();
            groupRepository.save(group);
        }

        List<Player> ordered = savedSession.getPlayers().stream()
                .sorted(Comparator.comparingInt(Player::getTurnOrder))
                .toList();

        Player firstActive;
        Player firstDj;
        if (group.getDjMode() == DjMode.FIXED) {
            firstDj = fixedDjPlayer(group, ordered);
            savedSession.setFixedDjPlayerId(firstDj.getId());
            savedSession = gameSessionRepository.save(savedSession);
            firstActive = ordered.get((ordered.indexOf(firstDj) + 1) % ordered.size());
        } else {
            firstActive = ordered.get(0);
            firstDj = preferredFirstDj(ordered, firstActive);
        }

        gameSessionRoundEngine.createRound(savedSession, firstActive, firstDj);
        return savedSession;
    }

    public GroupDetailDTO beginAudioCheck(Long groupId) {
        admissionGuard.requireAdmissionCapacity();
        Group group = groupRepository.findByIdForUpdate(groupId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.GROUP, groupId));
        requireGroupAdmin(group);
        List<Member> connectedMembers = connectedMembers(group);
        if (connectedMembers.size() < MINIMUM_PLAYERS) {
            throw new ConflictException("Not enough connected members to start a session");
        }
        if (!group.getStagedSongIds().isEmpty()) {
            group.getStagedSongIds().clear();
            groupRepository.save(group);
        }
        List<Song> candidatePool = group.getDifficultyTier() == null ? defaultSongPool(group)
                : difficultySelector.selectPreparedInternational(group.getDifficultyTier(),
                connectedMembers.size() * group.getWinConditionCardCount() * DIFFICULTY_POOL_HEADROOM);
        requireEnoughSongs(gameSongList.distinct(candidatePool).size(), connectedMembers.size(), group.getWinConditionCardCount());
        return groupSessionStateService.beginAudioCheck(groupId);
    }

    public List<GeneratedSongPreviewDTO> generateDifficultySet(Long groupId, GenerateDifficultySetRequest request) {
        Group group = findGroup(groupId);
        requireGroupAdmin(group);
        if (request == null || request.tier() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Difficulty generation needs a tier and a target card count");
        }

        List<Long> playerIds = connectedMembers(group).stream()
                .map(member -> member.getUser().getId())
                .toList();
        List<ScoredSong> selected =
                difficultySelector.selectInternationalForGroup(playerIds, request.tier(), request.targetCardCount());
        if (selected.size() < request.targetCardCount()) {
            throw new ConflictException("Not enough internationally known verified songs for a "
                    + request.targetCardCount() + "-card " + request.tier() + " set");
        }
        return selected.stream().map(this::toPreviewDTO).toList();
    }

    public GroupDetailDTO startSessionWithSongs(Long groupId, StartSessionWithSongsRequest request) {
        Group group = groupRepository.findByIdForUpdate(groupId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.GROUP, groupId));
        requireGroupAdmin(group);
        if (request == null || request.songIds() == null || request.songIds().isEmpty()
                || request.songIds().stream().anyMatch(songId -> songId == null)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Starting with songs needs a non-empty list of song ids");
        }

        List<Long> songIds = request.songIds().stream().distinct().toList();
        group.setDifficultyTier(null);
        return startWithStagedPool(group, songIds);
    }

    public GroupDetailDTO startCustomSession(Long groupId, StartCustomSessionRequest request) {
        Group group = groupRepository.findByIdForUpdate(groupId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.GROUP, groupId));
        requireGroupAdmin(group);
        boolean hasPlaylistId = request != null && request.playlistId() != null;
        boolean hasPlaylistLink = request != null && request.playlistLink() != null && !request.playlistLink().isBlank();
        if (hasPlaylistId == hasPlaylistLink) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Custom start needs exactly one of a playlist id or a pasted playlist link");
        }

        List<Long> songIds = hasPlaylistId
                ? poolFromPlaylist(request.playlistId())
                : poolFromPlaylistLink(request.playlistLink());
        group.setDifficultyTier(null);
        return startWithStagedPool(group, songIds);
    }

    private GroupDetailDTO startWithStagedPool(Group group, List<Long> songIds) {
        List<Member> connectedMembers = connectedMembers(group);
        if (connectedMembers.size() < MINIMUM_PLAYERS) {
            throw new ConflictException("Not enough connected members to start a session");
        }
        List<Song> resolvedPool = gameSongList.distinct(resolvePoolSongs(songIds));
        requireEnoughSongs(resolvedPool.size(), connectedMembers.size(), group.getWinConditionCardCount());

        group.getStagedSongIds().clear();
        group.getStagedSongIds().addAll(resolvedPool.stream().map(Song::getId).toList());
        groupRepository.save(group);
        try {
            return groupSessionStateService.beginAudioCheck(group.getId());
        } catch (RuntimeException startFailure) {
            group.getStagedSongIds().clear();
            groupRepository.save(group);
            throw startFailure;
        }
    }

    private List<Long> poolFromPlaylist(Long playlistId) {
        Playlist playlist = playlistRepository.findById(playlistId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.PLAYLIST, playlistId));
        playlistAccessService.requireRead(playlist, SecurityUtils.getCurrentUser());
        return playlist.getSongs().stream().map(Song::getId).distinct().toList();
    }

    private List<Long> poolFromPlaylistLink(String playlistLink) {
        List<String> videoIds = playlistExpansionService.expandPlaylist(playlistLink);
        List<Long> songIds = videoIds.stream()
                .map(videoId -> songRepository.findByYoutubeId(videoId).stream().findFirst())
                .filter(Optional::isPresent)
                .map(match -> match.get().getId())
                .distinct()
                .toList();
        if (songIds.isEmpty()) {
            throw new ConflictException("None of the pasted playlist's videos match a catalog song");
        }
        return songIds;
    }

    private GeneratedSongPreviewDTO toPreviewDTO(ScoredSong scoredSong) {
        Song song = scoredSong.song();
        List<String> artistNames = song.getArtists().stream()
                .sorted(Comparator.comparingInt(SongArtist::getDisplayOrder))
                .map(SongArtist::getName)
                .toList();
        return new GeneratedSongPreviewDTO(song.getId(), song.getTitle(), artistNames, song.getReleaseYear());
    }

    private void requireEnoughSongs(int songCount, int playerCount, int winConditionCardCount) {
        int requiredSongCount = playerCount * winConditionCardCount;
        if (songCount < requiredSongCount) {
            throw new ConflictException("Not enough songs to start: " + songCount + " available, this group needs at least "
                    + requiredSongCount + ", one starting card per player plus enough rounds to reach the win condition");
        }
    }

    private Group findGroup(Long groupId) {
        return groupRepository.findById(groupId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.GROUP, groupId));
    }

    private List<Member> connectedMembers(Group group) {
        return group.getMembers().stream()
                .filter(Member::isConnected)
                .sorted(Comparator.comparing(Member::getJoinedAt))
                .toList();
    }

    private List<Song> defaultSongPool(Group group) {
        return group.getPlaylists().stream()
                .flatMap(playlist -> playlist.getSongs().stream())
                .distinct()
                .collect(Collectors.toCollection(ArrayList::new));
    }

    private List<Song> resolvePoolSongs(List<Long> songIds) {
        return songIds.stream()
                .map(songId -> songRepository.findById(songId)
                        .orElseThrow(() -> new ResourceNotFoundException(ResourceType.SONG, songId)))
                .collect(Collectors.toCollection(ArrayList::new));
    }

    private void requireGroupAdmin(Group group) {
        Long currentUserId = SecurityUtils.getCurrentUserId();
        boolean isAdmin = group.getMembers().stream()
                .anyMatch(member -> member.getUser().getId().equals(currentUserId) && member.isAdmin());
        if (!isAdmin) {
            throw new AccessDeniedException("Only the group admin can do this");
        }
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

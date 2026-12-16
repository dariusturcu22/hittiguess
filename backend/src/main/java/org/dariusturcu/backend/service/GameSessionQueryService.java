package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.model.mapper.SessionMapper;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundLinkOutDTO;
import org.dariusturcu.backend.model.session.RoundStatus;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.util.YoutubeLinkParser;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class GameSessionQueryService {

    private final GameSessionStore gameSessionStore;
    private final GameSessionRepository gameSessionRepository;
    private final SessionMapper sessionMapper;

    public GameSession getSession(Long sessionId) {
        return gameSessionStore.getSession(sessionId);
    }

    public GameSession getActiveSessionForGroup(Long groupId) {
        return gameSessionStore.getActiveSessionForGroup(groupId);
    }

    public Round getCurrentRoundOrNull(GameSession session) {
        return gameSessionStore.getCurrentRound(session);
    }

    public Optional<PlacementPreviewGate.Entry> loadPlacementPreviewEntry(Long sessionId) {
        return gameSessionRepository.findById(sessionId)
                .filter(session -> session.getStatus() == SessionStatus.IN_PROGRESS)
                .map(gameSessionStore::getCurrentRound)
                .filter(round -> round.getStatus() == RoundStatus.AWAITING_PLACEMENT)
                .map(PlacementPreviewGate.Entry::fromRound);
    }

    public RoundLinkOutDTO getCurrentRoundLinkOut(Long sessionId, Long userId) {
        GameSession session = gameSessionStore.getSession(sessionId);
        Player player = gameSessionStore.findPlayerByUserId(session, userId);
        Round round = gameSessionStore.requireCurrentRound(session);

        if (!round.getDjPlayer().getId().equals(player.getId())) {
            throw new AccessDeniedException("Only the DJ for this round can open the YouTube link");
        }
        if (round.getStatus() == RoundStatus.REVEALED || round.getStatus() == RoundStatus.SCORED) {
            throw new ConflictException("The DJ's playback window for this round has closed");
        }

        Song song = round.getSong();
        return new RoundLinkOutDTO(
                round.getId(),
                round.getRoundNumber(),
                song.getYoutubeId(),
                YoutubeLinkParser.buildWatchUrl(song.getYoutubeId()),
                sessionMapper.artistNames(song),
                song.getTitle(),
                song.getReleaseYear(),
                song.getColor());
    }
}

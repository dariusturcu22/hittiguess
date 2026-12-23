package org.dariusturcu.backend.controller;

import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.model.session.GameActionErrorDTO;
import org.dariusturcu.backend.model.session.PlaceBetRequest;
import org.dariusturcu.backend.model.session.PlaceCardRequest;
import org.dariusturcu.backend.model.session.PlacementPreviewRequest;
import org.dariusturcu.backend.model.session.SkipSongRequest;
import org.dariusturcu.backend.model.session.TitleArtistGuessRequest;
import org.dariusturcu.backend.ratelimit.RateLimiterRegistry;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.service.GameSessionService;
import org.dariusturcu.backend.websocket.SessionDestinations;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.messaging.handler.annotation.DestinationVariable;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Controller;
import tools.jackson.databind.ObjectMapper;

import java.security.Principal;
import java.time.Duration;

// The client-to-server action channel for a game session, the STOMP counterpart to
// GroupController's REST actions. Mirrors SessionDestinations' /app/sessions/{sessionId}/
// destinations exactly: preview, place, guess, bet, skip-betting, skip-song.
@Controller
@RequiredArgsConstructor
@Slf4j
public class GameActionController {

    private static final String PLACE_ACTION = "place";
    private static final String GUESS_ACTION = "guess";
    private static final String BET_ACTION = "bet";
    private static final String SKIP_BETTING_ACTION = "skip-betting";
    private static final String SKIP_SONG_ACTION = "skip-song";
    private static final String UNEXPECTED_ACTION_ERROR_MESSAGE = "That action did not go through. Try again.";
    static final String TOO_MANY_ACTIONS_MESSAGE = "Too many actions. Wait a few seconds and try again.";
    static final int MAXIMUM_ACTIONS_PER_WINDOW = 20;
    private static final Duration ACTION_RATE_LIMIT_WINDOW = Duration.ofSeconds(10);

    private final GameSessionService gameSessionService;
    private final SimpMessagingTemplate messagingTemplate;
    private final ObjectMapper objectMapper;
    // One bucket per player across place, guess, bet and both skips, checked before the session row is locked.
    private final RateLimiterRegistry actionRateLimiter =
            new RateLimiterRegistry(MAXIMUM_ACTIONS_PER_WINDOW, ACTION_RATE_LIMIT_WINDOW);

    @MessageMapping("/sessions/{sessionId}/preview")
    public void previewPlacement(@DestinationVariable Long sessionId, @Payload PlacementPreviewRequest request, Principal principal) {
        gameSessionService.previewPlacement(sessionId, resolveUserId(principal), request);
    }

    @MessageMapping("/sessions/{sessionId}/place")
    public void placeCard(@DestinationVariable Long sessionId, @Payload PlaceCardRequest request, Principal principal) {
        Long userId = resolveUserId(principal);
        runPlayerAction(sessionId, principal, PLACE_ACTION,
                () -> gameSessionService.lockInPlacement(sessionId, userId, request));
    }

    @MessageMapping("/sessions/{sessionId}/guess")
    public void submitGuess(@DestinationVariable Long sessionId, @Payload TitleArtistGuessRequest request, Principal principal) {
        Long userId = resolveUserId(principal);
        runPlayerAction(sessionId, principal, GUESS_ACTION,
                () -> gameSessionService.submitTitleArtistGuess(sessionId, userId, request));
    }

    @MessageMapping("/sessions/{sessionId}/bet")
    public void placeBet(@DestinationVariable Long sessionId, @Payload PlaceBetRequest request, Principal principal) {
        Long userId = resolveUserId(principal);
        runPlayerAction(sessionId, principal, BET_ACTION,
                () -> gameSessionService.placeBet(sessionId, userId, request.position()));
    }

    @MessageMapping("/sessions/{sessionId}/skip-betting")
    public void skipBetting(@DestinationVariable Long sessionId, Principal principal) {
        Long userId = resolveUserId(principal);
        runPlayerAction(sessionId, principal, SKIP_BETTING_ACTION,
                () -> gameSessionService.skipBetting(sessionId, userId));
    }

    @MessageMapping("/sessions/{sessionId}/skip-song")
    public void skipSong(@DestinationVariable Long sessionId, @Payload SkipSongRequest request, Principal principal) {
        Long userId = resolveUserId(principal);
        runPlayerAction(sessionId, principal, SKIP_SONG_ACTION,
                () -> gameSessionService.skipSong(sessionId, userId, request != null ? request.reason() : null));
    }

    // Refusals reach only the player who sent the action, so the client can show the reason and clear its pending state.
    private void runPlayerAction(Long sessionId, Principal principal, String action, Runnable actionBody) {
        if (!actionRateLimiter.tryConsume(String.valueOf(resolveUserId(principal)))) {
            sendActionError(sessionId, principal, action, TOO_MANY_ACTIONS_MESSAGE);
            return;
        }
        try {
            actionBody.run();
        } catch (ConflictException | IllegalArgumentException | ResourceNotFoundException | AccessDeniedException exception) {
            sendActionError(sessionId, principal, action, exception.getMessage());
        } catch (RuntimeException exception) {
            log.error("gameActionFailed action={} sessionId={}", action, sessionId, exception);
            sendActionError(sessionId, principal, action, UNEXPECTED_ACTION_ERROR_MESSAGE);
        }
    }

    private void sendActionError(Long sessionId, Principal principal, String action, String message) {
        if (!(principal instanceof Authentication authentication)) {
            return;
        }
        String payload = objectMapper.writeValueAsString(new GameActionErrorDTO(action, message));
        messagingTemplate.convertAndSendToUser(
                authentication.getName(), SessionDestinations.actionErrorQueue(sessionId), payload);
    }

    private Long resolveUserId(Principal principal) {
        if (principal instanceof Authentication authentication
                && authentication.getPrincipal() instanceof UserPrincipal userPrincipal) {
            return userPrincipal.getUser().getId();
        }
        throw new AccessDeniedException("No authenticated user on this STOMP session");
    }
}

package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.websocket.GroupMemberRemovedEvent;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.util.Optional;

// Cleans up after a member removal commits. A member removed during a game also leaves the
// session as a player. A guest removed from the lobby is deleted at once.
@Component
@RequiredArgsConstructor
public class MemberRemovalListener {

    private final GuestService guestService;
    private final SessionPresenceService sessionPresenceService;
    private final GameSessionRepository gameSessionRepository;

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void onMemberRemoved(GroupMemberRemovedEvent event) {
        Optional<GameSession> activeSession = gameSessionRepository.findByGroupId(event.groupId())
                .filter(session -> session.getStatus() == SessionStatus.IN_PROGRESS);
        guestService.removeGuestOfRemovedMember(event.groupId(), event.removedUserId(), activeSession.isPresent());
        // A member who was not connected at the start is in the group but not in the game.
        activeSession.filter(session -> session.getPlayers().stream()
                        .anyMatch(player -> player.getUser().getId().equals(event.removedUserId())))
                .ifPresent(session -> sessionPresenceService.leavePlayer(session.getId(), event.removedUserId()));
    }
}

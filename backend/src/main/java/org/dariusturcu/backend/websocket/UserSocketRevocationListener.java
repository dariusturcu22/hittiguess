package org.dariusturcu.backend.websocket;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionalEventListener;

// Closing a socket runs the disconnect handlers on the same thread, so the listeners suspend
// the committed transaction to let those handlers write in a transaction of their own.
@Component
@RequiredArgsConstructor
public class UserSocketRevocationListener {

    private final UserSocketCloser userSocketCloser;

    @TransactionalEventListener(fallbackExecution = true)
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public void onMemberRemoved(GroupMemberRemovedEvent event) {
        userSocketCloser.closeSocketsOfUser(event.removedUserId());
    }

    @TransactionalEventListener(fallbackExecution = true)
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public void onAccessRevoked(UserAccessRevokedEvent event) {
        userSocketCloser.closeSocketsOfUser(event.userId());
    }

    @TransactionalEventListener(fallbackExecution = true)
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public void onUsernameChanged(UsernameChangedEvent event) {
        userSocketCloser.closeSocketsOfUser(event.userId());
    }
}

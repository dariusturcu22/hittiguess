package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.group.PlayMode;
import org.dariusturcu.backend.model.user.User;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class RemotePlayModeAllowlistTest {

    @Test
    void allowsAListedEmailIgnoringCaseAndSpaces() {
        RemotePlayModeAllowlist allowlist = new RemotePlayModeAllowlist(" Friend@Example.com , other@example.com ");

        assertThat(allowlist.isAllowed(userWithEmail("friend@example.com"))).isTrue();
        assertThat(allowlist.isAllowed(userWithEmail("OTHER@example.com"))).isTrue();
    }

    @Test
    void deniesAnUnlistedOrMissingEmail() {
        RemotePlayModeAllowlist allowlist = new RemotePlayModeAllowlist("friend@example.com");

        assertThat(allowlist.isAllowed(userWithEmail("stranger@example.com"))).isFalse();
        assertThat(allowlist.isAllowed(userWithEmail(null))).isFalse();
        assertThat(allowlist.isAllowed(userWithEmail(""))).isFalse();
        assertThat(allowlist.isAllowed(null)).isFalse();
    }

    @Test
    void wildcardAllowsEveryAccount() {
        RemotePlayModeAllowlist allowlist = new RemotePlayModeAllowlist(RemotePlayModeAllowlist.ALL_ACCOUNTS);

        assertThat(allowlist.isAllowed(userWithEmail(null))).isTrue();
        assertThat(allowlist.isAllowed(userWithEmail("any@example.com"))).isTrue();
    }

    @Test
    void emptyListDeniesEveryAccount() {
        RemotePlayModeAllowlist allowlist = new RemotePlayModeAllowlist("");

        assertThat(allowlist.isAllowed(userWithEmail("friend@example.com"))).isFalse();
    }

    @Test
    void requiresAnAllowlistedAccountOnlyForRemoteMode() {
        RemotePlayModeAllowlist allowlist = new RemotePlayModeAllowlist("friend@example.com");
        User stranger = userWithEmail("stranger@example.com");

        allowlist.requireAllowed(PlayMode.ROOM, stranger);
        assertThatThrownBy(() -> allowlist.requireAllowed(PlayMode.REMOTE, stranger))
                .isInstanceOf(AccessDeniedException.class)
                .hasMessage(RemotePlayModeAllowlist.REMOTE_MODE_NOT_ALLOWED_MESSAGE);
        allowlist.requireAllowed(PlayMode.REMOTE, userWithEmail("friend@example.com"));
    }

    @Test
    void resolvesANullPlayModeToRoomBeforeTheAllowlistApplies() {
        RemotePlayModeAllowlist allowlist = new RemotePlayModeAllowlist("");

        allowlist.requireAllowed(null, userWithEmail("stranger@example.com"));
    }

    private User userWithEmail(String email) {
        User user = new User();
        user.setId(1L);
        user.setUsername("account");
        user.setEmail(email);
        return user;
    }
}

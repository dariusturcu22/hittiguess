package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.group.PlayMode;
import org.dariusturcu.backend.model.user.User;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

// Remote play stays available only to accounts whose email is on the server-side
// allowlist. The wildcard value lets development and test environments use remote
// mode without listing every local account, while an empty list closes it.
@Component
public class RemotePlayModeAllowlist {

    public static final String ALL_ACCOUNTS = "*";
    public static final String REMOTE_MODE_NOT_ALLOWED_MESSAGE = "Remote mode is not available for this account";

    private final boolean allowsAllAccounts;
    private final Set<String> allowedEmails;

    public RemotePlayModeAllowlist(@Value("${play-mode.remote-allowlist:}") String allowlist) {
        String configuredAllowlist = allowlist == null ? "" : allowlist.trim();
        if (ALL_ACCOUNTS.equals(configuredAllowlist)) {
            allowsAllAccounts = true;
            allowedEmails = Set.of();
        } else {
            allowsAllAccounts = false;
            allowedEmails = Arrays.stream(configuredAllowlist.split(","))
                    .map(String::trim)
                    .filter(email -> !email.isEmpty())
                    .map(email -> email.toLowerCase(Locale.ROOT))
                    .collect(Collectors.toUnmodifiableSet());
        }
    }

    public boolean isAllowed(User user) {
        if (allowsAllAccounts) {
            return true;
        }
        if (user == null || user.getEmail() == null) {
            return false;
        }
        return allowedEmails.contains(user.getEmail().trim().toLowerCase(Locale.ROOT));
    }

    public void requireAllowed(PlayMode playMode, User user) {
        PlayMode resolvedPlayMode = playMode == null ? PlayMode.ROOM : playMode;
        if (resolvedPlayMode == PlayMode.REMOTE && !isAllowed(user)) {
            throw new AccessDeniedException(REMOTE_MODE_NOT_ALLOWED_MESSAGE);
        }
    }
}

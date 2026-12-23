package org.dariusturcu.backend.model.auth;

/** Exactly one of the two is set: the pending token when a two-factor code is still needed. */
public record SuspendedSignInResponse(
        String accountDataToken,
        String twoFactorPendingToken) {
}

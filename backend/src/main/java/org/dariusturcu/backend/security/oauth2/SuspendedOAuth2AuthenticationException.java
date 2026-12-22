package org.dariusturcu.backend.security.oauth2;

import org.dariusturcu.backend.exception.AccountSuspendedException;
import org.dariusturcu.backend.model.user.User;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2Error;

/** A sign-in the provider confirmed for a suspended account. It names the proven account. */
public class SuspendedOAuth2AuthenticationException extends OAuth2AuthenticationException {

    private final transient User user;

    public SuspendedOAuth2AuthenticationException(User user) {
        super(new OAuth2Error(CustomOAuth2UserService.ACCOUNT_SUSPENDED_ERROR_CODE),
                AccountSuspendedException.MESSAGE);
        this.user = user;
    }

    public User getUser() {
        return user;
    }
}

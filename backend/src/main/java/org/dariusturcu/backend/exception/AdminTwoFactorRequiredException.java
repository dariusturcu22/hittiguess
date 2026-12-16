package org.dariusturcu.backend.exception;

/**
 * Raised when an admin account without two-factor enabled tries to use an admin route. The account
 * keeps access to the two-factor setup routes and is refused every admin route until it enrols.
 */
public class AdminTwoFactorRequiredException extends RuntimeException {

    private static final String DEFAULT_MESSAGE =
            "Admin accounts must enable two-factor authentication before using admin tools";

    public AdminTwoFactorRequiredException() {
        super(DEFAULT_MESSAGE);
    }
}

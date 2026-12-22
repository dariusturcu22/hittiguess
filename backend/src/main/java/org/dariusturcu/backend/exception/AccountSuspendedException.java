package org.dariusturcu.backend.exception;

public class AccountSuspendedException extends RuntimeException {

    public static final String MESSAGE = "This account is suspended";

    public AccountSuspendedException() {
        super(MESSAGE);
    }
}

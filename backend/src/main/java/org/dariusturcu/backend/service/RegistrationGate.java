package org.dariusturcu.backend.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Turns new-account registration into a waitlist message when a signup spike would outrun the mail
 * sender, the database connection pool, or the single-replica core. The switch lives in memory so
 * an admin can turn it on or off without a deploy, and it resets to the configured default on
 * restart. Existing accounts keep logging in while it is on; only new registration is refused.
 */
@Slf4j
@Component
public class RegistrationGate {

    public static final String WAITLIST_MESSAGE =
            "New sign-ups are paused while we keep up with demand. Please check back soon.";

    private final AtomicBoolean waitlistEnabled;

    public RegistrationGate(@Value("${registration.waitlist-enabled:false}") boolean waitlistEnabled) {
        this.waitlistEnabled = new AtomicBoolean(waitlistEnabled);
    }

    public void requireRegistrationOpen() {
        if (waitlistEnabled.get()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, WAITLIST_MESSAGE);
        }
    }

    public boolean isWaitlistEnabled() {
        return waitlistEnabled.get();
    }

    public void setWaitlistEnabled(boolean newWaitlistEnabled) {
        boolean previousWaitlistEnabled = waitlistEnabled.getAndSet(newWaitlistEnabled);
        if (previousWaitlistEnabled != newWaitlistEnabled) {
            log.info("Registration waitlist switched to {}", newWaitlistEnabled);
        }
    }
}

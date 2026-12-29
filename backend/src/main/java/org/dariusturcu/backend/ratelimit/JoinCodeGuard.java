package org.dariusturcu.backend.ratelimit;

import org.dariusturcu.backend.exception.RateLimitExceededException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.function.Supplier;

/**
 * Limits wrong join code guesses. A join code is short, so misses are counted per client
 * address and across all callers, which bounds a guesser who changes addresses or accounts.
 * A join that finds its group costs nothing, so players behind one address can all join.
 */
@Component
public class JoinCodeGuard {

    // Players at one party share an address, so the allowance is for the typing errors of a full room.
    static final int MAX_MISSES_PER_ADDRESS = 30;
    static final int MAX_MISSES_OVERALL = 300;
    static final Duration MISS_WINDOW = Duration.ofMinutes(10);

    private static final String OVERALL_KEY = "overall";
    private static final String TOO_MANY_ATTEMPTS_MESSAGE =
            "Too many join code attempts. Wait a few minutes and try again.";

    private final RateLimiterRegistry addressMisses = new RateLimiterRegistry(MAX_MISSES_PER_ADDRESS, MISS_WINDOW);
    private final RateLimiterRegistry overallMisses = new RateLimiterRegistry(MAX_MISSES_OVERALL, MISS_WINDOW);

    public <Result> Result guard(String clientAddress, Supplier<Result> joinByCode) {
        // The attempt is charged before the lookup so parallel guesses cannot pass the limit together.
        if (!addressMisses.tryConsume(clientAddress)) {
            throw new RateLimitExceededException(TOO_MANY_ATTEMPTS_MESSAGE);
        }
        if (!overallMisses.tryConsume(OVERALL_KEY)) {
            addressMisses.refund(clientAddress);
            throw new RateLimitExceededException(TOO_MANY_ATTEMPTS_MESSAGE);
        }
        boolean missed = false;
        try {
            return joinByCode.get();
        } catch (ResourceNotFoundException unknownCode) {
            missed = true;
            throw unknownCode;
        } finally {
            if (!missed) {
                addressMisses.refund(clientAddress);
                overallMisses.refund(OVERALL_KEY);
            }
        }
    }
}

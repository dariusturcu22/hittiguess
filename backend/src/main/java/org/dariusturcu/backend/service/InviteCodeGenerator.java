package org.dariusturcu.backend.service;

import org.springframework.stereotype.Component;

import java.security.SecureRandom;
import java.util.function.Predicate;

/** Draws random playlist invite codes and group join codes that are not taken yet. */
@Component
public class InviteCodeGenerator {

    private static final String PLAYLIST_INVITE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    private static final int PLAYLIST_INVITE_CODE_LENGTH = 8;
    private static final int MAX_PLAYLIST_INVITE_CODE_ATTEMPTS = 16;
    private static final String GROUP_JOIN_CODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    private static final int GROUP_JOIN_CODE_LENGTH = 4;
    private static final int MAX_GROUP_JOIN_CODE_ATTEMPTS = 10;

    private final SecureRandom secureRandom = new SecureRandom();

    public String playlistInviteCode(Predicate<String> isTaken) {
        return unusedCode(PLAYLIST_INVITE_CODE_ALPHABET, PLAYLIST_INVITE_CODE_LENGTH,
                MAX_PLAYLIST_INVITE_CODE_ATTEMPTS, isTaken, "Could not generate a unique playlist invite code");
    }

    public String groupJoinCode(Predicate<String> isTaken) {
        return unusedCode(GROUP_JOIN_CODE_ALPHABET, GROUP_JOIN_CODE_LENGTH,
                MAX_GROUP_JOIN_CODE_ATTEMPTS, isTaken, "Could not generate a unique join code");
    }

    private String unusedCode(String alphabet, int length, int maximumAttempts, Predicate<String> isTaken,
                              String exhaustedMessage) {
        for (int attempt = 0; attempt < maximumAttempts; attempt++) {
            String candidate = randomCode(alphabet, length);
            if (!isTaken.test(candidate)) {
                return candidate;
            }
        }
        throw new IllegalStateException(exhaustedMessage);
    }

    private String randomCode(String alphabet, int length) {
        StringBuilder code = new StringBuilder(length);
        for (int position = 0; position < length; position++) {
            code.append(alphabet.charAt(secureRandom.nextInt(alphabet.length())));
        }
        return code.toString();
    }
}

package org.dariusturcu.backend.history;

import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Counts the people who finished a game, from a random ID that each browser keeps. */
@Service
@Transactional
public class PlayerCountService {

    private static final String HASH_ALGORITHM = "SHA-256";
    private static final String ACCOUNT_KEY_PREFIX = "account:";
    private static final String DEVICE_KEY_PREFIX = "device:";

    private final JdbcTemplate core;

    public PlayerCountService(@Qualifier("coreJdbcTemplate") JdbcTemplate core) {
        this.core = core;
    }

    // The insert reads the player list, so a caller outside the game stores nothing.
    public void recordDevice(long sessionId, long userId, UUID deviceId) {
        core.update("""
                INSERT INTO game_player_devices(session_id, user_id, device_hash)
                SELECT player.session_id, player.user_id, ? FROM players player
                WHERE player.session_id = ? AND player.user_id = ?
                ON CONFLICT(session_id, user_id) DO UPDATE SET device_hash = EXCLUDED.device_hash
                """, hash(deviceId), sessionId, userId);
    }

    // A guest on a device of a test account is that same tester.
    @Transactional(readOnly = true)
    public PlayerCount count() {
        List<Participation> participations = core.query("""
                SELECT DISTINCT participant.user_id, participant.device_hash
                FROM game_participant_summaries participant
                JOIN game_summaries summary ON summary.id = participant.game_summary_id
                LEFT JOIN users account ON account.id = participant.user_id
                WHERE summary.ending_reason <> ? AND NOT coalesce(account.test_account, FALSE)
                  AND (participant.user_id IS NOT NULL OR participant.device_hash IS NOT NULL)
                  AND NOT (participant.user_id IS NULL AND EXISTS (
                      SELECT 1 FROM game_participant_summaries test_participant
                      JOIN users test_user ON test_user.id = test_participant.user_id AND test_user.test_account
                      WHERE test_participant.device_hash = participant.device_hash))
                """, (result, rowNumber) -> new Participation(
                        result.getObject("user_id", Long.class), result.getString("device_hash")),
                GameHistoryService.INTERRUPTED);

        Set<Long> accounts = new HashSet<>();
        Set<String> guestDevices = new HashSet<>();
        PersonGroups people = new PersonGroups();
        for (Participation participation : participations) {
            String deviceKey = participation.deviceHash() == null ? null : DEVICE_KEY_PREFIX + participation.deviceHash();
            if (participation.userId() == null) {
                guestDevices.add(participation.deviceHash());
                people.add(deviceKey);
                continue;
            }
            accounts.add(participation.userId());
            String accountKey = ACCOUNT_KEY_PREFIX + participation.userId();
            people.add(accountKey);
            if (deviceKey != null) {
                people.join(accountKey, deviceKey);
            }
        }
        return new PlayerCount(people.count(), accounts.size(), guestDevices.size(), testAccounts());
    }

    public void markTestAccount(String username) {
        int changedAccounts = core.update(
                "UPDATE users SET test_account = TRUE WHERE lower(username) = lower(?) AND auth_provider IS DISTINCT FROM ?",
                username.trim(), AuthProvider.GUEST.name());
        if (changedAccounts == 0) {
            throw new ResourceNotFoundException("No account has this username");
        }
    }

    public void unmarkTestAccount(long userId) {
        core.update("UPDATE users SET test_account = FALSE WHERE id = ?", userId);
    }

    private List<PlayerCount.TestAccount> testAccounts() {
        return core.query("SELECT id, username FROM users WHERE test_account ORDER BY lower(username), id",
                (result, rowNumber) -> new PlayerCount.TestAccount(result.getLong("id"), result.getString("username")));
    }

    static String hash(UUID deviceId) {
        try {
            byte[] digest = MessageDigest.getInstance(HASH_ALGORITHM)
                    .digest(deviceId.toString().getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException(HASH_ALGORITHM + " is missing", exception);
        }
    }

    private record Participation(Long userId, String deviceHash) {
    }

    /** Groups of accounts and devices in which each member is linked to another, one group per person. */
    private static final class PersonGroups {
        private final Map<String, String> parentByKey = new HashMap<>();

        void add(String key) {
            parentByKey.putIfAbsent(key, key);
        }

        void join(String firstKey, String secondKey) {
            add(firstKey);
            add(secondKey);
            parentByKey.put(root(firstKey), root(secondKey));
        }

        int count() {
            return (int) parentByKey.keySet().stream().filter(key -> parentByKey.get(key).equals(key)).count();
        }

        private String root(String key) {
            String current = key;
            while (!parentByKey.get(current).equals(current)) {
                current = parentByKey.get(current);
            }
            return current;
        }
    }
}

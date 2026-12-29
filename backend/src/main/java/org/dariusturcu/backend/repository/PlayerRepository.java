package org.dariusturcu.backend.repository;

import org.dariusturcu.backend.model.group.AudioCheckStatus;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface PlayerRepository extends JpaRepository<Player, Long> {
    List<Player> findBySessionOrderByTurnOrderAsc(GameSession session);

    // A player who left or was removed no longer reaches the game's sockets.
    @Query("select count(player) > 0 from Player player where player.session.id = :sessionId "
            + "and player.user.id = :userId and player.status <> org.dariusturcu.backend.model.session.PlayerStatus.LEFT")
    boolean existsBySessionIdAndUserId(@Param("sessionId") Long sessionId, @Param("userId") Long userId);

    @Query("select player.session.id from Player player where player.id = :playerId")
    Optional<Long> findSessionIdById(@Param("playerId") Long playerId);

    boolean existsByUserId(Long userId);

    // Ordered, so two requests lock the same sessions in the same order.
    @Query("select distinct player.session.id from Player player where player.user.id = :userId "
            + "order by player.session.id")
    List<Long> findSessionIdsByUserId(@Param("userId") Long userId);

    // Players of running sessions who are disconnected and still count as sharing audio. The caller keeps
    // those whose share the session requires.
    @Query("""
            select player from Player player join fetch player.session session
            where session.status = :sessionStatus
              and player.disconnectedAt is not null
              and player.status <> :leftStatus
              and (player.audioStatus is null or player.audioStatus <> :unsharedStatus)
            """)
    List<Player> findDisconnectedPlayersWithAudioShare(@Param("sessionStatus") SessionStatus sessionStatus,
            @Param("leftStatus") PlayerStatus leftStatus, @Param("unsharedStatus") AudioCheckStatus unsharedStatus);

    // Deducts exactly one token, guarded so a token count can never go negative even
    // under a race; used the moment a bet is accepted (see BetRepository.insertBet),
    // never refunded regardless of how the round resolves.
    @Modifying(clearAutomatically = true)
    @Query("UPDATE Player player SET player.tokenCount = player.tokenCount - 1 "
            + "WHERE player.id = :playerId AND player.tokenCount > 0")
    int deductToken(@Param("playerId") Long playerId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update Player entry set entry.avatarUrl = :avatarUrl where entry.user.id = :userId")
    void replaceAvatarUrlsOfUser(@Param("userId") Long userId, @Param("avatarUrl") String avatarUrl);

    // A name that the user typed for this place differs from the username and stays.
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update Player entry set entry.displayName = :newUsername "
            + "where entry.user.id = :userId and entry.displayName = :oldUsername")
    int replaceUsernameAsDisplayName(@Param("userId") Long userId, @Param("oldUsername") String oldUsername,
                                     @Param("newUsername") String newUsername);
}

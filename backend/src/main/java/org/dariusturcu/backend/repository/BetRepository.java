package org.dariusturcu.backend.repository;

import org.dariusturcu.backend.model.session.Bet;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Set;

public interface BetRepository extends JpaRepository<Bet, Long> {

    List<Bet> findByRoundId(Long roundId);

    // Queries player ids directly so Round.bets stays unloaded until insertBet runs.
    @Query("select bet.player.id from Bet bet where bet.round.id = :roundId")
    Set<Long> findPlayerIdsByRoundId(@Param("roundId") Long roundId);

    boolean existsByRoundIdAndPosition(Long roundId, int position);

    // Relies on unique constraints (round_id, position) and (round_id, player_id) to reject concurrent conflicts.
    @Modifying
    @Query(value = "INSERT INTO bets (round_id, player_id, position, placed_at) "
            + "VALUES (:roundId, :playerId, :position, :placedAt)", nativeQuery = true)
    void insertBet(@Param("roundId") Long roundId, @Param("playerId") Long playerId,
                   @Param("position") int position, @Param("placedAt") Instant placedAt);
}

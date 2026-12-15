package org.dariusturcu.backend.repository;

import org.dariusturcu.backend.difficulty.SongPlacementStats;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Round;
import org.dariusturcu.backend.model.session.RoundStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface RoundRepository extends JpaRepository<Round, Long> {

    Optional<Round> findTopBySessionOrderByRoundNumberDesc(GameSession session);

    List<Round> findBySessionOrderByRoundNumberAsc(GameSession session);

    @Query("select round.session.id from Round round where round.id = :roundId")
    Optional<Long> findSessionIdById(@Param("roundId") Long roundId);

    // Aggregates resolved-round placement counts per song (ignores in-flight rounds).
    @Query("""
            select new org.dariusturcu.backend.difficulty.SongPlacementStats(
                round.song.id,
                count(round),
                sum(case when round.placementCorrect = true then 1L else 0L end)
            )
            from Round round
            where round.status = :scoredStatus
              and round.placementCorrect is not null
              and round.song.id in :songIds
            group by round.song.id
            """)
    List<SongPlacementStats> aggregatePlacementStatsBySong(
            @Param("scoredStatus") RoundStatus scoredStatus,
            @Param("songIds") Collection<Long> songIds);
}

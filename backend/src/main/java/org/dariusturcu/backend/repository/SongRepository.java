package org.dariusturcu.backend.repository;

import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.VerificationStatus;
import org.springframework.data.domain.Limit;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

public interface SongRepository extends JpaRepository<Song, Long> {

    @org.springframework.transaction.annotation.Transactional
    @org.springframework.data.jpa.repository.Modifying
    @Query("update Song song set song.durationSeconds = null where song.durationFetchedAt <= :cutoff")
    int clearExpiredDurations(@Param("cutoff") java.time.Instant cutoff);

    @Query("""
            select song.youtubeId
            from Song song
            where song.youtubeId is not null
              and (song.durationFetchedAt is null or song.durationFetchedAt <= :cutoff)
            group by song.youtubeId
            order by min(case when song.durationFetchedAt is null then 0 else 1 end), song.youtubeId
            """)
    List<String> findDurationRefreshCandidates(@Param("cutoff") java.time.Instant cutoff, Pageable pageable);

    @Query("""
            select count(distinct song.youtubeId)
            from Song song
            where song.youtubeId is not null
              and (song.durationFetchedAt is null or song.durationFetchedAt <= :cutoff)
            """)
    long countDurationRefreshCandidates(@Param("cutoff") java.time.Instant cutoff);

    @org.springframework.transaction.annotation.Transactional
    @org.springframework.data.jpa.repository.Modifying
    @Query("update Song song set song.durationSeconds = :durationSeconds, song.durationFetchedAt = :checkedAt where song.youtubeId = :youtubeId and (song.durationFetchedAt is null or song.durationFetchedAt <= :cutoff)")
    int updateRefreshedDuration(@Param("youtubeId") String youtubeId, @Param("durationSeconds") Integer durationSeconds,
                               @Param("checkedAt") java.time.Instant checkedAt, @Param("cutoff") java.time.Instant cutoff);

    List<Song> findByYoutubeId(String youtubeId);

    // Acquires a transaction-scoped Postgres advisory lock on lockKey across replicas.
    @Query(value = "select 1 from (select pg_advisory_xact_lock(hashtext(:lockKey))) as acquired", nativeQuery = true)
    int acquireTransactionLock(@Param("lockKey") String lockKey);

    List<Song> findByYoutubeIdIn(Collection<String> youtubeIds);

    List<Song> findByVerificationStatus(VerificationStatus verificationStatus);

    Page<Song> findByVerificationStatus(VerificationStatus verificationStatus, Pageable pageable);

    @Query("select song.youtubeId from Song song where song.youtubeId in :youtubeIds")
    List<String> findKnownYoutubeIds(@Param("youtubeIds") Collection<String> youtubeIds);

    List<Song> findByAddedById(Long userId);

    // Songs that the account brought into the catalog or put into a playlist.
    @Query(value = """
            SELECT song.* FROM songs song
            WHERE song.added_by = :userId
               OR EXISTS (SELECT 1 FROM song_playlists link WHERE link.song_id = song.id AND link.added_by = :userId)
            ORDER BY song.id
            """, nativeQuery = true)
    List<Song> findAddedByAccount(@Param("userId") Long userId);

    @Query("""
            select song from Song song
            where song.normalizedKey = :normalizedKey
              and (song.youtubeId is null or song.youtubeId <> :youtubeId)
            order by song.id
            """)
    List<Song> findOthersWithNormalizedKey(@Param("normalizedKey") String normalizedKey, @Param("youtubeId") String youtubeId);

    @Query("select distinct song from Song song left join fetch song.artists where song.normalizedKey is null")
    List<Song> findWithoutNormalizedKey();

    // Expects LIKE wildcards escaped with '!' via SongService.escapeLikeWildcards.
    @Query("""
            select distinct song
            from Song song
            left join song.artists artist
            where song.releaseYear > 0
              and (lower(song.title) like lower(concat('%', :keyword, '%')) escape '!'
                   or lower(artist.name) like lower(concat('%', :keyword, '%')) escape '!')
            order by song.id
            """)
    List<Song> searchByTitleOrArtistKeyword(@Param("keyword") String keyword, Limit limit);

    boolean existsByIdAndPlaylistsId(Long songId, Long playlistId);
}

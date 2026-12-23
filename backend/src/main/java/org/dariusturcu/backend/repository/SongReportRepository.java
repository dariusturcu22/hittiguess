package org.dariusturcu.backend.repository;

import org.dariusturcu.backend.model.song.SongReport;
import org.dariusturcu.backend.model.song.SongReportStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface SongReportRepository extends JpaRepository<SongReport, Long> {

    List<SongReport> findByReporterId(Long reporterId);

    boolean existsByReporterIdAndSongIdAndReasonIsNull(Long reporterId, Long songId);

    long countBySongIdAndStatus(Long songId, SongReportStatus status);

    List<SongReport> findBySongIdAndStatus(Long songId, SongReportStatus status);

    List<SongReport> findByStatus(SongReportStatus status);

    @Modifying
    @Query("delete from SongReport report where report.createdAt < :cutoff")
    int deleteCreatedBefore(@Param("cutoff") Instant cutoff);
}

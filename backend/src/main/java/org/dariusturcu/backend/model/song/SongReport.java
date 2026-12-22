package org.dariusturcu.backend.model.song;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.dariusturcu.backend.model.session.SongSkipReason;
import org.dariusturcu.backend.model.user.User;

import java.time.Instant;

/**
 * A community report that a song's metadata is wrong, tied to the reporting user and the
 * song. A given user can hold at most one metadata report per song, enforced by a partial
 * unique index. A report with a skip reason comes from a DJ skipping the song in a game.
 * The suggested correct year is optional: a report can flag a problem without proposing a
 * replacement. Resolution stays manual, an admin moves the status to UPHELD or DISMISSED.
 */
@Entity
@Getter
@Setter
@Table(name = "song_reports")
public class SongReport {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    // Null once the reporting account is deleted.
    @ManyToOne
    @JoinColumn(name = "reporter_id")
    private User reporter;

    @ManyToOne(optional = false)
    @JoinColumn(name = "song_id", nullable = false)
    private Song song;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String message;

    @Enumerated(EnumType.STRING)
    @Column(length = 32)
    private SongSkipReason reason;

    private Integer suggestedCorrectYear;

    @Column(columnDefinition = "TEXT")
    private String sources;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private SongReportStatus status = SongReportStatus.OPEN;

    @Column(nullable = false, updatable = false)
    private Instant createdAt;
}

package org.dariusturcu.backend.model.song;

import org.dariusturcu.backend.scheduling.SongChangeWakeListener;
import org.dariusturcu.backend.model.playlist.Playlist;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.dariusturcu.backend.model.user.User;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.time.Instant;
import java.time.temporal.ChronoUnit;

@Entity
@EntityListeners(SongChangeWakeListener.class)
@Getter
@Setter
@Table(name = "songs")
public class Song {
    public static final int NO_RELEASE_YEAR = 0;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    // Uses @OrderBy with explicit displayOrder because Hibernate warns against @OrderColumn on mappedBy associations.
    @OneToMany(mappedBy = "song", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("displayOrder ASC")
    private List<SongArtist> artists = new ArrayList<>();

    private String title;

    // NO_RELEASE_YEAR marks a song whose year is unknown.
    private int releaseYear;

    private Integer proposedReleaseYear;

    // Normalized key of first main artist and title for catalog deduplication.
    private String normalizedKey;

    private Instant proposedAt;

    private String youtubeId;

    private Integer durationSeconds;

    private Instant durationFetchedAt;

    public boolean hasReleaseYear() {
        return releaseYear > NO_RELEASE_YEAR;
    }

    public boolean hasConfirmedYear() {
        return hasReleaseYear() && verificationStatus == VerificationStatus.VERIFIED;
    }

    public Integer getKnownReleaseYear() {
        return hasReleaseYear() ? releaseYear : null;
    }

    public void recordOfficialDuration(Integer durationSeconds) {
        this.durationSeconds = durationSeconds != null && durationSeconds > 0 ? durationSeconds : null;
        // Missing duration clears fetch time so the song stays due for refresh.
        this.durationFetchedAt = this.durationSeconds == null ? null : Instant.now();
    }

    public void clearOfficialDuration() {
        this.durationSeconds = null;
        this.durationFetchedAt = null;
    }

    private String color;

    // Retained column; genre enrichment is inactive.
    private String genre;

    @Enumerated(EnumType.STRING)
    private Country country;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private VerificationStatus verificationStatus = VerificationStatus.UNVERIFIED;

    // Null when Wikidata lookup fails; scoring treats null as neutral.
    private Integer wikidataSitelinksCount;

    private String confidence;

    // Uses TEXT instead of @Lob because Hibernate maps @Lob String to Postgres oid.
    @Column(columnDefinition = "TEXT")
    private String metadataRaw;

    @ManyToMany(mappedBy = "songs")
    private Set<Playlist> playlists = new HashSet<>();

    // Cleared when the submitting user deletes their account; songs remain in the catalog.
    @ManyToOne
    @JoinColumn(name = "added_by")
    private User addedBy;

    @Column(updatable = false)
    private Instant createdAt;

    @PrePersist
    void recordCreationTime() {
        if (createdAt == null) {
            createdAt = Instant.now().truncatedTo(ChronoUnit.MICROS);
        }
    }
}

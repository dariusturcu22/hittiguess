package org.dariusturcu.backend.model.moderation;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;

/** A video of a song removed by a takedown. It cannot enter the catalog again. */
@Entity
@Table(name = "blocked_videos")
@Getter
@NoArgsConstructor
@AllArgsConstructor
public class BlockedVideo {

    @Id
    @Column(name = "youtube_id")
    private String youtubeId;

    @Column(name = "blocked_at", nullable = false)
    private Instant blockedAt;
}

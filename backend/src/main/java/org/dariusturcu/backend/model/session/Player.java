package org.dariusturcu.backend.model.session;

import org.dariusturcu.backend.model.group.AudioCheckStatus;
import org.dariusturcu.backend.model.group.AudioCheckStatusRequest;
import org.dariusturcu.backend.model.user.User;

import org.dariusturcu.backend.scheduling.GameActivityWakeListener;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.BatchSize;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

// Session-scoped participant snapshot; display identity is frozen for the session.
@Entity
@EntityListeners(GameActivityWakeListener.class)
@Getter
@Setter
@Table(name = "players")
public class Player {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne
    @JoinColumn(name = "session_id", nullable = false)
    private GameSession session;

    @ManyToOne
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false)
    private String displayName;

    private String avatarUrl;

    // Zero-based turn-rotation index; active and DJ rotation skip LEFT players.
    @Column(name = "turn_order", nullable = false)
    private int turnOrder;

    @Column(name = "token_count", nullable = false)
    private int tokenCount;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private PlayerStatus status;

    @Column(name = "is_connected", nullable = false)
    private boolean isConnected;

    // Set on disconnect and cleared on reconnect; turn timeout checks this timestamp.
    private Instant disconnectedAt;

    @Column(name = "can_dj", nullable = false)
    private boolean canDj = true;

    @Column(name = "held_fixed_dj", nullable = false)
    private boolean heldFixedDj;

    // Null if never shared; non-OK on a required sharer pauses the game.
    @Enumerated(EnumType.STRING)
    @Column(name = "audio_status")
    private AudioCheckStatus audioStatus;

    @Column(name = "audio_capture_id", length = AudioCheckStatusRequest.MAX_CAPTURE_ID_LENGTH)
    private String audioCaptureId;

    @Column(name = "total_artists_guessed", nullable = false)
    private int totalArtistsGuessed;

    @Column(name = "total_titles_guessed", nullable = false)
    private int totalTitlesGuessed;

    @OneToMany(mappedBy = "player", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("position ASC")
    @BatchSize(size = 20)
    private List<PlayerCard> timeline = new ArrayList<>();

    public void addCard(PlayerCard card) {
        card.setPlayer(this);
        card.setPosition(timeline.size());
        timeline.add(card);
    }

    public void insertCardAt(PlayerCard card, int position) {
        card.setPlayer(this);
        timeline.add(position, card);
        for (int index = 0; index < timeline.size(); index++) {
            timeline.get(index).setPosition(index);
        }
    }

    public boolean hasWon(int winConditionCardCount) {
        return timeline.size() >= winConditionCardCount;
    }
}

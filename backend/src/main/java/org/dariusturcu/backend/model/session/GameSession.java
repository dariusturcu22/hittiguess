package org.dariusturcu.backend.model.session;

import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.PlayMode;

import org.dariusturcu.backend.scheduling.GameActivityWakeListener;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.BatchSize;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Entity
@EntityListeners(GameActivityWakeListener.class)
@Getter
@Setter
@Table(name = "game_sessions")
public class GameSession {

    public static final int MAX_SKIPS_PER_GAME = 3;

    @Enumerated(EnumType.STRING)
    private org.dariusturcu.backend.difficulty.DifficultyTier difficultyTier;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "group_id", nullable = false, unique = true, updatable = false)
    private Long groupId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private SessionStatus status;

    @Enumerated(EnumType.STRING)
    @Column(name = "play_mode", nullable = false)
    private PlayMode playMode = PlayMode.REMOTE;

    @Enumerated(EnumType.STRING)
    @Column(name = "dj_mode", nullable = false)
    private DjMode djMode;

    @Column(name = "win_condition_card_count", nullable = false)
    private int winConditionCardCount;

    @Column(name = "current_round_number", nullable = false)
    private int currentRoundNumber;

    @Column(name = "current_game_round_number", nullable = false)
    private int currentGameRoundNumber;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    private Instant zeroConnectedSince;

    @Column(name = "skips_used", nullable = false)
    private int skipsUsed;

    public int getSkipsRemaining() {
        return Math.max(0, MAX_SKIPS_PER_GAME - skipsUsed);
    }

    // Fixed DJ player ID; excluded from active-player rotation.
    private Long fixedDjPlayerId;

    // Round timers ignore callbacks while set and restart with fresh deadlines when cleared.
    private Instant pausedAt;

    // Written once at session start. Rounds advance nextQueuePosition and leave the rows as they are.
    @ElementCollection
    @CollectionTable(name = "game_session_song_queue", joinColumns = @JoinColumn(name = "session_id"))
    @OrderColumn(name = "queue_position")
    @Column(name = "song_id")
    private List<Long> songQueue = new ArrayList<>();

    // Null marks a session whose queue holds only unplayed songs and is consumed from the front,
    // as stored by releases without this column.
    @Column(name = "next_queue_position")
    private Integer nextQueuePosition = 0;

    @OneToMany(mappedBy = "session", cascade = CascadeType.ALL, orphanRemoval = true)
    @BatchSize(size = 20)
    private List<Player> players = new ArrayList<>();

    public void addPlayer(Player player) {
        players.add(player);
        player.setSession(this);
    }
}

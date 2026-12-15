package org.dariusturcu.backend.model.session;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

// Accepted bet on the active player's timeline. Unique constraints enforce one bet per gap and per player.
@Entity
@Getter
@Setter
@Table(name = "bets")
public class Bet {

    @Column(nullable = false)
    private boolean won;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne
    @JoinColumn(name = "round_id", nullable = false)
    private Round round;

    @ManyToOne
    @JoinColumn(name = "player_id", nullable = false)
    private Player player;

    private int position;

    @Column(name = "placed_at", nullable = false)
    private Instant placedAt;
}

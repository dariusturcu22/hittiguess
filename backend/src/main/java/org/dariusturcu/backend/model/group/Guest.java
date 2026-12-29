package org.dariusturcu.backend.model.group;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.dariusturcu.backend.model.user.User;

import java.time.Instant;

// A guest plays the in-room games of one lobby without a real account. A lightweight guest User row (auth
// provider GUEST) carries the guest through the normal member and player slots, so the 8
// player limit and host removal work unchanged. This record holds the guest's ready-made
// picture, the lobby it is bound to, and the hashed token; it is removed when
// the guest leaves or the lobby closes, together with its guest User.
@Entity
@Getter
@Setter
@Table(name = "guests")
public class Guest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne(optional = false)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    @ManyToOne(optional = false)
    @JoinColumn(name = "group_id", nullable = false)
    private Group group;

    @Column(name = "picture_id", nullable = false)
    private String pictureId;

    @Column(name = "token_hash", nullable = false, unique = true)
    private String tokenHash;

    @Column(nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    // Set when the host removes a guest during an active game. Restore refuses the token,
    // and the game ending still deletes the guest record and its guest user.
    private Instant removedAt;
}

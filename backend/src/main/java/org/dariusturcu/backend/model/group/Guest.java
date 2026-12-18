package org.dariusturcu.backend.model.group;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

// A guest plays one in-room game without an account. The guest holds a group member slot
// through its Member row. The token is stored hashed and is bound to this one group; the
// guest record is removed shortly after the game ends.
@Entity
@Getter
@Setter
@Table(name = "guests")
public class Guest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false)
    @JoinColumn(name = "group_id", nullable = false)
    private Group group;

    @Column(nullable = false)
    private String displayName;

    @Column(name = "picture_id", nullable = false)
    private String pictureId;

    @Column(name = "token_hash", nullable = false, unique = true)
    private String tokenHash;

    @Column(nullable = false, updatable = false)
    private Instant createdAt = Instant.now();
}

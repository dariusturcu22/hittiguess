package org.dariusturcu.backend.model.group;

import org.dariusturcu.backend.scheduling.GroupActivityWakeListener;
import org.dariusturcu.backend.model.user.User;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

// Per-group member identity; unique constraint on user_id enforces one active group per user.
@Entity
@EntityListeners(GroupActivityWakeListener.class)
@Getter
@Setter
@Table(name = "members", uniqueConstraints = @UniqueConstraint(columnNames = "user_id"))
public class Member {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne
    @JoinColumn(name = "group_id", nullable = false)
    private Group group;

    @ManyToOne
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false)
    private String displayName;

    private String avatarUrl;

    @Column(nullable = false)
    private boolean isAdmin;

    @Column(nullable = false)
    private boolean isConnected;

    @Column(nullable = false)
    private boolean isInVoice;

    // Set on socket drop and cleared on reconnect; read by the voice grace sweep.
    private Instant disconnectedAt;

    @Column(nullable = false)
    private boolean canShareAudio = true;

    // Reset to NOT_SHARED on each audio check; CANNOT_SHARE is derived from canShareAudio.
    @Enumerated(EnumType.STRING)
    @Column(name = "audio_check_status", nullable = false)
    private AudioCheckStatus audioCheckStatus = AudioCheckStatus.NOT_SHARED;

    @Column(name = "audio_capture_id", length = AudioCheckStatusRequest.MAX_CAPTURE_ID_LENGTH)
    private String audioCaptureId;

    public AudioCheckStatus effectiveAudioCheckStatus() {
        return canShareAudio ? audioCheckStatus : AudioCheckStatus.CANNOT_SHARE;
    }

    @Column(nullable = false, updatable = false)
    private Instant joinedAt;
}

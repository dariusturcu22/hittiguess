package org.dariusturcu.backend.model.user;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

@Entity
@Getter
@Setter
@Table(name = "users")
public class User {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String username;

    @Column(unique = true, nullable = true)
    private String email;

    private String password;

    private String imageUrl;

    @Column(name = "avatar_image")
    private byte[] avatarImage;

    @Enumerated(EnumType.STRING)
    private AuthProvider authProvider;

    private String authProviderId;

    @Enumerated(EnumType.STRING)
    private Role role;

    @Column(nullable = false)
    private boolean emailVerified = false;

    // Holds the pending secret from /auth/2fa/setup before twoFactorEnabled flips true on
    // /auth/2fa/confirm, and the confirmed secret afterward. Stored encrypted by
    // TotpSecretCipher and never returned by any DTO.
    private String totpSecret;

    @Column(nullable = false)
    private boolean twoFactorEnabled = false;

    // The TOTP time step of the last accepted code; a code for this step or an earlier
    // one is refused, so a code can't be used twice within its validity window.
    private Long totpLastUsedStep;

    @Column(nullable = false)
    private int failedLoginAttempts = 0;

    private Instant loginLockedUntil;

    // Raised to end every access token of the account. Written only by
    // UserRepository.incrementTokenVersion, so saving a stale entity cannot lower it.
    @Column(nullable = false, updatable = false)
    private int tokenVersion = 0;

    // Written only by the UserRepository suspension queries, so saving a stale entity cannot lift it.
    @Column(name = "suspended_at", updatable = false)
    private Instant suspendedAt;

    // Written only by UserRepository.updateChatMuted, so saving a stale entity cannot lift a mute.
    @Column(nullable = false, updatable = false)
    private boolean chatMuted = false;

    // Written only by UserRepository.removePictures, so saving a stale entity cannot restore the picture.
    @Column(name = "provider_picture_removed", nullable = false, updatable = false)
    private boolean providerPictureRemoved = false;

    // Written only by UserRepository.markHowToPlaySeen, so saving a stale entity cannot reopen the prompt.
    @Column(name = "how_to_play_seen", nullable = false, updatable = false)
    private boolean howToPlaySeen = false;

    // Written at registration and by UserRepository.recordTermsAcceptance, so saving a stale entity cannot revert consent.
    @Column(name = "accepted_terms_version", length = 32, updatable = false)
    private String acceptedTermsVersion;

    @Column(name = "accepted_terms_at", updatable = false)
    private Instant acceptedTermsAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    public boolean isSuspended() {
        return suspendedAt != null;
    }
}

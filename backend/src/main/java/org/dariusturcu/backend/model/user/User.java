package org.dariusturcu.backend.model.user;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import org.hibernate.annotations.Formula;

import java.time.Instant;

@Entity
@Getter
@Setter
@Table(name = "users")
public class User {
    private static final String UPLOADED_PICTURE_URL_TEMPLATE = "/api/users/%d/avatar?version=%s";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String username;

    @Column(unique = true, nullable = true)
    private String email;

    private String password;

    private String imageUrl;

    // Changes with the uploaded picture and is null without one. The bytes stay in UserPicture.
    @Formula("md5(avatar_image)")
    private String uploadedPictureVersion;

    // Both are written at registration and by the picture queries of UserRepository, so saving a stale entity cannot
    // switch the picture back.
    @Enumerated(EnumType.STRING)
    @Column(name = "picture_source", nullable = false, length = 16, updatable = false)
    private PictureSource pictureSource = PictureSource.READY_MADE;

    @Column(name = "ready_made_picture", nullable = false, length = 32, updatable = false)
    private String readyMadePicture = ReadyMadePictures.randomPictureId();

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

    // A path on this server. The version makes a new upload a new address, so browsers can cache each one.
    public String getUploadedPictureUrl() {
        return uploadedPictureVersion == null
                ? null
                : UPLOADED_PICTURE_URL_TEMPLATE.formatted(id, uploadedPictureVersion);
    }

    public String getPictureUrl() {
        String chosenPictureUrl = switch (pictureSource) {
            case READY_MADE -> null;
            case UPLOADED -> getUploadedPictureUrl();
            case PROVIDER -> imageUrl;
        };
        return chosenPictureUrl != null ? chosenPictureUrl : getReadyMadePictureUrl();
    }

    public String getReadyMadePictureUrl() {
        return ReadyMadePictures.avatarOf(readyMadePicture);
    }

    public boolean isSuspended() {
        return suspendedAt != null;
    }
}

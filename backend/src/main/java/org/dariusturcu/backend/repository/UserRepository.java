package org.dariusturcu.backend.repository;

import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.PictureSource;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface UserRepository extends JpaRepository<User, Long> {
    @Query("select user from User user where lower(user.email) = lower(:email)")
    Optional<User> findUserByEmail(@Param("email") String email);

    @Query("select count(user) > 0 from User user where lower(user.username) = lower(:username)")
    Boolean existsUserByUsername(@Param("username") String username);

    @Query("select count(user) > 0 from User user where lower(user.email) = lower(:email)")
    Boolean existsUserByEmail(@Param("email") String email);

    Boolean existsUserByRole(Role role);

    Boolean existsUserByRoleAndEmailEndingWithIgnoreCase(Role role, String emailSuffix);

    Optional<User> findUserByAuthProviderAndAuthProviderId(AuthProvider authProvider, String authProviderId);

    List<User> findByEmailVerifiedFalseAndSuspendedAtIsNullAndCreatedAtBefore(Instant cutoff);

    List<User> findByTotpSecretIsNotNull();

    @Modifying
    @Query("update User user set user.tokenVersion = user.tokenVersion + 1 where user.id = :userId")
    void incrementTokenVersion(@Param("userId") Long userId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update User user set user.suspendedAt = :suspendedAt where user.id = :userId and user.suspendedAt is null")
    int markSuspended(@Param("userId") Long userId, @Param("suspendedAt") Instant suspendedAt);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update User user set user.suspendedAt = null where user.id = :userId and user.suspendedAt is not null")
    int clearSuspension(@Param("userId") Long userId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update User user set user.chatMuted = :chatMuted where user.id = :userId and user.chatMuted <> :chatMuted")
    int updateChatMuted(@Param("userId") Long userId, @Param("chatMuted") boolean chatMuted);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update User user set user.howToPlaySeen = true where user.id = :userId")
    void markHowToPlaySeen(@Param("userId") Long userId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update User user set user.acceptedTermsVersion = :version, user.acceptedTermsAt = :acceptedAt where user.id = :userId")
    void recordTermsAcceptance(@Param("userId") Long userId, @Param("version") String version, @Param("acceptedAt") Instant acceptedAt);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update User user set user.pictureSource = :source where user.id = :userId")
    void changePictureSource(@Param("userId") Long userId, @Param("source") PictureSource source);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update User user set user.pictureSource = org.dariusturcu.backend.model.user.PictureSource.READY_MADE, "
            + "user.readyMadePicture = :readyMadePicture where user.id = :userId")
    void chooseReadyMadePicture(@Param("userId") Long userId, @Param("readyMadePicture") String readyMadePicture);

    List<User> findByUsernameIgnoreCase(String username);

    // Held until the transaction ends, so two accounts cannot take the same free name at once.
    @Query(value = "select cast(pg_advisory_xact_lock(hashtext(lower(:username))) as text)", nativeQuery = true)
    String lockUsername(@Param("username") String username);

    // Also clears the persistence context, so no loaded entity can write an old picture back.
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = "update users set image_url = null, avatar_image = null, provider_picture_removed = true, "
            + "picture_source = 'READY_MADE' where id = :userId", nativeQuery = true)
    void removePictures(@Param("userId") Long userId);

    List<User> findByChatMutedTrueOrderByUsernameAscIdAsc();

    boolean existsByIdAndSuspendedAtIsNotNull(Long userId);

    List<User> findBySuspendedAtIsNotNullOrderBySuspendedAtDescIdDesc();
}

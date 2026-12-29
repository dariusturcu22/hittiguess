package org.dariusturcu.backend.repository;

import org.dariusturcu.backend.model.RefreshToken;
import org.dariusturcu.backend.model.user.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RefreshTokenRepository extends JpaRepository<RefreshToken, Long> {
    Optional<RefreshToken> findByToken(String token);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    void deleteRefreshTokenByUser(User user);

    List<RefreshToken> findByUserOrderByCreatedAtAscIdAsc(User user);

    List<RefreshToken> findByDeviceIdOrderByCreatedAtAscIdAsc(UUID deviceId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    @Query("delete from RefreshToken token where token.deviceId = :deviceId")
    int deleteByDeviceId(@Param("deviceId") UUID deviceId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    @Query("delete from RefreshToken token where token.user = :user and token.expiresAt < :cutoff")
    void deleteByUserAndExpiresAtBefore(@Param("user") User user, @Param("cutoff") Instant cutoff);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    @Query("delete from RefreshToken token where token.id in :ids")
    int deleteByIdIn(@Param("ids") List<Long> ids);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Transactional
    @Query("delete from RefreshToken token where token.expiresAt < :cutoff")
    int deleteByExpiresAtBefore(@Param("cutoff") Instant cutoff);
}

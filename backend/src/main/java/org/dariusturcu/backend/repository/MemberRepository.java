package org.dariusturcu.backend.repository;

import org.springframework.data.jpa.repository.Modifying;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.user.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface MemberRepository extends JpaRepository<Member, Long> {
    Optional<Member> findByUser(User user);

    @Query("select member.group.id from Member member where member.user.id = :userId")
    Optional<Long> findGroupIdByUserId(@Param("userId") Long userId);

    boolean existsByUser(User user);

    boolean existsByGroupIdAndUserId(Long groupId, Long userId);

    long countByGroupId(Long groupId);

    @Query("""
            select count(m) > 0 from Member m
            where m.group.id = :groupId and m.user.id = :userId and m.id = m.group.tvMemberId""")
    boolean existsTvOfGroup(@Param("groupId") Long groupId, @Param("userId") Long userId);

    @Query("""
            select count(m) > 0 from Member m, GameSession s
            where s.id = :sessionId and s.groupId = m.group.id
            and m.user.id = :userId and m.id = m.group.tvMemberId""")
    boolean existsTvOfSession(@Param("sessionId") Long sessionId, @Param("userId") Long userId);

    @Query("select m from Member m where m.isInVoice = true and m.isConnected = false and m.disconnectedAt < :cutoff")
    List<Member> findInVoiceDisconnectedBefore(@Param("cutoff") Instant cutoff);

    @Query("select count(m) > 0 from Member m where m.isInVoice = true and m.isConnected = false")
    boolean existsInVoiceDisconnected();

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update Member entry set entry.avatarUrl = :avatarUrl where entry.user.id = :userId")
    void replaceAvatarUrlsOfUser(@Param("userId") Long userId, @Param("avatarUrl") String avatarUrl);

    // A name that the user typed for this place differs from the username and stays.
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update Member entry set entry.displayName = :newUsername "
            + "where entry.user.id = :userId and entry.displayName = :oldUsername")
    int replaceUsernameAsDisplayName(@Param("userId") Long userId, @Param("oldUsername") String oldUsername,
                                     @Param("newUsername") String newUsername);
}

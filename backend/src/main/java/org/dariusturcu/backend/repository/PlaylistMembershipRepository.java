package org.dariusturcu.backend.repository;

import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.jpa.repository.Modifying;
import org.dariusturcu.backend.model.playlist.PlaylistMembership;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface PlaylistMembershipRepository extends JpaRepository<PlaylistMembership, Long> {
    Optional<PlaylistMembership> findByPlaylistIdAndUserId(Long playlistId, Long userId);

    List<PlaylistMembership> findByUserId(Long userId);

    boolean existsByPlaylistIdAndUserId(Long playlistId, Long userId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update PlaylistMembership entry set entry.avatarUrl = :avatarUrl where entry.user.id = :userId")
    void replaceAvatarUrlsOfUser(@Param("userId") Long userId, @Param("avatarUrl") String avatarUrl);

    // A name that the user typed for this place differs from the username and stays.
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update PlaylistMembership entry set entry.displayName = :newUsername "
            + "where entry.user.id = :userId and entry.displayName = :oldUsername")
    int replaceUsernameAsDisplayName(@Param("userId") Long userId, @Param("oldUsername") String oldUsername,
                                     @Param("newUsername") String newUsername);
}

package org.dariusturcu.backend.repository;

import jakarta.persistence.QueryHint;
import org.hibernate.jpa.HibernateHints;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.playlist.PlaylistPreviewSong;
import org.dariusturcu.backend.model.playlist.PlaylistReviewFacts;
import org.dariusturcu.backend.model.playlist.PlaylistSongCount;
import org.dariusturcu.backend.model.song.Song;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.jpa.repository.QueryHints;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface PlaylistRepository extends JpaRepository<Playlist, Long> {
    @Modifying
    @Query(value = "DELETE FROM group_playlists WHERE playlist_id = :playlistId", nativeQuery = true)
    void deleteGroupPlaylistLinks(@Param("playlistId") Long playlistId);
    Optional<Playlist> findPlaylistByInviteCode(String inviteCode);

    boolean existsByInviteCode(String inviteCode);

    String DISCOVERABLE_PLAYLIST_CONDITIONS = """
            where playlist.isPublic = true
              and playlist.hiddenFromExplore = false
              and owner.id <> :viewerId
              and not exists (select membership.id from PlaylistMembership membership
                              where membership.playlist = playlist and membership.user.id = :viewerId)
              and lower(concat(coalesce(playlist.name, ''), ' ', owner.username)) like lower(:searchPattern) escape '!'
              and ((:includeSaved = true and exists (select saved.id from SavedPlaylist saved
                                                     where saved.playlist = playlist and saved.user.id = :viewerId))
                or (:includeUnsaved = true and not exists (select saved.id from SavedPlaylist saved
                                                           where saved.playlist = playlist and saved.user.id = :viewerId)))
            """;

    // Expects LIKE wildcards in the search pattern escaped with '!'.
    @Query(value = "select playlist from Playlist playlist join fetch playlist.owner owner "
            + DISCOVERABLE_PLAYLIST_CONDITIONS + " order by playlist.id",
            countQuery = "select count(playlist) from Playlist playlist join playlist.owner owner "
                    + DISCOVERABLE_PLAYLIST_CONDITIONS)
    Page<Playlist> findDiscoverablePlaylists(@Param("viewerId") Long viewerId,
                                             @Param("searchPattern") String searchPattern,
                                             @Param("includeSaved") boolean includeSaved,
                                             @Param("includeUnsaved") boolean includeUnsaved,
                                             Pageable pageable);

    String PLAYLIST_SONG_SEARCH_CONDITIONS = """
            where playlist.id = :playlistId
              and (lower(coalesce(song.title, '')) like lower(:searchPattern) escape '!'
                or exists (select artist.id from SongArtist artist
                           where artist.song = song and lower(artist.name) like lower(:searchPattern) escape '!'))
            """;

    // Expects LIKE wildcards in the search pattern escaped with '!'.
    @Query(value = "select song from Playlist playlist join playlist.songs song left join fetch song.addedBy "
            + PLAYLIST_SONG_SEARCH_CONDITIONS + " order by song.id",
            countQuery = "select count(song) from Playlist playlist join playlist.songs song "
                    + PLAYLIST_SONG_SEARCH_CONDITIONS)
    Page<Song> findSongPage(@Param("playlistId") Long playlistId,
                            @Param("searchPattern") String searchPattern,
                            Pageable pageable);

    // Matches the songs SongMapper marks as needing user attention.
    @Query("""
            select new org.dariusturcu.backend.model.playlist.PlaylistReviewFacts(count(song), min(song.id))
            from Playlist playlist join playlist.songs song
            where playlist.id = :playlistId
              and (song.verificationStatus = org.dariusturcu.backend.model.song.VerificationStatus.MANUAL_ENTRY
                or (song.verificationStatus = org.dariusturcu.backend.model.song.VerificationStatus.NEEDS_REVIEW
                    and lower(song.confidence) = 'low'))
            """)
    PlaylistReviewFacts findReviewFacts(@Param("playlistId") Long playlistId);

    @Query("select count(song) from Playlist playlist join playlist.songs song where playlist.id = :playlistId")
    long countSongs(@Param("playlistId") Long playlistId);

    @Query("""
            select new org.dariusturcu.backend.model.playlist.PlaylistSongCount(playlist.id, count(song))
            from Playlist playlist join playlist.songs song
            where playlist.id in :playlistIds
            group by playlist.id
            """)
    List<PlaylistSongCount> countSongsByPlaylistIds(@Param("playlistIds") Collection<Long> playlistIds);

    @Query(value = """
            SELECT ranked.playlist_id AS "playlistId", ranked.youtube_id AS "youtubeId"
            FROM (SELECT link.playlist_id, song.youtube_id, song.id AS song_id,
                         row_number() OVER (PARTITION BY link.playlist_id ORDER BY song.id) AS song_rank
                  FROM song_playlists link JOIN songs song ON song.id = link.song_id
                  WHERE link.playlist_id IN (:playlistIds)) ranked
            WHERE ranked.song_rank <= :previewCount
            ORDER BY ranked.playlist_id, ranked.song_id
            """, nativeQuery = true)
    List<PlaylistPreviewSong> findPreviewSongs(@Param("playlistIds") Collection<Long> playlistIds,
                                               @Param("previewCount") int previewCount);

    @Query("""
            select song from Playlist playlist join playlist.songs song left join fetch song.artists
            where playlist.id = :playlistId
            order by song.id
            """)
    List<Song> findSongsWithArtists(@Param("playlistId") Long playlistId);

    // The conflict clause makes linking idempotent, so concurrent imports need no lock. The fixed
    // insert order keeps two overlapping imports from deadlocking.
    @Modifying(flushAutomatically = true)
    @Query(value = """
            INSERT INTO song_playlists (song_id, playlist_id, added_by)
            SELECT song.id, :playlistId, :addedById FROM songs song WHERE song.id IN (:songIds)
            ORDER BY song.id
            ON CONFLICT DO NOTHING
            """, nativeQuery = true)
    int linkSongs(@Param("playlistId") Long playlistId, @Param("songIds") Collection<Long> songIds,
                  @Param("addedById") Long addedById);

    @Modifying(flushAutomatically = true)
    @Query(value = """
            INSERT INTO song_playlists (song_id, playlist_id, added_by)
            SELECT link.song_id, :targetPlaylistId, :addedById FROM song_playlists link WHERE link.playlist_id = :sourcePlaylistId
            ORDER BY link.song_id
            ON CONFLICT DO NOTHING
            """, nativeQuery = true)
    int linkSongsOfPlaylist(@Param("sourcePlaylistId") Long sourcePlaylistId,
                            @Param("targetPlaylistId") Long targetPlaylistId,
                            @Param("addedById") Long addedById);

    // Links are written directly, so nothing is pending. A flush here would stop the batch loading of artists.
    @QueryHints(@QueryHint(name = HibernateHints.HINT_FLUSH_MODE, value = "COMMIT"))
    @Query(value = """
            SELECT link.song_id AS "songId", adder.id AS "userId", adder.username AS "username"
            FROM song_playlists link JOIN users adder ON adder.id = link.added_by
            WHERE link.playlist_id = :playlistId AND link.song_id IN (:songIds)
            """, nativeQuery = true)
    List<PlaylistSongAdder> findSongAdders(@Param("playlistId") Long playlistId,
                                           @Param("songIds") Collection<Long> songIds);

    @Modifying(flushAutomatically = true)
    @Query(value = "DELETE FROM song_playlists WHERE playlist_id = :playlistId AND song_id = :songId", nativeQuery = true)
    void unlinkSong(@Param("playlistId") Long playlistId, @Param("songId") Long songId);
}

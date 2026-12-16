package org.dariusturcu.backend.repository;

import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.playlist.PlaylistPreviewSong;
import org.dariusturcu.backend.model.playlist.PlaylistSongCount;
import org.dariusturcu.backend.model.song.Song;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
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

    @Modifying(flushAutomatically = true)
    @Query(value = "DELETE FROM song_playlists WHERE playlist_id = :playlistId AND song_id = :songId", nativeQuery = true)
    void unlinkSong(@Param("playlistId") Long playlistId, @Param("songId") Long songId);
}

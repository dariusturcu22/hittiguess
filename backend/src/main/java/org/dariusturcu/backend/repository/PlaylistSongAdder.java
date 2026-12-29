package org.dariusturcu.backend.repository;

/** The account that put a song into a playlist. */
public interface PlaylistSongAdder {
    Long getSongId();

    Long getUserId();

    String getUsername();
}

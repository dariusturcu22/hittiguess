package org.dariusturcu.backend.model.group;

/**
 * How many songs a choice can really play, against how many a start needs. The last two counts are
 * the songs with any year and the songs with a confirmed year, whichever of them the group plays.
 */
public record SongCheckDTO(int availableSongCount, int requiredSongCount, int playerCount, boolean enoughSongs,
        int allSongCount, int confirmedSongCount) {

    // For a choice in which every song counts as confirmed.
    public SongCheckDTO(int availableSongCount, int requiredSongCount, int playerCount, boolean enoughSongs) {
        this(availableSongCount, requiredSongCount, playerCount, enoughSongs, availableSongCount, availableSongCount);
    }
}

package org.dariusturcu.backend.model.group;

/** How many songs the group's saved choice can really play, against how many a start needs. */
public record SongCheckDTO(int availableSongCount, int requiredSongCount, int playerCount, boolean enoughSongs) {
}

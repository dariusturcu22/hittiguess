package org.dariusturcu.backend.service;

import lombok.extern.slf4j.Slf4j;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.repository.SongRepository;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

// Backfills songs.normalized_key on startup for rows missing one.
@Component
@Slf4j
public class SongNormalizedKeyBackfill implements ApplicationRunner {

    private final SongRepository songRepository;

    public SongNormalizedKeyBackfill(SongRepository songRepository) {
        this.songRepository = songRepository;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments arguments) {
        List<Song> songsWithoutKey = songRepository.findWithoutNormalizedKey();
        songsWithoutKey.forEach(song -> song.setNormalizedKey(GameSongList.normalizedKey(song)));
        if (!songsWithoutKey.isEmpty()) {
            log.info("Filled the normalized key of {} songs", songsWithoutKey.size());
        }
    }
}

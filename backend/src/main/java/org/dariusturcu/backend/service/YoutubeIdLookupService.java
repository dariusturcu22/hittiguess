package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.song.AlternateYoutubeId;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.YoutubeIdLookupResult;
import org.dariusturcu.backend.repository.AlternateYoutubeIdRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Partitions submitted YouTube IDs into known (primary or alternate) and new without API calls. */
@Service
@RequiredArgsConstructor
public class YoutubeIdLookupService {

    private final SongRepository songRepository;
    private final AlternateYoutubeIdRepository alternateYoutubeIdRepository;

    @Transactional(readOnly = true)
    public YoutubeIdLookupResult partitionKnownAndUnknown(Collection<String> submittedYoutubeIds) {
        Set<String> distinctSubmittedIds = new LinkedHashSet<>(submittedYoutubeIds);

        Set<String> knownIds = new LinkedHashSet<>(songRepository.findKnownYoutubeIds(distinctSubmittedIds));
        alternateYoutubeIdRepository.findByYoutubeIdIn(distinctSubmittedIds).stream()
                .map(AlternateYoutubeId::getYoutubeId)
                .forEach(knownIds::add);

        Set<String> unknownIds = new LinkedHashSet<>(distinctSubmittedIds);
        unknownIds.removeAll(knownIds);

        return new YoutubeIdLookupResult(knownIds, unknownIds);
    }

    /** Links a duplicate upload's YouTube ID to an existing canonical song; no pipeline run follows. */
    @Transactional
    public AlternateYoutubeId linkAlternateId(String youtubeId, Song canonicalSong) {
        AlternateYoutubeId alternateYoutubeId = new AlternateYoutubeId();
        alternateYoutubeId.setYoutubeId(youtubeId);
        alternateYoutubeId.setSong(canonicalSong);
        return alternateYoutubeIdRepository.save(alternateYoutubeId);
    }

    @Transactional(readOnly = true)
    public boolean isKnown(String youtubeId) {
        List<Song> songsByPrimaryId = songRepository.findByYoutubeId(youtubeId);
        return !songsByPrimaryId.isEmpty() || alternateYoutubeIdRepository.existsByYoutubeId(youtubeId);
    }

    /** Resolves known YouTube IDs to canonical Song entities, following alternate-ID mappings. */
    @Transactional(readOnly = true)
    public List<Song> resolveCanonicalSongs(Collection<String> knownYoutubeIds) {
        List<Song> canonicalSongs = new ArrayList<>(songRepository.findByYoutubeIdIn(knownYoutubeIds));
        alternateYoutubeIdRepository.findByYoutubeIdIn(knownYoutubeIds).stream()
                .map(AlternateYoutubeId::getSong)
                .forEach(canonicalSongs::add);
        return canonicalSongs;
    }

    /** Maps known YouTube IDs to canonical song IDs, following alternate-ID mappings. */
    @Transactional(readOnly = true)
    public Map<String, Long> resolveCanonicalSongIds(Collection<String> knownYoutubeIds) {
        Map<String, Long> songIdsByYoutubeId = new HashMap<>();
        songRepository.findByYoutubeIdIn(knownYoutubeIds)
                .forEach(song -> songIdsByYoutubeId.put(song.getYoutubeId(), song.getId()));
        alternateYoutubeIdRepository.findByYoutubeIdIn(knownYoutubeIds)
                .forEach(alternate -> songIdsByYoutubeId.put(alternate.getYoutubeId(), alternate.getSong().getId()));
        return songIdsByYoutubeId;
    }
}

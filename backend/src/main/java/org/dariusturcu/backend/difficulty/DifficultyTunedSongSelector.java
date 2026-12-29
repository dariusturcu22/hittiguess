package org.dariusturcu.backend.difficulty;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.song.Song;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

// Selects verified songs from the prepared difficulty bands for a session start.
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class DifficultyTunedSongSelector {

    // Minimum Wikidata sitelinks count to qualify as internationally known.
    static final int INTERNATIONAL_SCOPE_MINIMUM_SITELINKS = 5;

    private final PreparedDifficultyService preparedDifficulty;

    public List<Song> selectPreparedInternational(DifficultyTier tier, int targetCount) {
        return preparedDifficulty.select(tier, targetCount);
    }

    public int countPreparedInternational(DifficultyTier tier, int targetCount) {
        return preparedDifficulty.countAvailable(tier, targetCount);
    }
}

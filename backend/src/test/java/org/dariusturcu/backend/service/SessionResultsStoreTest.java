package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.session.LeaderboardEntryDTO;
import org.dariusturcu.backend.model.session.PlayerResultDTO;
import org.dariusturcu.backend.model.session.SessionResultsDTO;
import org.dariusturcu.backend.model.session.StoredSessionResults;
import org.dariusturcu.backend.repository.StoredSessionResultsRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import tools.jackson.databind.json.JsonMapper;

import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SessionResultsStoreTest {

    private static final Long GROUP_ID = 7L;
    private static final Long WINNER_PLAYER_ID = 3L;
    private static final int WINNING_CARD_COUNT = 5;
    private static final Long PLAYER_USER_ID = 11L;
    private static final Long NON_PLAYER_USER_ID = 12L;
    private static final String WINNER_AVATAR_URL = "https://example.com/avatar.png";
    private static final Integer WINNER_TURN_ORDER = 2;
    private static final String RESULTS_WITHOUT_AVATAR_FIELDS = """
            {"groupId":7,
             "cardCountRanking":[{"playerId":3,"displayName":"Winner","cardCount":5,"rank":1}],
             "mostArtistsGuessed":[{"playerId":3,"displayName":"Winner","value":2,"rank":1}],
             "mostTitlesGuessed":[{"playerId":3,"displayName":"Winner","value":1,"rank":1}]}
            """;

    @Mock
    private StoredSessionResultsRepository storedSessionResultsRepository;

    private SessionResultsDTO results() {
        return new SessionResultsDTO(GROUP_ID,
                List.of(new PlayerResultDTO(WINNER_PLAYER_ID, "Winner", WINNING_CARD_COUNT, 1, WINNER_AVATAR_URL, WINNER_TURN_ORDER)),
                List.of(new LeaderboardEntryDTO(WINNER_PLAYER_ID, "Winner", 2, 1, WINNER_AVATAR_URL, WINNER_TURN_ORDER)),
                List.of(new LeaderboardEntryDTO(WINNER_PLAYER_ID, "Winner", 1, 1, WINNER_AVATAR_URL, WINNER_TURN_ORDER)));
    }

    @Test
    void storedResultsSurviveANewStoreInstanceAsAfterARestart() {
        SessionResultsStore storeBeforeRestart = new SessionResultsStore(storedSessionResultsRepository, JsonMapper.builder().build());
        storeBeforeRestart.store(GROUP_ID, results(), Set.of(PLAYER_USER_ID));
        ArgumentCaptor<StoredSessionResults> savedCaptor = ArgumentCaptor.forClass(StoredSessionResults.class);
        verify(storedSessionResultsRepository).save(savedCaptor.capture());
        when(storedSessionResultsRepository.findById(GROUP_ID)).thenReturn(Optional.of(savedCaptor.getValue()));

        SessionResultsStore storeAfterRestart = new SessionResultsStore(storedSessionResultsRepository, JsonMapper.builder().build());

        SessionResultsStore.PlayedResults playedResults = storeAfterRestart.get(GROUP_ID).orElseThrow();
        assertThat(playedResults.results()).isEqualTo(results());
        assertThat(playedResults.wasPlayedBy(PLAYER_USER_ID)).isTrue();
        assertThat(playedResults.wasPlayedBy(NON_PLAYER_USER_ID)).isFalse();
    }

    @Test
    void resultsStoredWithoutAvatarAndTurnOrderStayReadable() {
        StoredSessionResults storedResults = new StoredSessionResults();
        storedResults.setGroupId(GROUP_ID);
        storedResults.setResults(RESULTS_WITHOUT_AVATAR_FIELDS);
        storedResults.setPlayerUserIds(Set.of(PLAYER_USER_ID));
        when(storedSessionResultsRepository.findById(GROUP_ID)).thenReturn(Optional.of(storedResults));
        SessionResultsStore store = new SessionResultsStore(storedSessionResultsRepository, JsonMapper.builder().build());

        SessionResultsDTO readResults = store.get(GROUP_ID).orElseThrow().results();

        assertThat(readResults.cardCountRanking()).containsExactly(
                new PlayerResultDTO(WINNER_PLAYER_ID, "Winner", WINNING_CARD_COUNT, 1, null, null));
        assertThat(readResults.mostArtistsGuessed()).containsExactly(
                new LeaderboardEntryDTO(WINNER_PLAYER_ID, "Winner", 2, 1, null, null));
    }

    @Test
    void aGroupWithNoCompletedSessionHasNoResults() {
        SessionResultsStore store = new SessionResultsStore(storedSessionResultsRepository, JsonMapper.builder().build());

        assertThat(store.get(GROUP_ID)).isEmpty();
    }
}

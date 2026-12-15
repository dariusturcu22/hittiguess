package org.dariusturcu.backend.scheduling;

import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.SessionStatus;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.repository.GameSessionRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.boot.security.oauth2.client.autoconfigure.OAuth2ClientAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Instant;
import java.util.UUID;

import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

/** Proves that JPA writes reach the wake listeners only after the transaction commits. */
@Testcontainers
@SpringBootTest(classes = EntityWakeListenerIntegrationTest.JpaTestConfig.class)
class EntityWakeListenerIntegrationTest {
    private static final String JOIN_CODE = "WAKE";
    private static final int WIN_CONDITION_CARD_COUNT = 10;
    private static final int YOUTUBE_ID_LENGTH = 11;

    @Configuration
    @EnableAutoConfiguration(exclude = OAuth2ClientAutoConfiguration.class)
    @EntityScan("org.dariusturcu.backend.model")
    @EnableJpaRepositories(basePackageClasses = GroupRepository.class)
    @Import({SongChangeWakeListener.class, GroupActivityWakeListener.class, GameActivityWakeListener.class})
    static class JpaTestConfig {
        @Bean
        SongEmbeddingScheduler embeddingScheduler() {
            return mock(SongEmbeddingScheduler.class);
        }

        @Bean
        GroupExpirySweeper expirySweeper() {
            return mock(GroupExpirySweeper.class);
        }

        @Bean
        VoicePresenceSweeper voiceSweeper() {
            return mock(VoicePresenceSweeper.class);
        }

        @Bean
        DeadlineDispatcher deadlineDispatcher() {
            return mock(DeadlineDispatcher.class);
        }
    }

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("pgvector/pgvector:pg18");

    @DynamicPropertySource
    static void configureDataSource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("spring.flyway.enabled", () -> false);
    }

    @BeforeAll
    static void migrate() {
        Flyway.configure()
                .dataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())
                .load()
                .migrate();
    }

    @Autowired
    private PlatformTransactionManager transactionManager;
    @Autowired
    private SongRepository songRepository;
    @Autowired
    private GroupRepository groupRepository;
    @Autowired
    private SongEmbeddingScheduler embeddingScheduler;
    @Autowired
    private GroupExpirySweeper expirySweeper;
    @Autowired
    private VoicePresenceSweeper voiceSweeper;
    @Autowired
    private DeadlineDispatcher deadlineDispatcher;
    @Autowired
    private GameSessionRepository gameSessionRepository;

    @BeforeEach
    void clearRecordedWakeUps() {
        clearInvocations(embeddingScheduler, expirySweeper, voiceSweeper, deadlineDispatcher);
    }

    private Song newSong() {
        Song song = new Song();
        song.setTitle("Wake Listener Song");
        song.setYoutubeId(UUID.randomUUID().toString().substring(0, YOUTUBE_ID_LENGTH));
        return song;
    }

    private Group newGroup() {
        Group group = new Group();
        group.setInviteCode(UUID.randomUUID().toString());
        group.setJoinCode(JOIN_CODE);
        group.setStatus(GroupStatus.OPEN);
        group.setDjMode(DjMode.ROTATING);
        group.setWinConditionCardCount(WIN_CONDITION_CARD_COUNT);
        group.setCreatedAt(Instant.now());
        return group;
    }

    @Test
    void aSongWriteWakesTheEmbeddingJobOnlyAfterCommit() {
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            songRepository.saveAndFlush(newSong());
            verify(embeddingScheduler, never()).wake();
        });

        verify(embeddingScheduler).wake();
    }

    @Test
    void aRolledBackSongWriteWakesNothing() {
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            songRepository.saveAndFlush(newSong());
            status.setRollbackOnly();
        });

        verify(embeddingScheduler, never()).wake();
    }

    @Test
    void aGroupWriteWakesBothGroupSweepsAfterCommit() {
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            groupRepository.saveAndFlush(newGroup());
            verify(expirySweeper, never()).wakeWithinActiveInterval();
        });

        verify(expirySweeper).wakeWithinActiveInterval();
        verify(voiceSweeper).wakeWithinActiveInterval();
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> groupRepository.deleteAll());
    }

    @Test
    void aGameSessionWriteWakesTheDeadlineDispatcherOnlyAfterCommit() {
        Group group = groupRepository.saveAndFlush(newGroup());
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            gameSessionRepository.saveAndFlush(newGameSession(group));
            verify(deadlineDispatcher, never()).wake();
        });

        verify(deadlineDispatcher).wake();
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            gameSessionRepository.deleteAll();
            groupRepository.deleteAll();
        });
    }

    @Test
    void aRolledBackGameSessionWriteWakesNothing() {
        Group group = groupRepository.saveAndFlush(newGroup());
        clearInvocations(deadlineDispatcher);
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            gameSessionRepository.saveAndFlush(newGameSession(group));
            status.setRollbackOnly();
        });

        verify(deadlineDispatcher, never()).wake();
        groupRepository.deleteAll();
    }

    private GameSession newGameSession(Group group) {
        GameSession session = new GameSession();
        session.setGroupId(group.getId());
        session.setStatus(SessionStatus.IN_PROGRESS);
        session.setDjMode(DjMode.ROTATING);
        session.setWinConditionCardCount(WIN_CONDITION_CARD_COUNT);
        session.setCreatedAt(Instant.now());
        return session;
    }
}

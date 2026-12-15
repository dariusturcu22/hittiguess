package org.dariusturcu.backend.scheduling;

import org.dariusturcu.backend.difficulty.PreparedDifficultyService;
import org.dariusturcu.backend.research.ResearchDeliveryService;
import org.dariusturcu.backend.service.GameSessionService;
import org.dariusturcu.backend.service.GroupService;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

class SchedulerSeparationTest {
    private static final int TIMER_WAIT_SECONDS = 5;
    private static final String SCHEDULER_FIELD = "taskScheduler";
    private static final String SWEEPER_SCHEDULER_BEAN = "taskScheduler";
    private static final String GAME_DEADLINE_SCHEDULER_BEAN = "gameDeadlineTaskScheduler";

    @Test
    void aBlockedSweeperPoolDoesNotDelayAGameDeadline() throws InterruptedException {
        SchedulingConfig config = new SchedulingConfig();
        ThreadPoolTaskScheduler sweeperScheduler = (ThreadPoolTaskScheduler) config.taskScheduler();
        ThreadPoolTaskScheduler gameDeadlineScheduler = (ThreadPoolTaskScheduler) config.gameDeadlineTaskScheduler();
        sweeperScheduler.initialize();
        gameDeadlineScheduler.initialize();
        CountDownLatch releaseSweepers = new CountDownLatch(1);
        CountDownLatch deadlineRan = new CountDownLatch(1);
        try {
            int sweeperThreads = sweeperScheduler.getScheduledThreadPoolExecutor().getCorePoolSize();
            for (int blockedSweep = 0; blockedSweep < sweeperThreads; blockedSweep++) {
                sweeperScheduler.execute(() -> awaitQuietly(releaseSweepers));
            }

            gameDeadlineScheduler.schedule(deadlineRan::countDown, Instant.now());

            assertThat(deadlineRan.await(TIMER_WAIT_SECONDS, TimeUnit.SECONDS)).isTrue();
        } finally {
            releaseSweepers.countDown();
            sweeperScheduler.shutdown();
            gameDeadlineScheduler.shutdown();
        }
    }

    @Test
    void theDispatcherAndEverySweeperUseSeparateSchedulers() {
        try (AnnotationConfigApplicationContext context = new AnnotationConfigApplicationContext()) {
            context.register(SchedulingConfig.class, GroupExpirySweeper.class, VoicePresenceSweeper.class,
                    ResearchProcessingScheduler.class, DeadlineDispatcher.class);
            context.registerBean("groupService", GroupService.class, () -> mock(GroupService.class));
            context.registerBean("researchDeliveryService", ResearchDeliveryService.class,
                    () -> mock(ResearchDeliveryService.class));
            context.registerBean("preparedDifficultyService", PreparedDifficultyService.class,
                    () -> mock(PreparedDifficultyService.class));
            context.registerBean("gameSessionService", GameSessionService.class, () -> mock(GameSessionService.class));
            context.registerBean("gameDeadlineReader", GameDeadlineReader.class, () -> mock(GameDeadlineReader.class));
            context.refresh();

            Object sweeperScheduler = context.getBean(SWEEPER_SCHEDULER_BEAN);
            Object gameDeadlineScheduler = context.getBean(GAME_DEADLINE_SCHEDULER_BEAN);

            assertThat(sweeperScheduler).isNotSameAs(gameDeadlineScheduler);
            assertThat(schedulerOf(context.getBean(DeadlineDispatcher.class))).isSameAs(gameDeadlineScheduler);
            assertThat(schedulerOf(context.getBean(GroupExpirySweeper.class))).isSameAs(sweeperScheduler);
            assertThat(schedulerOf(context.getBean(VoicePresenceSweeper.class))).isSameAs(sweeperScheduler);
            assertThat(schedulerOf(context.getBean(ResearchProcessingScheduler.class))).isSameAs(sweeperScheduler);
        }
    }

    private static Object schedulerOf(IdleAwareJob job) {
        return ReflectionTestUtils.getField(job, SCHEDULER_FIELD);
    }

    private static void awaitQuietly(CountDownLatch latch) {
        try {
            latch.await();
        } catch (InterruptedException interruption) {
            Thread.currentThread().interrupt();
        }
    }
}

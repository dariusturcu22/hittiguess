package org.dariusturcu.backend.scheduling;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.task.TaskExecutor;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

// Game deadlines, sweepers and embedding calls each run on their own scheduler, so a blocked sweep or a slow
// embedding call never delays a game transition.
@Configuration
public class SchedulingConfig {

    private static final int SWEEPER_SCHEDULER_POOL_SIZE = 4;
    private static final String SWEEPER_THREAD_NAME_PREFIX = "background-sweeper-";
    private static final int GAME_DEADLINE_SCHEDULER_POOL_SIZE = 1;
    private static final String GAME_DEADLINE_THREAD_NAME_PREFIX = "game-deadline-";
    private static final int IMPORT_JOB_EXECUTOR_POOL_SIZE = 2;
    private static final String IMPORT_JOB_THREAD_NAME_PREFIX = "playlist-import-";
    // Songs in each fast-tier stage at once, across every running import. The identify
    // stage is one LLM call per song; the year stage queues behind the AI service's
    // per-source pacers, so more workers than this would only wait there.
    private static final int FAST_TIER_IDENTIFY_CONCURRENCY = 8;
    private static final int FAST_TIER_DATING_CONCURRENCY = 8;
    private static final String FAST_TIER_IDENTIFY_THREAD_NAME_PREFIX = "fast-tier-identify-";
    private static final String FAST_TIER_DATING_THREAD_NAME_PREFIX = "fast-tier-dating-";
    private static final int USAGE_EVENT_QUEUE_CAPACITY = 1_000;
    private static final String USAGE_EVENT_THREAD_NAME_PREFIX = "usage-event-";
    private static final int EMBEDDING_SCHEDULER_POOL_SIZE = 1;
    private static final String EMBEDDING_THREAD_NAME_PREFIX = "catalog-embedding-";

    @Bean
    public TaskScheduler catalogEmbeddingTaskScheduler() {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(EMBEDDING_SCHEDULER_POOL_SIZE);
        scheduler.setThreadNamePrefix(EMBEDDING_THREAD_NAME_PREFIX);
        return scheduler;
    }

    // Plans the deadline dispatcher only. Its passes are serial, so one thread is enough.
    @Bean
    public TaskScheduler gameDeadlineTaskScheduler() {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(GAME_DEADLINE_SCHEDULER_POOL_SIZE);
        scheduler.setThreadNamePrefix(GAME_DEADLINE_THREAD_NAME_PREFIX);
        return scheduler;
    }

    // Default scheduler for the group, voice and research sweeps and for @Scheduled jobs.
    @Bean
    public TaskScheduler taskScheduler() {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(SWEEPER_SCHEDULER_POOL_SIZE);
        scheduler.setThreadNamePrefix(SWEEPER_THREAD_NAME_PREFIX);
        return scheduler;
    }

    // Imports resolve slowly against YouTube and must never borrow the game timer pool.
    @Bean
    public TaskExecutor importJobExecutor() {
        return fixedPool(IMPORT_JOB_EXECUTOR_POOL_SIZE, IMPORT_JOB_THREAD_NAME_PREFIX);
    }

    @Bean
    public TaskExecutor fastTierIdentifyExecutor() {
        return fixedPool(FAST_TIER_IDENTIFY_CONCURRENCY, FAST_TIER_IDENTIFY_THREAD_NAME_PREFIX);
    }

    @Bean
    public TaskExecutor fastTierDatingExecutor() {
        return fixedPool(FAST_TIER_DATING_CONCURRENCY, FAST_TIER_DATING_THREAD_NAME_PREFIX);
    }

    // One thread is enough for single-row inserts. The bound keeps an unreachable database from filling the memory.
    @Bean
    public TaskExecutor usageEventExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(1);
        executor.setMaxPoolSize(1);
        executor.setQueueCapacity(USAGE_EVENT_QUEUE_CAPACITY);
        executor.setThreadNamePrefix(USAGE_EVENT_THREAD_NAME_PREFIX);
        return executor;
    }

    private static ThreadPoolTaskExecutor fixedPool(int poolSize, String threadNamePrefix) {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(poolSize);
        executor.setMaxPoolSize(poolSize);
        executor.setThreadNamePrefix(threadNamePrefix);
        executor.initialize();
        return executor;
    }
}

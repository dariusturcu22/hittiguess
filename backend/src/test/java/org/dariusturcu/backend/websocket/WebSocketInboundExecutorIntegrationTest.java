package org.dariusturcu.backend.websocket;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.test.context.TestPropertySource;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Pins the sizing and the full-queue behavior of the real clientInboundChannel executor.
 */
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.NONE,
        classes = GameActionErrorWebSocketIntegrationTest.WebSocketTestConfig.class)
@TestPropertySource(properties = {
        "frontend.allowed-origins=http://localhost:3000",
        "websocket.inbound.pool-size=" + WebSocketInboundExecutorIntegrationTest.CONFIGURED_POOL_SIZE,
        "websocket.inbound.queue-capacity=" + WebSocketInboundExecutorIntegrationTest.CONFIGURED_QUEUE_CAPACITY
})
class WebSocketInboundExecutorIntegrationTest {

    static final int CONFIGURED_POOL_SIZE = 3;
    static final int CONFIGURED_QUEUE_CAPACITY = 5;
    private static final String INBOUND_THREAD_NAME_PREFIX = "clientInboundChannel-";
    private static final long WAIT_SECONDS = 5;

    @Autowired
    @Qualifier("clientInboundChannelExecutor")
    private ThreadPoolTaskExecutor inboundExecutor;

    @Test
    void inboundExecutorUsesTheConfiguredFixedPoolAndBoundedQueue() {
        ThreadPoolExecutor threadPool = inboundExecutor.getThreadPoolExecutor();

        assertThat(inboundExecutor.getCorePoolSize()).isEqualTo(CONFIGURED_POOL_SIZE);
        assertThat(inboundExecutor.getMaxPoolSize()).isEqualTo(CONFIGURED_POOL_SIZE);
        assertThat(threadPool.getQueue().remainingCapacity()).isEqualTo(CONFIGURED_QUEUE_CAPACITY);
        assertThat(inboundExecutor.getThreadNamePrefix()).isEqualTo(INBOUND_THREAD_NAME_PREFIX);
        assertThat(threadPool.getRejectedExecutionHandler()).isInstanceOf(ThreadPoolExecutor.CallerRunsPolicy.class);
    }

    @Test
    void aFullQueueRunsTheActionOnTheSendingThreadInsteadOfDroppingIt() throws InterruptedException {
        CountDownLatch release = new CountDownLatch(1);
        CountDownLatch poolThreadsBusy = new CountDownLatch(CONFIGURED_POOL_SIZE);
        Runnable blockedAction = () -> {
            poolThreadsBusy.countDown();
            awaitQuietly(release);
        };
        for (int index = 0; index < CONFIGURED_POOL_SIZE; index++) {
            inboundExecutor.execute(blockedAction);
        }
        assertThat(poolThreadsBusy.await(WAIT_SECONDS, TimeUnit.SECONDS)).isTrue();
        for (int index = 0; index < CONFIGURED_QUEUE_CAPACITY; index++) {
            inboundExecutor.execute(() -> awaitQuietly(release));
        }

        AtomicReference<Thread> overflowThread = new AtomicReference<>();
        try {
            inboundExecutor.execute(() -> overflowThread.set(Thread.currentThread()));
            assertThat(overflowThread.get()).isSameAs(Thread.currentThread());
        } finally {
            release.countDown();
        }
    }

    private static void awaitQuietly(CountDownLatch latch) {
        try {
            latch.await(WAIT_SECONDS, TimeUnit.SECONDS);
        } catch (InterruptedException interruption) {
            Thread.currentThread().interrupt();
        }
    }
}

package org.dariusturcu.backend.scheduling;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.aop.framework.ProxyFactory;

import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class IdleAwareJobTest {
    private static final Duration ACTIVE_INTERVAL = Duration.ofSeconds(10);
    private static final Duration IDLE_INTERVAL = Duration.ofMinutes(30);

    private static class RecordingJob extends IdleAwareJob {
        int passes;
        boolean workRemains;
        boolean failing;
        Runnable duringPass = () -> { };

        RecordingJob(FakeTaskScheduler scheduler, MutableClock clock) {
            super(scheduler.scheduler(), ACTIVE_INTERVAL, IDLE_INTERVAL, clock);
        }

        @Override
        protected boolean runPass() {
            passes++;
            duringPass.run();
            if (failing) {
                throw new IllegalStateException("database unavailable");
            }
            return workRemains;
        }
    }

    private FakeTaskScheduler scheduler;
    private MutableClock clock;
    private RecordingJob job;

    @BeforeEach
    void setUp() {
        scheduler = new FakeTaskScheduler();
        clock = new MutableClock();
        job = new RecordingJob(scheduler, clock);
    }

    @Test
    void startRunsOneRecoveryPassAtOnce() {
        job.start();

        assertThat(scheduler.activePlan().at()).isEqualTo(clock.instant());
        assertThat(job.passes).isZero();
        scheduler.runActivePlan();
        assertThat(job.passes).isEqualTo(1);
    }

    @Test
    void anIdlePassSleepsUntilTheNextIdleBoundaryAndRunsNothingBeforeIt() {
        job.start();
        scheduler.runActivePlan();

        assertThat(scheduler.activePlan().at()).isEqualTo(Instant.parse("2030-01-01T00:30:00Z"));
        assertThat(scheduler.activePlanCount()).isOne();
        assertThat(job.passes).isEqualTo(1);
    }

    @Test
    void aPassWithRemainingWorkRepeatsAfterTheActiveInterval() {
        job.workRemains = true;
        job.start();
        scheduler.runActivePlan();

        assertThat(scheduler.activePlan().at()).isEqualTo(clock.instant().plus(ACTIVE_INTERVAL));
    }

    @Test
    void aSignalWakesAnIdleJobAtOnceAndCancelsTheIdlePlan() {
        job.start();
        scheduler.runActivePlan();
        FakeTaskScheduler.Plan idlePlan = scheduler.activePlan();

        job.wake();

        assertThat(idlePlan.inactive()).isTrue();
        assertThat(scheduler.activePlan().at()).isEqualTo(clock.instant());
        scheduler.runActivePlan();
        assertThat(job.passes).isEqualTo(2);
    }

    @Test
    void aSignalWithADelayDoesNotPushAnEarlierPlanBack() {
        job.start();
        scheduler.runActivePlan();
        job.wake();
        int plansBefore = scheduler.planCount();

        job.wakeWithinActiveInterval();

        assertThat(scheduler.planCount()).isEqualTo(plansBefore);
        assertThat(scheduler.activePlan().at()).isEqualTo(clock.instant());
    }

    @Test
    void aSignalWithADelayPlansTheNextPassWithinTheActiveInterval() {
        job.start();
        scheduler.runActivePlan();

        job.wakeWithinActiveInterval();

        assertThat(scheduler.activePlan().at()).isEqualTo(clock.instant().plus(ACTIVE_INTERVAL));
    }

    @Test
    void aSignalDuringAPassRunsAnotherPassRightAfterIt() {
        job.start();
        job.duringPass = job::wake;
        scheduler.runActivePlan();

        assertThat(scheduler.activePlan().at()).isEqualTo(clock.instant());
        assertThat(scheduler.activePlanCount()).isOne();
    }

    @Test
    void aTimedSignalSchedulesAPassAtThatTimeWhenItIsBeforeTheIdleBoundary() {
        job.start();
        scheduler.runActivePlan();
        Instant retryTime = clock.instant().plus(Duration.ofMinutes(5));

        job.wakeAt(retryTime);

        assertThat(scheduler.activePlan().at()).isEqualTo(retryTime);
    }

    @Test
    void aTimedSignalBeyondTheIdleBoundaryLeavesTheIdlePlan() {
        job.start();
        scheduler.runActivePlan();
        FakeTaskScheduler.Plan idlePlan = scheduler.activePlan();

        job.wakeAt(clock.instant().plus(Duration.ofHours(5)));

        assertThat(scheduler.activePlan()).isSameAs(idlePlan);
    }

    @Test
    void aFailedPassRepeatsAfterTheActiveInterval() {
        job.failing = true;
        job.start();
        scheduler.runActivePlan();

        assertThat(scheduler.activePlan().at()).isEqualTo(clock.instant().plus(ACTIVE_INTERVAL));
    }

    @Test
    void stoppingCancelsThePlanAndIgnoresLaterSignals() {
        job.start();
        scheduler.runActivePlan();
        job.stop();

        job.wake();

        assertThat(scheduler.activePlanCount()).isZero();
        assertThat(job.isRunning()).isFalse();
    }

    @Test
    void cglibProxyDelegatesWakeCallsToTarget() {
        ProxyFactory proxyFactory = new ProxyFactory(job);
        proxyFactory.setProxyTargetClass(true);
        IdleAwareJob proxy = (IdleAwareJob) proxyFactory.getProxy();

        proxy.start();
        scheduler.runActivePlan();
        proxy.wakeWithinActiveInterval();
        assertThat(scheduler.activePlan().at()).isEqualTo(clock.instant().plus(ACTIVE_INTERVAL));

        proxy.wake();
        assertThat(scheduler.activePlan().at()).isEqualTo(clock.instant());
    }

    @Test
    void anIdleIntervalShorterThanTheActiveIntervalIsRejected() {
        assertThatThrownBy(() -> new IdleAwareJob(scheduler.scheduler(), IDLE_INTERVAL, ACTIVE_INTERVAL, clock) {
            @Override
            protected boolean runPass() {
                return false;
            }
        }).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void aZeroActiveIntervalIsRejected() {
        assertThatThrownBy(() -> new IdleAwareJob(scheduler.scheduler(), Duration.ZERO, IDLE_INTERVAL, clock) {
            @Override
            protected boolean runPass() {
                return false;
            }
        }).isInstanceOf(IllegalArgumentException.class);
    }
}

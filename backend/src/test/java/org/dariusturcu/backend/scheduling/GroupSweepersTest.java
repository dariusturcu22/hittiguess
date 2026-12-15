package org.dariusturcu.backend.scheduling;

import org.dariusturcu.backend.service.GroupService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

class GroupSweepersTest {
    private static final Duration EXPIRY_INTERVAL = Duration.ofSeconds(60);
    private static final Duration VOICE_INTERVAL = Duration.ofSeconds(20);
    private static final Duration IDLE_INTERVAL = Duration.ofMinutes(30);
    private static final Instant NEXT_IDLE_BOUNDARY = Instant.parse("2030-01-01T00:30:00Z");

    private GroupService groupService;
    private FakeTaskScheduler taskScheduler;
    private MutableClock clock;

    @BeforeEach
    void setUp() {
        groupService = mock(GroupService.class);
        taskScheduler = new FakeTaskScheduler();
        clock = new MutableClock();
    }

    private GroupExpirySweeper expirySweeper() {
        return new GroupExpirySweeper(groupService, taskScheduler.scheduler(), EXPIRY_INTERVAL, IDLE_INTERVAL, clock);
    }

    private VoicePresenceSweeper voiceSweeper() {
        return new VoicePresenceSweeper(groupService, taskScheduler.scheduler(), VOICE_INTERVAL, IDLE_INTERVAL, clock);
    }

    @Test
    void expirySweepWithoutAnyGroupSleepsUntilTheIdleBoundary() {
        when(groupService.hasGroups()).thenReturn(false);
        GroupExpirySweeper sweeper = expirySweeper();
        sweeper.start();
        taskScheduler.runActivePlan();

        verify(groupService).deleteExpiredGroups();
        verify(groupService).hasGroups();
        verifyNoMoreInteractions(groupService);
        assertThat(taskScheduler.activePlan().at()).isEqualTo(NEXT_IDLE_BOUNDARY);
        assertThat(taskScheduler.activePlanCount()).isOne();
    }

    @Test
    void expirySweepKeepsRunningEveryIntervalWhileGroupsExist() {
        when(groupService.hasGroups()).thenReturn(true);
        GroupExpirySweeper sweeper = expirySweeper();
        sweeper.start();
        taskScheduler.runActivePlan();

        assertThat(taskScheduler.activePlan().at()).isEqualTo(clock.instant().plus(EXPIRY_INTERVAL));
    }

    @Test
    void aGroupWriteWakesTheIdleExpirySweepWithinOneInterval() {
        when(groupService.hasGroups()).thenReturn(false);
        GroupExpirySweeper sweeper = expirySweeper();
        sweeper.start();
        taskScheduler.runActivePlan();

        sweeper.wakeWithinActiveInterval();

        assertThat(taskScheduler.activePlan().at()).isEqualTo(clock.instant().plus(EXPIRY_INTERVAL));
        taskScheduler.runActivePlan();
        verify(groupService, org.mockito.Mockito.times(2)).deleteExpiredGroups();
    }

    @Test
    void voiceSweepWithoutDisconnectedVoiceMembersSleepsUntilTheIdleBoundary() {
        when(groupService.hasVoiceMembersAwaitingGrace()).thenReturn(false);
        VoicePresenceSweeper sweeper = voiceSweeper();
        sweeper.start();
        taskScheduler.runActivePlan();

        verify(groupService).dropStaleVoicePresence();
        verify(groupService).hasVoiceMembersAwaitingGrace();
        verifyNoMoreInteractions(groupService);
        assertThat(taskScheduler.activePlan().at()).isEqualTo(NEXT_IDLE_BOUNDARY);
    }

    @Test
    void voiceSweepRepeatsEveryIntervalWhileADisconnectedMemberStaysInVoice() {
        when(groupService.hasVoiceMembersAwaitingGrace()).thenReturn(true);
        VoicePresenceSweeper sweeper = voiceSweeper();
        sweeper.start();
        taskScheduler.runActivePlan();

        assertThat(taskScheduler.activePlan().at()).isEqualTo(clock.instant().plus(VOICE_INTERVAL));
    }

    @Test
    void aMemberWriteWakesTheIdleVoiceSweepWithinOneInterval() {
        when(groupService.hasVoiceMembersAwaitingGrace()).thenReturn(false);
        VoicePresenceSweeper sweeper = voiceSweeper();
        sweeper.start();
        taskScheduler.runActivePlan();

        sweeper.wakeWithinActiveInterval();

        assertThat(taskScheduler.activePlan().at()).isEqualTo(clock.instant().plus(VOICE_INTERVAL));
    }
}

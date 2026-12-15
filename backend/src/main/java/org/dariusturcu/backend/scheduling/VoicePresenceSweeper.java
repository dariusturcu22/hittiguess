package org.dariusturcu.backend.scheduling;

import org.dariusturcu.backend.service.GroupService;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;

// Drops voice presence of members who stayed disconnected past the grace period. Member writes in this process wake the sweep.
@Component
public class VoicePresenceSweeper extends IdleAwareJob {

    private final GroupService groupService;

    @Autowired
    public VoicePresenceSweeper(GroupService groupService, @Qualifier("taskScheduler") TaskScheduler taskScheduler,
            @Value("${group.voice.sweep-interval-seconds:20}") long activeIntervalSeconds,
            @Value(IdleSchedule.IDLE_INTERVAL_EXPRESSION) long idleIntervalSeconds) {
        this(groupService, taskScheduler, Duration.ofSeconds(activeIntervalSeconds),
                Duration.ofSeconds(idleIntervalSeconds), Clock.systemUTC());
    }

    VoicePresenceSweeper(GroupService groupService, TaskScheduler taskScheduler, Duration activeInterval,
            Duration idleInterval, Clock clock) {
        super(taskScheduler, activeInterval, idleInterval, clock);
        this.groupService = groupService;
    }

    @Override
    protected boolean runPass() {
        groupService.dropStaleVoicePresence();
        return groupService.hasVoiceMembersAwaitingGrace();
    }
}

package org.dariusturcu.backend.scheduling;

import org.dariusturcu.backend.service.GroupService;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;

// Purges expired groups. Group writes in this process wake the sweep; with no group left it sleeps until the next one.
@Component
public class GroupExpirySweeper extends IdleAwareJob {

    private final GroupService groupService;

    @Autowired
    public GroupExpirySweeper(GroupService groupService, @Qualifier("taskScheduler") TaskScheduler taskScheduler,
            @Value("${group.expiry.sweep-interval-seconds:60}") long activeIntervalSeconds,
            @Value(IdleSchedule.IDLE_INTERVAL_EXPRESSION) long idleIntervalSeconds) {
        this(groupService, taskScheduler, Duration.ofSeconds(activeIntervalSeconds),
                Duration.ofSeconds(idleIntervalSeconds), Clock.systemUTC());
    }

    GroupExpirySweeper(GroupService groupService, TaskScheduler taskScheduler, Duration activeInterval,
            Duration idleInterval, Clock clock) {
        super(taskScheduler, activeInterval, idleInterval, clock);
        this.groupService = groupService;
    }

    @Override
    protected boolean runPass() {
        groupService.deleteExpiredGroups();
        return groupService.hasGroups();
    }
}

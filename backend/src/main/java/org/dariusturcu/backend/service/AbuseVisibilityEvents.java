package org.dariusturcu.backend.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/** Logs structured abuse-visibility signals. */
@Component
public class AbuseVisibilityEvents {

    private static final Logger logger = LoggerFactory.getLogger(AbuseVisibilityEvents.class);

    private static final String REPORT_SUBMITTED_EVENT = "report_submitted";

    private static final String CHAT_RATE_LIMIT_EXCEEDED_EVENT = "chat_rate_limit_exceeded";

    public void recordReportSubmitted(long reportingUserId, long songId) {
        logger.info("abuse_event={} reporting_user_id={} song_id={}",
                REPORT_SUBMITTED_EVENT, reportingUserId, songId);
    }

    public void recordChatRateLimitExceeded(long senderUserId, long groupId) {
        logger.info("abuse_event={} sender_user_id={} group_id={}",
                CHAT_RATE_LIMIT_EXCEEDED_EVENT, senderUserId, groupId);
    }
}

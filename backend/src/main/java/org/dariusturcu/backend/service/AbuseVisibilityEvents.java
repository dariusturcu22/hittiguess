package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.moderation.ContentReportTargetType;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/** Logs structured abuse-visibility signals. */
@Component
public class AbuseVisibilityEvents {

    private static final Logger logger = LoggerFactory.getLogger(AbuseVisibilityEvents.class);

    private static final String REPORT_SUBMITTED_EVENT = "report_submitted";

    private static final String CONTENT_REPORT_SUBMITTED_EVENT = "content_report_submitted";

    private static final String CHAT_RATE_LIMIT_EXCEEDED_EVENT = "chat_rate_limit_exceeded";

    public void recordReportSubmitted(long reportingUserId, long songId) {
        logger.info("abuse_event={} reporting_user_id={} song_id={}",
                REPORT_SUBMITTED_EVENT, reportingUserId, songId);
    }

    public void recordContentReportSubmitted(long reportingUserId, ContentReportTargetType targetType, long targetId) {
        logger.info("abuse_event={} reporting_user_id={} target_type={} target_id={}",
                CONTENT_REPORT_SUBMITTED_EVENT, reportingUserId, targetType, targetId);
    }

    public void recordChatRateLimitExceeded(long senderUserId, long groupId) {
        logger.info("abuse_event={} sender_user_id={} group_id={}",
                CHAT_RATE_LIMIT_EXCEEDED_EVENT, senderUserId, groupId);
    }
}

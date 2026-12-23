package org.dariusturcu.backend.model.admin;

/**
 * One code per admin write action that the audit log records. The name is stored as text, so an
 * entry keeps its meaning after the enum changes.
 */
public enum AdminAuditAction {
    ADMISSION_SET,
    CATALOG_SEEDING_ENQUEUE,
    QUEUE_PAUSE,
    QUEUE_RESUME,
    PIPELINE_PAUSE,
    PIPELINE_RESUME,
    RUN_RETRY,
    RUN_DISCARD,
    RUN_BUMP,
    QUEUE_RETRY_FAILED,
    BATCH_CANCEL,
    PIPELINE_ENQUEUE,
    PIPELINE_RUN_NOW,
    SONG_RECHECK,
    SONG_RERUN,
    SONG_UPDATE,
    PROPOSALS_ACCEPT,
    PROPOSALS_DISMISS,
    SONG_PROPOSAL_DELETE,
    SONG_DELETE,
    SONG_MERGE,
    SONG_REPORT_RESOLVE,
    SONG_REPORT_DISMISS,
    REGISTRATION_WAITLIST_SET,
    CONTENT_REPORT_RESOLVE,
    CONTENT_REPORT_DISMISS,
    PLAYLIST_HIDE,
    CHAT_MESSAGE_DELETE,
    ACCOUNT_SUSPEND,
    ACCOUNT_UNSUSPEND,
    ACCOUNT_CHAT_MUTE,
    ACCOUNT_CHAT_UNMUTE
}

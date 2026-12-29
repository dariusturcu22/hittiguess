import { AdminAuditLogDTOAction } from "@/hooks/models/adminAuditLogDTOAction";

const ACTION_LABELS: Record<AdminAuditLogDTOAction, string> = {
  [AdminAuditLogDTOAction.ADMISSION_SET]: "Set game admission",
  [AdminAuditLogDTOAction.CATALOG_SEEDING_ENQUEUE]: "Enqueue catalog seeding",
  [AdminAuditLogDTOAction.QUEUE_PAUSE]: "Pause stage queue",
  [AdminAuditLogDTOAction.QUEUE_RESUME]: "Resume stage queue",
  [AdminAuditLogDTOAction.PIPELINE_PAUSE]: "Pause pipeline",
  [AdminAuditLogDTOAction.PIPELINE_RESUME]: "Resume pipeline",
  [AdminAuditLogDTOAction.RUN_RETRY]: "Retry run",
  [AdminAuditLogDTOAction.RUN_DISCARD]: "Discard run",
  [AdminAuditLogDTOAction.RUN_BUMP]: "Bump run",
  [AdminAuditLogDTOAction.QUEUE_RETRY_FAILED]: "Retry failed runs",
  [AdminAuditLogDTOAction.BATCH_CANCEL]: "Cancel import batch",
  [AdminAuditLogDTOAction.PIPELINE_ENQUEUE]: "Enqueue pipeline",
  [AdminAuditLogDTOAction.PIPELINE_RUN_NOW]: "Run one video now",
  [AdminAuditLogDTOAction.SONG_RECHECK]: "Recheck songs",
  [AdminAuditLogDTOAction.SONG_RERUN]: "Rerun song pipeline",
  [AdminAuditLogDTOAction.SONG_UPDATE]: "Update song",
  [AdminAuditLogDTOAction.PROPOSALS_ACCEPT]: "Accept year proposals",
  [AdminAuditLogDTOAction.PROPOSALS_DISMISS]: "Dismiss year proposals",
  [AdminAuditLogDTOAction.SONG_PROPOSAL_DELETE]: "Delete song proposal",
  [AdminAuditLogDTOAction.SONG_DELETE]: "Delete song",
  [AdminAuditLogDTOAction.SONG_MERGE]: "Merge songs",
  [AdminAuditLogDTOAction.SONG_REPORT_RESOLVE]: "Resolve song report",
  [AdminAuditLogDTOAction.SONG_REPORT_DISMISS]: "Dismiss song report",
  [AdminAuditLogDTOAction.REGISTRATION_WAITLIST_SET]: "Set registration waitlist",
  [AdminAuditLogDTOAction.CONTENT_REPORT_RESOLVE]: "Mark content report handled",
  [AdminAuditLogDTOAction.CONTENT_REPORT_DISMISS]: "Dismiss content report",
  [AdminAuditLogDTOAction.PLAYLIST_HIDE]: "Hide playlist",
  [AdminAuditLogDTOAction.CHAT_MESSAGE_DELETE]: "Delete chat message",
  [AdminAuditLogDTOAction.ACCOUNT_SUSPEND]: "Suspend account",
  [AdminAuditLogDTOAction.ACCOUNT_UNSUSPEND]: "Lift account suspension",
  [AdminAuditLogDTOAction.ACCOUNT_CHAT_MUTE]: "Mute account chat",
  [AdminAuditLogDTOAction.ACCOUNT_CHAT_UNMUTE]: "Unmute account chat",
  [AdminAuditLogDTOAction.PLAYLIST_TAKEDOWN]: "Take down playlist",
  [AdminAuditLogDTOAction.PICTURES_TAKEDOWN]: "Remove profile pictures",
  [AdminAuditLogDTOAction.SONG_TAKEDOWN]: "Take down song",
  [AdminAuditLogDTOAction.TEST_ACCOUNT_MARK]: "Mark test account",
  [AdminAuditLogDTOAction.TEST_ACCOUNT_UNMARK]: "Unmark test account",
};

export function presentAuditAction(action: AdminAuditLogDTOAction): string {
  return ACTION_LABELS[action] ?? action;
}

export function presentAuditTarget(targetType?: string, targetId?: string): string {
  if (!targetType && !targetId) {
    return "";
  }
  if (targetType && targetId) {
    return `${targetType} ${targetId}`;
  }
  return targetType ?? targetId ?? "";
}

export function presentAuditTime(createdAt: string): string {
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) {
    return createdAt;
  }
  return parsed.toLocaleString();
}

package org.dariusturcu.backend.model.song;

// Origin of a pipeline backlog entry; ADMIN_RECHECK does not record who added the song.
public enum PendingImportOrigin {
    ADMIN_SEED,
    ADMIN_RECHECK,
    FAST_TIER_RECHECK,
    USER_ADD_RECHECK
}

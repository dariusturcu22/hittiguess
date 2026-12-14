package org.dariusturcu.backend.model.song;

// Origin of a catalog row: user submission, admin seed, unrecorded legacy row, or unknown.
public enum CatalogAddedByKind {
    USER,
    ADMIN_SEED,
    LEGACY,
    UNKNOWN
}

package org.dariusturcu.backend.model.playlist;

public enum PublicPlaylistFilter {
    ALL,
    SAVED,
    NOT_SAVED;

    public boolean includesSaved() {
        return this != NOT_SAVED;
    }

    public boolean includesUnsaved() {
        return this != SAVED;
    }
}

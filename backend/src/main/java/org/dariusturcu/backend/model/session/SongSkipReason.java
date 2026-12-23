package org.dariusturcu.backend.model.session;

// Why the DJ skipped the round's song. The label goes into the report the admins read.
public enum SongSkipReason {
    BROKEN_LINK("Broken link"),
    NOT_SUITABLE("Not suitable"),
    SONG_WAS_LEAKED("Song was leaked");

    private final String label;

    SongSkipReason(String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }
}

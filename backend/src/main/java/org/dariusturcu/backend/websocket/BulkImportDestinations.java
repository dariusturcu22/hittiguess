package org.dariusturcu.backend.websocket;

// Per-user STOMP queue for bulk-import progress events.
public final class BulkImportDestinations {

    private static final String BULK_IMPORT_PROGRESS_QUEUE = "/queue/bulk-import-progress";

    private BulkImportDestinations() {
    }

    public static String progressQueue() {
        return BULK_IMPORT_PROGRESS_QUEUE;
    }
}

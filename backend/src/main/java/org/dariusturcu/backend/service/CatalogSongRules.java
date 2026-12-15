package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.song.CatalogAddedByKind;
import org.dariusturcu.backend.model.song.CatalogPipeline;
import org.dariusturcu.backend.model.song.CatalogSongStatus;
import org.dariusturcu.backend.model.song.PendingImport;
import org.dariusturcu.backend.model.song.PendingImportOrigin;
import org.dariusturcu.backend.model.song.PendingImportStatus;
import org.dariusturcu.backend.model.song.VerificationStatus;

import java.util.Collection;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.Set;

/**
 * Derives admin catalog row status, pipeline, and added-by kind from verification status and
 * pipeline runs. The catalog SQL query mirrors the status rule for filtering and counts.
 */
public final class CatalogSongRules {

    private static final Set<PendingImportOrigin> RECHECK_ORIGINS =
            EnumSet.of(PendingImportOrigin.FAST_TIER_RECHECK, PendingImportOrigin.USER_ADD_RECHECK);

    private static final Set<PendingImportOrigin> FULL_PIPELINE_ORIGINS =
            EnumSet.of(PendingImportOrigin.ADMIN_SEED, PendingImportOrigin.ADMIN_RECHECK);

    private static final Comparator<PendingImport> ENQUEUE_ORDER = Comparator
            .comparing(PendingImport::getEnqueuedAt, Comparator.nullsFirst(Comparator.naturalOrder()))
            .thenComparing(PendingImport::getId, Comparator.nullsFirst(Comparator.naturalOrder()));

    private CatalogSongRules() {
    }

    public static boolean isAdditionEvidence(PendingImportOrigin origin) {
        return origin != PendingImportOrigin.ADMIN_RECHECK;
    }

    public static boolean isRecheck(PendingImportOrigin origin) {
        return RECHECK_ORIGINS.contains(origin);
    }

    public static PendingImportStatus activeQueueStatus(Collection<PendingImportStatus> queueStatuses) {
        if (queueStatuses.contains(PendingImportStatus.PROCESSING)) {
            return PendingImportStatus.PROCESSING;
        }
        if (queueStatuses.contains(PendingImportStatus.PENDING)) {
            return PendingImportStatus.PENDING;
        }
        return null;
    }

    public static CatalogSongStatus songStatus(VerificationStatus verificationStatus,
                                               PendingImportStatus activeQueueStatus) {
        if (activeQueueStatus == PendingImportStatus.PROCESSING) {
            return CatalogSongStatus.PROCESSING;
        }
        if (activeQueueStatus == PendingImportStatus.PENDING) {
            return CatalogSongStatus.IN_QUEUE;
        }
        return verificationStatus == VerificationStatus.VERIFIED
                ? CatalogSongStatus.VERIFIED
                : CatalogSongStatus.NEEDS_REVIEW;
    }

    public static CatalogSongStatus songStatusFromRuns(VerificationStatus verificationStatus,
            Collection<PendingImport> rows) {
        Set<PendingImportStatus> statuses = EnumSet.noneOf(PendingImportStatus.class);
        rows.forEach(row -> statuses.add(row.getStatus()));
        PendingImportStatus activeStatus = activeQueueStatus(statuses);
        boolean latestFailed = rows.stream().max(ENQUEUE_ORDER)
                .map(row -> row.getStatus() == PendingImportStatus.FAILED).orElse(false);
        return activeStatus == null && latestFailed
                ? CatalogSongStatus.ERROR : songStatus(verificationStatus, activeStatus);
    }

    public static CatalogSongStatus queueItemStatus(PendingImportStatus queueStatus) {
        return switch (queueStatus) {
            case PROCESSING -> CatalogSongStatus.PROCESSING;
            case PENDING -> CatalogSongStatus.IN_QUEUE;
            case DONE, FAILED -> CatalogSongStatus.ERROR;
        };
    }

    public static CatalogPipeline pipeline(boolean hasUnfinishedRecheck, boolean hasFinishedRecheck,
                                           PendingImportOrigin latestQueueOrigin, boolean hasPipelineRun) {
        if (hasUnfinishedRecheck) {
            return CatalogPipeline.FAST;
        }
        if (FULL_PIPELINE_ORIGINS.contains(latestQueueOrigin) || hasFinishedRecheck) {
            return CatalogPipeline.FULL;
        }
        return hasPipelineRun ? CatalogPipeline.UNKNOWN : CatalogPipeline.LEGACY;
    }

    public static CatalogPipeline pipeline(Collection<PendingImport> queueRows, boolean hasPipelineRun) {
        boolean hasUnfinishedRecheck = queueRows.stream()
                .anyMatch(queueRow -> isRecheck(queueRow.getOrigin()) && queueRow.getStatus() != PendingImportStatus.DONE);
        boolean hasFinishedRecheck = queueRows.stream()
                .anyMatch(queueRow -> isRecheck(queueRow.getOrigin()) && queueRow.getStatus() == PendingImportStatus.DONE);
        PendingImportOrigin latestQueueOrigin = queueRows.stream()
                .max(ENQUEUE_ORDER)
                .map(PendingImport::getOrigin)
                .orElse(null);
        return pipeline(hasUnfinishedRecheck, hasFinishedRecheck, latestQueueOrigin, hasPipelineRun);
    }

    public static CatalogAddedByKind addedByKind(String addedByUsername, boolean hasAdminSeedRow, boolean hasPipelineRun) {
        if (addedByUsername != null) {
            return CatalogAddedByKind.USER;
        }
        if (hasAdminSeedRow) {
            return CatalogAddedByKind.ADMIN_SEED;
        }
        return hasPipelineRun ? CatalogAddedByKind.UNKNOWN : CatalogAddedByKind.LEGACY;
    }
}

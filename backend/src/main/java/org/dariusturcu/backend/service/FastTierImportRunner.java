package org.dariusturcu.backend.service;

import lombok.extern.slf4j.Slf4j;
import org.dariusturcu.backend.model.ai.AiFastDateResponse;
import org.dariusturcu.backend.model.ai.AiIdentifiedSong;
import org.dariusturcu.backend.model.ai.AiIdentifyResponse;
import org.dariusturcu.backend.model.ai.AiResponse;
import org.dariusturcu.backend.model.ai.SongMetadataResponse;
import org.dariusturcu.backend.model.song.PendingImportOrigin;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.VerificationStatus;
import org.dariusturcu.backend.model.user.User;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.task.TaskExecutor;
import org.springframework.security.concurrent.DelegatingSecurityContextRunnable;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Semaphore;

/** Resolves new YouTube IDs in parallel via the fast tier, falling back to the full pipeline when undated. */
@Slf4j
@Service
public class FastTierImportRunner {

    private static final String SUCCESS_STATUS = "SUCCESS";
    private static final int FULL_PIPELINE_FALLBACK_CONCURRENCY = 1;
    private static final String FAST_TIER_REASONING =
            "Provisional fast-tier answer from one source, queued for the patient pipeline to recheck.";

    public interface Listener {
        default void identifying(String youtubeId) {
        }

        default void dating(String youtubeId) {
        }

        void resolved(String youtubeId, Song song);

        void unresolved(String youtubeId);
    }

    private final SongMetadataService songMetadataService;
    private final SongCatalogService songCatalogService;
    private final CatalogSeedingService catalogSeedingService;
    private final TaskExecutor identifyExecutor;
    private final TaskExecutor datingExecutor;
    // Serializes full-pipeline fallbacks to stay under its 30/min endpoint cap.
    private final Semaphore fullPipelineFallbackPermit = new Semaphore(FULL_PIPELINE_FALLBACK_CONCURRENCY, true);

    public FastTierImportRunner(
            SongMetadataService songMetadataService,
            SongCatalogService songCatalogService,
            CatalogSeedingService catalogSeedingService,
            @Qualifier("fastTierIdentifyExecutor") TaskExecutor identifyExecutor,
            @Qualifier("fastTierDatingExecutor") TaskExecutor datingExecutor) {
        this.songMetadataService = songMetadataService;
        this.songCatalogService = songCatalogService;
        this.catalogSeedingService = catalogSeedingService;
        this.identifyExecutor = identifyExecutor;
        this.datingExecutor = datingExecutor;
    }

    // Propagates caller SecurityContext to worker threads because listeners may act as the user.
    public void resolveAll(List<String> youtubeIds, User addedBy, Listener listener) {
        if (youtubeIds.isEmpty()) {
            return;
        }
        SecurityContext callerContext = SecurityContextHolder.getContext();
        CountDownLatch settledSongs = new CountDownLatch(youtubeIds.size());
        try {
            for (String youtubeId : youtubeIds) {
                identifyExecutor.execute(new DelegatingSecurityContextRunnable(
                        () -> identifyThenDate(youtubeId, addedBy, listener, settledSongs, callerContext), callerContext));
            }
            settledSongs.await();
        } catch (InterruptedException interruption) {
            Thread.currentThread().interrupt();
            log.warn("Fast-tier import interrupted with {} songs unsettled", settledSongs.getCount());
        }
    }

    private void identifyThenDate(String youtubeId, User addedBy, Listener listener, CountDownLatch settledSongs,
                                  SecurityContext callerContext) {
        boolean handedToDating = false;
        try {
            listener.identifying(youtubeId);
            Optional<AiIdentifyResponse> identifyResponse = songMetadataService.identifyByYoutubeId(youtubeId);
            if (identifyResponse.isEmpty() || !SUCCESS_STATUS.equals(identifyResponse.get().status())) {
                listener.unresolved(youtubeId);
                return;
            }
            AiIdentifyResponse identified = identifyResponse.get();
            if (identified.duplicate() != null) {
                listener.resolved(youtubeId, songCatalogService.persist(
                        youtubeId, SongMetadataService.toSongMetadataResponse(identified.duplicate()), addedBy));
                return;
            }
            if (identified.identified() == null) {
                listener.unresolved(youtubeId);
                return;
            }
            listener.dating(youtubeId);
            datingExecutor.execute(new DelegatingSecurityContextRunnable(
                    () -> date(youtubeId, identified.identified(), addedBy, listener, settledSongs), callerContext));
            handedToDating = true;
        } catch (RuntimeException failure) {
            log.warn("Fast-tier identify failed for {}", youtubeId, failure);
            listener.unresolved(youtubeId);
        } finally {
            if (!handedToDating) {
                settledSongs.countDown();
            }
        }
    }

    private Optional<Song> resolveThroughFullPipeline(String youtubeId, User addedBy) {
        fullPipelineFallbackPermit.acquireUninterruptibly();
        try {
            AiResponse aiResponse = songMetadataService.resolveByYoutubeId(youtubeId);
            if (!SUCCESS_STATUS.equals(aiResponse.status()) || aiResponse.content() == null) {
                return Optional.empty();
            }
            return Optional.of(songCatalogService.persist(youtubeId, aiResponse.content(), addedBy));
        } finally {
            fullPipelineFallbackPermit.release();
        }
    }

    // Saves the identified title, artists and color with the provisional year, left UNVERIFIED
    // until the patient recheck runs.
    private Song persistFastTierAnswer(String youtubeId, AiIdentifiedSong identified, AiFastDateResponse fastDate, User addedBy) {
        SongMetadataResponse metadata = new SongMetadataResponse(
                identified.title(),
                identified.mainArtists(),
                identified.featuredArtists(),
                fastDate.releaseYear(),
                identified.color(),
                fastDate.confidence(),
                fastDate.source(),
                FAST_TIER_REASONING,
                VerificationStatus.UNVERIFIED.name(),
                null,
                identified.durationSeconds(), null);
        return songCatalogService.persist(youtubeId, metadata, addedBy);
    }

    private void date(String youtubeId, AiIdentifiedSong identified, User addedBy, Listener listener,
                      CountDownLatch settledSongs) {
        try {
            Optional<AiFastDateResponse> fastDate = songMetadataService.dateFast(identified.title(), identified.mainArtists());
            if (fastDate.isPresent() && fastDate.get().releaseYear() != null) {
                Song song = persistFastTierAnswer(youtubeId, identified, fastDate.get(), addedBy);
                catalogSeedingService.enqueuePatientRecheck(youtubeId, PendingImportOrigin.FAST_TIER_RECHECK, song.getReleaseYear());
                listener.resolved(youtubeId, song);
                return;
            }
            Optional<Song> patientSong = resolveThroughFullPipeline(youtubeId, addedBy);
            if (patientSong.isPresent()) {
                listener.resolved(youtubeId, patientSong.get());
            } else {
                listener.unresolved(youtubeId);
            }
        } catch (RuntimeException failure) {
            log.warn("Fast-tier year lookup failed for {}", youtubeId, failure);
            listener.unresolved(youtubeId);
        } finally {
            settledSongs.countDown();
        }
    }
}

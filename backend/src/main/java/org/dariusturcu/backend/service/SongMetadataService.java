package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.dariusturcu.backend.exception.RateLimitExceededException;
import org.dariusturcu.backend.model.ai.AiFastDateResponse;
import org.dariusturcu.backend.model.ai.AiIdentifyResponse;
import org.dariusturcu.backend.model.ai.AiMetadataContent;
import org.dariusturcu.backend.model.ai.AiResponse;
import org.dariusturcu.backend.model.ai.AiServiceResolveResponse;
import org.dariusturcu.backend.model.ai.FastDateRequest;
import org.dariusturcu.backend.model.ai.MetadataResolveRequest;
import org.dariusturcu.backend.model.ai.SongMetadataResponse;
import org.dariusturcu.backend.model.song.VerificationStatus;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.security.util.SecurityUtils;
import org.dariusturcu.backend.util.RequestPacer;
import org.dariusturcu.backend.util.YoutubeLinkParser;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Service
@RequiredArgsConstructor
public class SongMetadataService {
    private static final String YOUTUBE_WATCH_URL_PREFIX = "https://www.youtube.com/watch?v=";
    private static final Duration PREVIEW_CACHE_TTL = Duration.ofMinutes(10);
    private static final String IDENTIFY_PATH = "/metadata/identify";
    private static final String FAST_DATE_PATH = "/metadata/date-fast";
    // Matches the AI service's fast-tier rate cap to avoid 429 responses.
    private static final int AI_FAST_TIER_REQUESTS_PER_MINUTE = 1200;
    private static final Duration AI_FAST_TIER_REQUEST_INTERVAL =
            Duration.ofMinutes(1).dividedBy(AI_FAST_TIER_REQUESTS_PER_MINUTE);

    private final RestClient aiServiceRestClient;
    private final SongCatalogService songCatalogService;
    private final ImportQuotaService importQuotaService;

    // Caps interactive requests at one in-flight per user.
    private final Set<Long> usersWithRequestInFlight = ConcurrentHashMap.newKeySet();
    private final ConcurrentHashMap<PreviewCacheKey, CachedPreview> previewMetadataByKey = new ConcurrentHashMap<>();
    private final RequestPacer fastTierRequestPacer = new RequestPacer(AI_FAST_TIER_REQUEST_INTERVAL);

    private static final String SUCCESS_STATUS = "SUCCESS";
    private static final String REJECTED_STATUS = "REJECTED";
    private static final String ERROR_STATUS = "ERROR";

    public AiResponse fetchMetadata(String youtubeUrl) {
        if (youtubeUrl == null || youtubeUrl.isBlank()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "YouTube URL or ID is required");
        }
        Optional<String> parsedVideoId = YoutubeLinkParser.parseVideoId(youtubeUrl);
        if (parsedVideoId.isEmpty()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Invalid YouTube video URL or ID");
        }
        String youtubeId = parsedVideoId.get();
        songCatalogService.requireNotBlocked(youtubeId);
        Long userId = SecurityUtils.getCurrentUserId();
        if (!usersWithRequestInFlight.add(userId)) {
            throw new RateLimitExceededException("A metadata request is already in progress");
        }

        try {
            importQuotaService.reserveSongLookup(userId);
            String canonicalWatchUrl = YoutubeLinkParser.buildWatchUrl(youtubeId);
            AiResponse response = resolve(canonicalWatchUrl);

            persistVerifiedResult(youtubeId, response, SecurityUtils.getCurrentUser());
            if (SUCCESS_STATUS.equals(response.status()) && response.content() != null) {
                previewMetadataByKey.put(new PreviewCacheKey(userId, youtubeId), new CachedPreview(response, Instant.now()));
            }
            return response;
        } finally {
            usersWithRequestInFlight.remove(userId);
        }
    }

    public AiResponse resolveByYoutubeId(String youtubeId) {
        AiResponse response = resolve(YOUTUBE_WATCH_URL_PREFIX + youtubeId);
        persistVerifiedResult(youtubeId, response, null);
        return response;
    }

    private void persistVerifiedResult(String youtubeId, AiResponse response, User addedBy) {
        if (SUCCESS_STATUS.equals(response.status()) && response.content() != null
                && VerificationStatus.VERIFIED.name().equals(response.content().verificationStatus())) {
            songCatalogService.persist(youtubeId, response.content(), addedBy);
        }
    }

    public Optional<AiIdentifyResponse> identifyByYoutubeId(String youtubeId) {
        return postToFastTier(IDENTIFY_PATH, new MetadataResolveRequest(YOUTUBE_WATCH_URL_PREFIX + youtubeId), AiIdentifyResponse.class);
    }

    public Optional<AiFastDateResponse> dateFast(String title, List<String> mainArtists) {
        return postToFastTier(FAST_DATE_PATH, new FastDateRequest(title, mainArtists), AiFastDateResponse.class);
    }

    private <ResponseType> Optional<ResponseType> postToFastTier(String path, Object request, Class<ResponseType> responseType) {
        try {
            fastTierRequestPacer.awaitSlot();
            return Optional.ofNullable(aiServiceRestClient.post()
                    .uri(path)
                    .body(request)
                    .retrieve()
                    .body(responseType));
        } catch (InterruptedException interruption) {
            Thread.currentThread().interrupt();
            return Optional.empty();
        } catch (Exception aiServiceCallFailure) {
            log.warn("AI microservice call to {} failed: {}", path, aiServiceCallFailure.getMessage());
            return Optional.empty();
        }
    }

    public Optional<AiResponse> findCachedPreview(String youtubeId) {
        PreviewCacheKey cacheKey = new PreviewCacheKey(SecurityUtils.getCurrentUserId(), youtubeId);
        CachedPreview cachedPreview = previewMetadataByKey.get(cacheKey);
        if (cachedPreview == null) {
            return Optional.empty();
        }
        if (cachedPreview.createdAt().plus(PREVIEW_CACHE_TTL).isAfter(Instant.now())) {
            return Optional.of(cachedPreview.response());
        }
        previewMetadataByKey.remove(cacheKey, cachedPreview);
        return Optional.empty();
    }

    private AiResponse resolve(String youtubeUrl) {
        long startTime = System.currentTimeMillis();

        try {
            AiServiceResolveResponse response = aiServiceRestClient.post()
                    .uri("/metadata/resolve")
                    .body(new MetadataResolveRequest(youtubeUrl))
                    .retrieve()
                    .body(AiServiceResolveResponse.class);

            long duration = System.currentTimeMillis() - startTime;

            if (response == null) {
                return new AiResponse(null, null, duration, LocalDateTime.now(), ERROR_STATUS, null, null);
            }

            if (REJECTED_STATUS.equals(response.status())) {
                return new AiResponse(null, response.model(), duration, LocalDateTime.now(),
                        REJECTED_STATUS, response.rejectionReason(), response.rejectionDetail());
            }

            if (!SUCCESS_STATUS.equals(response.status())) {
                return new AiResponse(null, response.model(), duration, LocalDateTime.now(), ERROR_STATUS, null, null);
            }

            return new AiResponse(toSongMetadataResponse(response.content()), response.model(), duration, LocalDateTime.now(), SUCCESS_STATUS, null, null);
        } catch (Exception aiServiceCallFailure) {
            log.warn("AI microservice call failed: {}", aiServiceCallFailure.getMessage());
            return new AiResponse(null, null, System.currentTimeMillis() - startTime, LocalDateTime.now(), ERROR_STATUS, null, null);
        }
    }

    // AiMetadataContent uses snake_case from the AI service; SongMetadataResponse uses camelCase for the frontend.
    static SongMetadataResponse toSongMetadataResponse(AiMetadataContent content) {
        if (content == null) {
            return null;
        }
        return new SongMetadataResponse(
                content.title(),
                content.mainArtists(),
                content.featuredArtists(),
                content.releaseYear(),
                content.color(),
                content.confidence(),
                content.source(),
                content.reasoning(),
                content.verificationStatus(),
                content.sitelinksCount(),
                content.durationSeconds(),
                content.canonicalSongId()
        );
    }

    private record PreviewCacheKey(Long userId, String youtubeId) {
    }

    private record CachedPreview(AiResponse response, Instant createdAt) {
    }
}

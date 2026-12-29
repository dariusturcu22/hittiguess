package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.dariusturcu.backend.model.ai.VideoInfoItem;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.playlist.PlaylistImportJob;
import org.dariusturcu.backend.model.playlist.PlaylistImportJobDTO;
import org.dariusturcu.backend.model.playlist.PlaylistImportJobItem;
import org.dariusturcu.backend.model.playlist.PlaylistImportJobItemDTO;
import org.dariusturcu.backend.model.playlist.PlaylistImportJobItemStatus;
import org.dariusturcu.backend.model.playlist.PlaylistImportJobStatus;
import org.dariusturcu.backend.model.playlist.StartPlaylistImportRequest;
import org.dariusturcu.backend.model.song.BulkImportRequest;
import org.dariusturcu.backend.model.song.BulkImportResultDTO;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.YoutubeIdLookupResult;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.PlaylistImportJobItemRepository;
import org.dariusturcu.backend.repository.PlaylistImportJobRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.dariusturcu.backend.security.util.SecurityUtils;
import org.dariusturcu.backend.util.SongArtistFormatter;
import org.dariusturcu.backend.util.YoutubeLinkParser;
import org.dariusturcu.backend.websocket.BulkImportProgressEvent;
import org.dariusturcu.backend.websocket.BulkImportProgressOutcome;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.core.task.TaskExecutor;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * The one intake for submitted YouTube IDs and playlist links. Known songs are reused, new ones
 * resolve through the fast tier, and both join a target playlist when one is given. A submission
 * runs either on the calling thread or as a background playlist import job.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SongImportIntake {

    private final PlaylistImportJobRepository jobRepository;
    private final PlaylistImportJobItemRepository itemRepository;
    private final PlaylistRepository playlistRepository;
    private final SongRepository songRepository;
    private final UserRepository userRepository;
    private final PlaylistAccessService playlistAccessService;
    private final YoutubeIdLookupService youtubeIdLookupService;
    private final FastTierImportRunner fastTierImportRunner;
    private final PlaylistExpansionService playlistExpansionService;
    private final PlaylistImportService playlistImportService;
    private final ImportQuotaService importQuotaService;
    private final ApplicationEventPublisher applicationEventPublisher;
    @Qualifier("importJobExecutor")
    private final TaskExecutor importJobExecutor;

    private record Submission(List<String> youtubeIds, YoutubeIdLookupResult lookupResult) {
    }

    /** Resolves on the calling thread and links into the target playlist once every song settled. */
    public BulkImportResultDTO importImmediately(BulkImportRequest request) {
        User currentUser = SecurityUtils.getCurrentUser();
        String submittingUsername = currentUser.getUsername();
        if (request.targetPlaylistId() != null) {
            playlistImportService.requireWritableTarget(request.targetPlaylistId());
        }
        Submission submission = admit(request.playlistLink(), request.videoIdsOrLinks(), currentUser);
        YoutubeIdLookupResult lookupResult = submission.lookupResult();

        for (String alreadyKnownId : lookupResult.knownYoutubeIds()) {
            publishProgress(submittingUsername, request.importJobId(), alreadyKnownId, BulkImportProgressOutcome.ALREADY_KNOWN);
        }

        Map<String, Long> resolvedSongIds = new ConcurrentHashMap<>();
        Set<String> unresolvedIds = ConcurrentHashMap.newKeySet();
        fastTierImportRunner.resolveAll(List.copyOf(lookupResult.unknownYoutubeIds()), currentUser, new FastTierImportRunner.Listener() {
            @Override
            public void resolved(String youtubeId, Song song) {
                resolvedSongIds.put(youtubeId, song.getId());
                publishProgress(submittingUsername, request.importJobId(), youtubeId, BulkImportProgressOutcome.RESOLVED);
            }

            @Override
            public void unresolved(String youtubeId) {
                unresolvedIds.add(youtubeId);
                publishProgress(submittingUsername, request.importJobId(), youtubeId, BulkImportProgressOutcome.UNRESOLVED);
            }
        });

        if (request.targetPlaylistId() != null) {
            List<Long> songIdsToLink = new ArrayList<>(
                    youtubeIdLookupService.resolveCanonicalSongIds(lookupResult.knownYoutubeIds()).values());
            songIdsToLink.addAll(resolvedSongIds.values());
            playlistImportService.addResolvedSongIds(request.targetPlaylistId(), songIdsToLink);
        }

        return new BulkImportResultDTO(lookupResult.knownYoutubeIds(),
                orderedAsSubmitted(resolvedSongIds.keySet(), lookupResult),
                orderedAsSubmitted(unresolvedIds, lookupResult));
    }

    /** Stores a playlist import job and runs it off the calling thread. */
    @Transactional
    public String startImport(Long playlistId, StartPlaylistImportRequest request) {
        User currentUser = SecurityUtils.getCurrentUser();
        Playlist playlist = findPlaylist(playlistId);
        playlistAccessService.requireWrite(playlist, currentUser);

        Submission submission = admit(request.playlistLink(), request.videoIdsOrLinks(), currentUser);
        Map<String, VideoInfoItem> videoInfoByYoutubeId = playlistExpansionService.fetchVideoInfo(submission.youtubeIds());

        PlaylistImportJob job = new PlaylistImportJob();
        String jobId = UUID.randomUUID().toString();
        job.setId(jobId);
        job.setPlaylist(playlist);
        job.setSubmittedByUsername(currentUser.getUsername());
        job.setStatus(PlaylistImportJobStatus.RUNNING);
        job.setCreatedAt(Instant.now());
        jobRepository.save(job);

        for (String youtubeId : submission.youtubeIds()) {
            PlaylistImportJobItem item = new PlaylistImportJobItem();
            item.setJob(job);
            item.setYoutubeId(youtubeId);
            item.setStatus(PlaylistImportJobItemStatus.PENDING);
            VideoInfoItem videoInfo = videoInfoByYoutubeId.get(youtubeId);
            if (videoInfo != null) {
                item.setRawTitle(videoInfo.title());
                item.setRawChannelTitle(videoInfo.channelTitle());
            }
            itemRepository.save(item);
        }

        Long submittingUserId = currentUser.getId();
        String submittingUsername = currentUser.getUsername();
        importJobExecutor.execute(() -> runImport(jobId, playlistId, submittingUserId, submittingUsername));
        return jobId;
    }

    // Check read access before querying jobs so unauthorized callers see a consistent refusal.
    @Transactional(readOnly = true)
    public Optional<PlaylistImportJobDTO> findActiveImport(Long playlistId) {
        playlistAccessService.requireRead(findPlaylist(playlistId), SecurityUtils.getCurrentUser());
        List<PlaylistImportJob> runningJobs =
                jobRepository.findByPlaylistIdAndStatusOrderByCreatedAtDesc(playlistId, PlaylistImportJobStatus.RUNNING);
        return runningJobs.stream().findFirst().map(this::toDTO);
    }

    @Transactional(readOnly = true)
    public PlaylistImportJobDTO findImport(Long playlistId, String importJobId) {
        PlaylistImportJob job = jobRepository.findById(importJobId)
                .filter(candidate -> candidate.getPlaylist().getId().equals(playlistId))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Import job not found"));
        playlistAccessService.requireRead(job.getPlaylist(), SecurityUtils.getCurrentUser());
        return toDTO(job);
    }

    private Submission admit(String playlistLink, List<String> videoIdsOrLinks, User submitter) {
        List<String> parsedYoutubeIds = YoutubeLinkParser.parseAllVideoIds(
                videoIdsOrLinks == null ? List.of() : videoIdsOrLinks);
        importQuotaService.requireWithinImportSize(parsedYoutubeIds.size());
        List<String> mergedYoutubeIds = playlistExpansionService.expandAndMerge(playlistLink, parsedYoutubeIds);
        importQuotaService.requireWithinImportSize(mergedYoutubeIds.size());
        YoutubeIdLookupResult lookupResult = youtubeIdLookupService.partitionKnownAndUnknown(mergedYoutubeIds);
        importQuotaService.reserveNewSongResolutions(submitter.getId(), lookupResult.unknownYoutubeIds().size());
        return new Submission(mergedYoutubeIds, lookupResult);
    }

    void runImport(String jobId, Long playlistId, Long submittingUserId, String submittingUsername) {
        User submittingUser = userRepository.findById(submittingUserId).orElse(null);
        if (submittingUser == null) {
            finishJob(jobId, PlaylistImportJobStatus.FAILED);
            return;
        }
        UserPrincipal principal = new UserPrincipal(submittingUser);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
        try {
            Map<String, Long> itemIdsByYoutubeId = itemRepository.findByJobIdOrderByIdAsc(jobId).stream()
                    .collect(Collectors.toMap(PlaylistImportJobItem::getYoutubeId, PlaylistImportJobItem::getId,
                            (firstItemId, repeatedItemId) -> firstItemId, LinkedHashMap::new));

            YoutubeIdLookupResult lookupResult = youtubeIdLookupService.partitionKnownAndUnknown(itemIdsByYoutubeId.keySet());
            Map<String, Long> knownSongIds = youtubeIdLookupService.resolveCanonicalSongIds(lookupResult.knownYoutubeIds());
            for (Map.Entry<String, Long> knownSong : knownSongIds.entrySet()) {
                updateItem(itemIdsByYoutubeId.get(knownSong.getKey()), PlaylistImportJobItemStatus.ALREADY_KNOWN, knownSong.getValue());
                publishProgress(submittingUsername, jobId, knownSong.getKey(), BulkImportProgressOutcome.ALREADY_KNOWN);
            }
            playlistImportService.addResolvedSongIds(playlistId, List.copyOf(knownSongIds.values()));

            List<String> newYoutubeIds = itemIdsByYoutubeId.keySet().stream()
                    .filter(youtubeId -> !knownSongIds.containsKey(youtubeId))
                    .toList();
            fastTierImportRunner.resolveAll(newYoutubeIds, submittingUser, new FastTierImportRunner.Listener() {
                @Override
                public void identifying(String youtubeId) {
                    updateItem(itemIdsByYoutubeId.get(youtubeId), PlaylistImportJobItemStatus.IDENTIFYING, null);
                }

                @Override
                public void dating(String youtubeId) {
                    updateItem(itemIdsByYoutubeId.get(youtubeId), PlaylistImportJobItemStatus.DATING, null);
                }

                @Override
                public void resolved(String youtubeId, Song song) {
                    playlistImportService.addResolvedSongIds(playlistId, List.of(song.getId()));
                    updateItem(itemIdsByYoutubeId.get(youtubeId), PlaylistImportJobItemStatus.RESOLVED, song.getId());
                    publishProgress(submittingUsername, jobId, youtubeId, BulkImportProgressOutcome.RESOLVED);
                }

                @Override
                public void unresolved(String youtubeId) {
                    updateItem(itemIdsByYoutubeId.get(youtubeId), PlaylistImportJobItemStatus.UNRESOLVED, null);
                    publishProgress(submittingUsername, jobId, youtubeId, BulkImportProgressOutcome.UNRESOLVED);
                }
            });
            finishJob(jobId, PlaylistImportJobStatus.DONE);
        } catch (RuntimeException failure) {
            log.warn("Background playlist import {} failed", jobId, failure);
            finishJob(jobId, PlaylistImportJobStatus.FAILED);
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    private Playlist findPlaylist(Long playlistId) {
        return playlistRepository.findById(playlistId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Playlist not found"));
    }

    // Re-read the item row per worker update to avoid stale state across threads.
    private void updateItem(Long itemId, PlaylistImportJobItemStatus status, Long songId) {
        itemRepository.findById(itemId).ifPresent(item -> {
            item.setStatus(status);
            if (songId != null) {
                item.setSongId(songId);
            }
            itemRepository.save(item);
        });
    }

    private void finishJob(String jobId, PlaylistImportJobStatus status) {
        jobRepository.findById(jobId).ifPresent(job -> {
            job.setStatus(status);
            job.setCompletedAt(Instant.now());
            jobRepository.save(job);
        });
    }

    private PlaylistImportJobDTO toDTO(PlaylistImportJob job) {
        List<PlaylistImportJobItem> jobItems = itemRepository.findByJobIdOrderByIdAsc(job.getId());
        List<Long> resolvedSongIds = jobItems.stream()
                .map(PlaylistImportJobItem::getSongId)
                .filter(Objects::nonNull)
                .toList();
        Map<Long, Song> songsById = songRepository.findAllById(resolvedSongIds).stream()
                .collect(Collectors.toMap(Song::getId, Function.identity()));

        List<PlaylistImportJobItemDTO> items = jobItems.stream()
                .map(item -> {
                    Song resolvedSong = item.getSongId() == null ? null : songsById.get(item.getSongId());
                    return new PlaylistImportJobItemDTO(
                            item.getYoutubeId(),
                            item.getStatus(),
                            item.getSongId(),
                            item.getRawTitle(),
                            item.getRawChannelTitle(),
                            resolvedSong == null ? null : resolvedSong.getTitle(),
                            resolvedSong == null ? null : SongArtistFormatter.formatCredit(resolvedSong),
                            resolvedSong == null ? null : resolvedSong.getKnownReleaseYear(),
                            resolvedSong == null ? null : resolvedSong.getColor());
                })
                .toList();
        return new PlaylistImportJobDTO(
                job.getId(),
                job.getPlaylist().getId(),
                job.getStatus(),
                job.getCreatedAt(),
                job.getCompletedAt(),
                items);
    }

    private Set<String> orderedAsSubmitted(Set<String> youtubeIds, YoutubeIdLookupResult lookupResult) {
        Set<String> ordered = new LinkedHashSet<>();
        lookupResult.unknownYoutubeIds().stream().filter(youtubeIds::contains).forEach(ordered::add);
        return ordered;
    }

    private void publishProgress(String username, String importJobId, String youtubeId, BulkImportProgressOutcome outcome) {
        applicationEventPublisher.publishEvent(new BulkImportProgressEvent(username, importJobId, youtubeId, outcome));
    }
}

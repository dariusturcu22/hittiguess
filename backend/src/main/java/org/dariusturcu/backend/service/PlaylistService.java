package org.dariusturcu.backend.service;

import org.dariusturcu.backend.analytics.AnalyticsEventType;
import org.dariusturcu.backend.analytics.UsageEvent;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.exception.ResourceType;
import org.dariusturcu.backend.model.mapper.PlaylistMapper;
import org.dariusturcu.backend.model.mapper.SongMapper;
import org.dariusturcu.backend.model.playlist.JoinPlaylistRequest;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.playlist.PlaylistBan;
import org.dariusturcu.backend.model.playlist.PlaylistDetailDTO;
import org.dariusturcu.backend.model.playlist.PlaylistInvitePreviewDTO;
import org.dariusturcu.backend.model.playlist.PlaylistMemberDTO;
import org.dariusturcu.backend.model.playlist.PlaylistMembership;
import org.dariusturcu.backend.model.playlist.PlaylistSongPageDTO;
import org.dariusturcu.backend.model.playlist.PlaylistSummaryDTO;
import org.dariusturcu.backend.model.playlist.PublicPlaylistFilter;
import org.dariusturcu.backend.model.playlist.PublicPlaylistPageDTO;
import org.dariusturcu.backend.model.playlist.PublicPlaylistSummaryDTO;
import org.dariusturcu.backend.model.playlist.SavedPlaylist;
import org.dariusturcu.backend.model.playlist.UpdateMembershipGrantsRequest;
import org.dariusturcu.backend.model.playlist.UpdatePlaylistRequest;
import org.dariusturcu.backend.model.song.CreateSongRequest;
import org.dariusturcu.backend.model.song.PendingImportOrigin;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.SongDTO;
import org.dariusturcu.backend.model.song.UpdateSongRequest;
import org.dariusturcu.backend.model.song.VerificationStatus;
import org.dariusturcu.backend.model.ai.AiResponse;
import org.dariusturcu.backend.model.ai.SongMetadataResponse;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.PlaylistBanRepository;
import org.dariusturcu.backend.repository.PlaylistMembershipRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.SavedPlaylistRepository;

import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.security.util.SecurityUtils;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.Set;

@Service
@Transactional
public class PlaylistService {

    private static final String MAIN_ARTIST_MATCH_SEPARATOR = " & ";
    private static final int MAXIMUM_PAGE_SIZE = 100;
    private static final String NEW_PLAYLIST_NAME = "New playlist";
    private static final String NEW_PLAYLIST_COLOR = "cba6f7";

    private final PlaylistRepository playlistRepository;
    private final SongRepository songRepository;
    private final PlaylistMapper playlistMapper;
    private final SongMapper songMapper;
    private final PlaylistAccessService playlistAccessService;
    private final PlaylistMembershipRepository playlistMembershipRepository;
    private final PlaylistBanRepository playlistBanRepository;
    private final SavedPlaylistRepository savedPlaylistRepository;
    private final PlaylistRemovalService playlistRemovalService;
    private final CatalogSeedingService catalogSeedingService;
    private final SongMetadataService songMetadataService;
    private final SongCatalogService songCatalogService;
    private final ImportQuotaService importQuotaService;
    private final InviteCodeGenerator inviteCodeGenerator;
    private final ApplicationEventPublisher eventPublisher;

    public PlaylistService(
            PlaylistRepository playlistRepository,
            SongRepository songRepository,
            PlaylistMapper playlistMapper,
            SongMapper songMapper,
            PlaylistAccessService playlistAccessService,
            PlaylistMembershipRepository playlistMembershipRepository,
            PlaylistBanRepository playlistBanRepository,
            SavedPlaylistRepository savedPlaylistRepository,
            PlaylistRemovalService playlistRemovalService,
            CatalogSeedingService catalogSeedingService,
            SongMetadataService songMetadataService,
            SongCatalogService songCatalogService,
            ImportQuotaService importQuotaService,
            InviteCodeGenerator inviteCodeGenerator,
            ApplicationEventPublisher eventPublisher) {
        this.playlistRepository = playlistRepository;
        this.songRepository = songRepository;
        this.playlistMapper = playlistMapper;
        this.songMapper = songMapper;
        this.playlistAccessService = playlistAccessService;
        this.playlistMembershipRepository = playlistMembershipRepository;
        this.playlistBanRepository = playlistBanRepository;
        this.savedPlaylistRepository = savedPlaylistRepository;
        this.playlistRemovalService = playlistRemovalService;
        this.catalogSeedingService = catalogSeedingService;
        this.songMetadataService = songMetadataService;
        this.songCatalogService = songCatalogService;
        this.importQuotaService = importQuotaService;
        this.inviteCodeGenerator = inviteCodeGenerator;
        this.eventPublisher = eventPublisher;
    }

    // Only unverified or manual songs can be edited directly; higher trust tiers require a report.
    private static final Set<VerificationStatus> EDITABLE_VERIFICATION_STATUSES =
            Set.of(VerificationStatus.UNVERIFIED, VerificationStatus.MANUAL_ENTRY);

    private Playlist findPlaylist(Long playlistId) {
        return playlistRepository.findById(playlistId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.PLAYLIST, playlistId));
    }

    private Playlist findPlaylistByInviteCode(String inviteCode) {
        return playlistRepository.findPlaylistByInviteCode(inviteCode)
                .orElseThrow(() -> new ResourceNotFoundException("Invite code {" + inviteCode + "} not found"));
    }

    private Song findSong(Long songId) {
        return songRepository.findById(songId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.SONG, songId));
    }

    private PlaylistMembership findMembership(Long playlistId, Long userId) {
        return playlistMembershipRepository.findByPlaylistIdAndUserId(playlistId, userId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.PLAYLIST_MEMBER, userId));
    }

    private void checkSongBelongsToPlaylist(Song song, Long playlistId) {
        if (!songRepository.existsByIdAndPlaylistsId(song.getId(), playlistId)) {
            throw new ResourceNotFoundException(ResourceType.SONG_NOT_IN_PLAYLIST, song.getId(), playlistId);
        }
    }

    private void checkSongEditable(Song song) {
        if (!EDITABLE_VERIFICATION_STATUSES.contains(song.getVerificationStatus())) {
            throw new AccessDeniedException("This song has been verified and can no longer be edited directly");
        }
    }

    private void checkEditorCanWriteEveryPlaylistWithSong(Song song) {
        User editor = SecurityUtils.getCurrentUser();
        boolean canWriteEveryPlaylist = song.getPlaylists().stream()
                .allMatch(playlistWithSong -> playlistAccessService.canWrite(playlistWithSong, editor));
        if (!canWriteEveryPlaylist) {
            throw new ConflictException(
                    "This song is also in playlists you can't edit. Report a correction instead so it can be reviewed.");
        }
    }

    private void checkTargetIsNotOwner(Playlist playlist, Long targetUserId, String action) {
        if (playlist.getOwner().getId().equals(targetUserId)) {
            throw new ConflictException("The playlist owner can't " + action);
        }
    }

    public PlaylistDetailDTO createPlaylist() {
        User user = SecurityUtils.getCurrentUser();

        Playlist playlist = new Playlist();
        playlist.setName(NEW_PLAYLIST_NAME);
        playlist.setColor(NEW_PLAYLIST_COLOR);
        playlist.setInviteCode(inviteCodeGenerator.playlistInviteCode(playlistRepository::existsByInviteCode));
        playlist.setOwner(user);

        PlaylistMembership ownerMembership = new PlaylistMembership();
        ownerMembership.setUser(user);
        ownerMembership.setCanRead(true);
        ownerMembership.setCanWrite(true);
        ownerMembership.setCanDelete(true);
        ownerMembership.setDisplayName(user.getUsername());
        ownerMembership.setAvatarUrl(user.getPictureUrl());
        ownerMembership.setJoinedAt(Instant.now());
        playlist.addMembership(ownerMembership);

        Playlist savedPlaylist = playlistRepository.save(playlist);
        eventPublisher.publishEvent(UsageEvent.of(AnalyticsEventType.PLAYLIST_CREATED));

        return playlistMapper.toDetailDTO(savedPlaylist);
    }

    @Transactional(readOnly = true)
    public List<PlaylistSummaryDTO> getUserPlaylists() {
        return getPlaylistSummaries(SecurityUtils.getCurrentUser().getId());
    }

    @Transactional(readOnly = true)
    public List<PlaylistSummaryDTO> getPlaylistSummaries(Long userId) {
        List<Playlist> playlists = playlistMembershipRepository.findByUserId(userId).stream()
                .map(PlaylistMembership::getPlaylist)
                .toList();
        return playlistMapper.toSummaryDTOs(playlists, userId);
    }

    @Transactional(readOnly = true)
    public List<PublicPlaylistSummaryDTO> getSavedPlaylists() {
        User user = SecurityUtils.getCurrentUser();
        List<Playlist> playlists = savedPlaylistRepository.findByUserId(user.getId()).stream()
                .map(SavedPlaylist::getPlaylist)
                .toList();
        return playlistMapper.toPublicSummaryDTOs(playlists);
    }

    public PlaylistSummaryDTO joinPlaylist(String playlistInviteCode, JoinPlaylistRequest request) {
        User user = SecurityUtils.getCurrentUser();

        Playlist playlist = findPlaylistByInviteCode(playlistInviteCode);

        if (playlistBanRepository.existsByPlaylistIdAndUserId(playlist.getId(), user.getId())) {
            throw new AccessDeniedException("You have been banned from this playlist");
        }

        if (playlistMembershipRepository.existsByPlaylistIdAndUserId(playlist.getId(), user.getId())) {
            throw new ConflictException("User is already a member of this playlist");
        }

        boolean hasCustomDisplayName = request != null && request.displayName() != null && !request.displayName().isBlank();
        boolean hasCustomAvatarUrl = request != null && request.avatarUrl() != null && !request.avatarUrl().isBlank();

        PlaylistMembership membership = new PlaylistMembership();
        membership.setUser(user);
        membership.setCanRead(true);
        membership.setCanWrite(true);
        membership.setCanDelete(false);
        membership.setDisplayName(hasCustomDisplayName ? request.displayName() : user.getUsername());
        membership.setAvatarUrl(hasCustomAvatarUrl ? request.avatarUrl() : user.getPictureUrl());
        membership.setJoinedAt(Instant.now());
        playlist.addMembership(membership);

        playlistRepository.save(playlist);

        return playlistMapper.toSummaryDTO(playlist, user.getId());
    }

    public void leavePlaylist(Long playlistId) {
        User currentUser = SecurityUtils.getCurrentUser();
        Playlist playlist = findPlaylist(playlistId);
        departFromPlaylist(playlist, currentUser, findMembership(playlistId, currentUser.getId()));
    }

    /** Account deletion: the user leaves every playlist under the same rules as leaving one. */
    public void departFromAllPlaylists(User departingUser) {
        for (PlaylistMembership membership : playlistMembershipRepository.findByUserId(departingUser.getId())) {
            departFromPlaylist(membership.getPlaylist(), departingUser, membership);
        }
    }

    // The last member takes the playlist with them; a departing owner passes it to the earliest member.
    private void departFromPlaylist(Playlist playlist, User departingUser, PlaylistMembership membership) {
        List<PlaylistMembership> remainingMembers = playlist.getMemberships().stream()
                .filter(candidate -> candidate != membership)
                .toList();

        if (remainingMembers.isEmpty()) {
            playlistRemovalService.deleteWithDependents(playlist);
            return;
        }

        if (playlist.isOwnedBy(departingUser)) {
            PlaylistMembership nextOwnerMembership = remainingMembers.stream()
                    .min(Comparator.comparing(PlaylistMembership::getJoinedAt))
                    .orElseThrow();
            playlist.setOwner(nextOwnerMembership.getUser());
        }

        playlist.removeMembership(membership);
        playlistRepository.save(playlist);
        // Explicit delete avoids Hibernate nulling the non-null user_id before deleting the row
        // when the User entity is deleted in the same transaction.
        playlistMembershipRepository.delete(membership);
    }

    @Transactional(readOnly = true)
    public PlaylistDetailDTO getPlaylist(
            Long playlistId,
            boolean includeSongs) {

        Playlist playlist = findPlaylist(playlistId);
        User viewer = SecurityUtils.getCurrentUser();
        playlistAccessService.requireRead(playlist, viewer);
        return playlistMapper.toDetailDTOForViewer(playlist, viewer.getId(), includeSongs);
    }

    @Transactional(readOnly = true)
    public PlaylistSongPageDTO getSongs(Long playlistId, int page, int size, String search) {
        requireValidPage(page, size);
        Playlist playlist = findPlaylist(playlistId);
        playlistAccessService.requireRead(playlist, SecurityUtils.getCurrentUser());

        Page<Song> songs = playlistRepository.findSongPage(playlistId, containsPattern(search), PageRequest.of(page, size));
        return new PlaylistSongPageDTO(
                playlistMapper.toSongDTOs(playlistId, songs.getContent()),
                page,
                size,
                songs.getTotalElements(),
                songs.hasNext());
    }

    private static void requireValidPage(int page, int size) {
        if (page < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Page must not be negative");
        }
        if (size < 1 || size > MAXIMUM_PAGE_SIZE) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Page size must be between 1 and " + MAXIMUM_PAGE_SIZE);
        }
    }

    private static String containsPattern(String search) {
        return "%" + SongService.escapeLikeWildcards(search.trim()) + "%";
    }

    @Transactional(readOnly = true)
    public PlaylistInvitePreviewDTO getInvitePreview(String inviteCode) {
        Playlist playlist = findPlaylistByInviteCode(inviteCode);
        return playlistMapper.toInvitePreviewDTO(playlist);
    }

    public PlaylistDetailDTO updatePlaylist(
            Long playlistId,
            UpdatePlaylistRequest request) {

        Playlist playlist = findPlaylist(playlistId);

        playlistAccessService.requireOwner(playlist, SecurityUtils.getCurrentUser());
        playlist = playlistMapper.updateEntity(playlist, request);

        playlistRepository.save(playlist);

        return playlistMapper.toDetailDTO(playlist);
    }

    public void deletePlaylist(Long playlistId) {
        Playlist playlist = findPlaylist(playlistId);
        playlistAccessService.requireOwner(playlist, SecurityUtils.getCurrentUser());
        playlistRemovalService.deleteWithDependents(playlist);
    }

    @Transactional(readOnly = true)
    public SongDTO getSong(
            Long playlistId,
            Long songId) {

        Playlist playlist = findPlaylist(playlistId);

        playlistAccessService.requireRead(playlist, SecurityUtils.getCurrentUser());
        Song song = findSong(songId);

        checkSongBelongsToPlaylist(song, playlistId);

        return playlistMapper.toSongDTO(playlistId, song);
    }

    public SongDTO createSong(
            Long playlistId,
            CreateSongRequest request) {

        Playlist playlist = findPlaylist(playlistId);
        User user = SecurityUtils.getCurrentUser();
        playlistAccessService.requireWrite(playlist, user);

        Optional<Song> knownSong = songCatalogService.findKnownSong(request.youtubeId());
        if (knownSong.isPresent()) {
            Song existingSong = knownSong.get();
            if (!existingSong.hasReleaseYear()) {
                existingSong.setReleaseYear(request.releaseYear());
            }
            playlistRepository.linkSongs(playlistId, List.of(existingSong.getId()), user.getId());
            return playlistMapper.toSongDTO(playlistId, existingSong);
        }

        songCatalogService.requireNotBlocked(request.youtubeId());
        Song newSong = songMapper.toEntity(request);
        newSong.setAddedBy(user);
        newSong.setNormalizedKey(GameSongList.normalizedKey(newSong));
        applyConfirmedMetadata(newSong, request);

        Optional<Song> resolvedSong = songCatalogService.findKnownSong(request.youtubeId());
        Song savedSong = resolvedSong.orElseGet(() -> songRepository.save(newSong));
        playlistRepository.linkSongs(playlistId, List.of(savedSong.getId()), user.getId());
        if (savedSong.getVerificationStatus() != VerificationStatus.VERIFIED
                && importQuotaService.tryReserveSongLookup(user.getId())) {
            catalogSeedingService.enqueuePatientRecheck(request.youtubeId(), PendingImportOrigin.USER_ADD_RECHECK, savedSong.getReleaseYear());
        }

        return playlistMapper.toSongDTO(playlistId, savedSong);
    }

    private void applyConfirmedMetadata(Song song, CreateSongRequest request) {
        if (!Boolean.TRUE.equals(request.metadataConfirmed()) ) {
            return;
        }

        Optional<AiResponse> cachedPreview = songMetadataService.findCachedPreview(request.youtubeId());
        if (cachedPreview.isEmpty()) {
            return;
        }
        AiResponse response = cachedPreview.get();
        if (!"SUCCESS".equals(response.status()) || response.content() == null) {
            return;
        }

        SongMetadataResponse metadata = response.content();
        if (!matchesSubmittedSong(metadata, request) || metadata.verificationStatus() == null) {
            return;
        }

        song.recordOfficialDuration(metadata.durationSeconds());
        song.setConfidence(metadata.confidence());
        song.setVerificationStatus(VerificationStatus.valueOf(metadata.verificationStatus()));
        song.setWikidataSitelinksCount(metadata.sitelinksCount());
    }

    private boolean matchesSubmittedSong(SongMetadataResponse metadata, CreateSongRequest request) {
        String metadataArtists = metadata.mainArtists() == null
                ? ""
                : String.join(MAIN_ARTIST_MATCH_SEPARATOR, metadata.mainArtists());
        return normalized(metadata.title()).equals(normalized(request.title()))
                && normalized(metadataArtists).equals(normalized(request.artist()))
                && metadata.releaseYear() != null
                && metadata.releaseYear() == request.releaseYear();
    }

    private String normalized(String value) {
        return value == null ? "" : value.trim().toLowerCase();
    }

    public SongDTO updateSong(
            Long playlistId,
            Long songId,
            UpdateSongRequest request) {

        Playlist playlist = findPlaylist(playlistId);
        playlistAccessService.requireWrite(playlist, SecurityUtils.getCurrentUser());
        Song song = findSong(songId);

        checkSongBelongsToPlaylist(song, playlistId);
        checkSongEditable(song);
        checkEditorCanWriteEveryPlaylistWithSong(song);
        songCatalogService.requireNotBlocked(request.youtubeId());

        song = songMapper.updateEntity(song, request);
        song.setNormalizedKey(GameSongList.normalizedKey(song));

        playlistRepository.save(playlist);

        return playlistMapper.toSongDTO(playlistId, song);
    }

    public void deleteSong(
            Long playlistId,
            Long songId) {

        Playlist playlist = findPlaylist(playlistId);
        playlistAccessService.requireDelete(playlist, SecurityUtils.getCurrentUser());
        Song song = findSong(songId);

        checkSongBelongsToPlaylist(song, playlistId);

        // Unlinks one join row without deleting the shared Song row. Removing through the
        // collection would rewrite every join row of the playlist.
        playlistRepository.unlinkSong(playlistId, songId);
    }

    @Transactional(readOnly = true)
    public List<PlaylistMemberDTO> getMembers(Long playlistId) {
        Playlist playlist = findPlaylist(playlistId);
        playlistAccessService.requireMembership(playlist, SecurityUtils.getCurrentUser());

        Long ownerId = playlist.getOwner().getId();
        return playlist.getMemberships().stream()
                .map(membership -> playlistMapper.toMemberDTO(membership, membership.getUser().getId().equals(ownerId)))
                .toList();
    }

    public PlaylistMemberDTO updateMemberGrants(Long playlistId, Long targetUserId, UpdateMembershipGrantsRequest request) {
        Playlist playlist = findPlaylist(playlistId);
        playlistAccessService.requireOwner(playlist, SecurityUtils.getCurrentUser());
        checkTargetIsNotOwner(playlist, targetUserId, "have their own grants changed");

        PlaylistMembership membership = findMembership(playlistId, targetUserId);

        if (request.canRead() != null) {
            membership.setCanRead(request.canRead());
        }
        if (request.canWrite() != null) {
            membership.setCanWrite(request.canWrite());
        }
        if (request.canDelete() != null) {
            membership.setCanDelete(request.canDelete());
        }

        PlaylistMembership savedMembership = playlistMembershipRepository.save(membership);
        return playlistMapper.toMemberDTO(savedMembership, false);
    }

    public void kickMember(Long playlistId, Long targetUserId) {
        Playlist playlist = findPlaylist(playlistId);
        playlistAccessService.requireOwner(playlist, SecurityUtils.getCurrentUser());
        checkTargetIsNotOwner(playlist, targetUserId, "be kicked");

        PlaylistMembership membership = findMembership(playlistId, targetUserId);

        playlist.removeMembership(membership);
        playlistRepository.save(playlist);
    }

    public PlaylistDetailDTO transferOwnership(Long playlistId, Long newOwnerId) {
        Playlist playlist = findPlaylist(playlistId);
        playlistAccessService.requireOwner(playlist, SecurityUtils.getCurrentUser());

        if (playlist.getOwner().getId().equals(newOwnerId)) {
            throw new ConflictException("This user is already the playlist owner");
        }

        PlaylistMembership newOwnerMembership = findMembership(playlistId, newOwnerId);
        playlist.setOwner(newOwnerMembership.getUser());

        Playlist savedPlaylist = playlistRepository.save(playlist);
        return playlistMapper.toDetailDTO(savedPlaylist);
    }

    public void banMember(Long playlistId, Long targetUserId) {
        Playlist playlist = findPlaylist(playlistId);
        playlistAccessService.requireOwner(playlist, SecurityUtils.getCurrentUser());
        checkTargetIsNotOwner(playlist, targetUserId, "be banned");

        PlaylistMembership membership = findMembership(playlistId, targetUserId);
        User bannedUser = membership.getUser();

        playlist.removeMembership(membership);
        playlistRepository.save(playlist);

        if (!playlistBanRepository.existsByPlaylistIdAndUserId(playlistId, targetUserId)) {
            PlaylistBan ban = new PlaylistBan();
            ban.setPlaylist(playlist);
            ban.setUser(bannedUser);
            ban.setBannedAt(Instant.now());
            playlistBanRepository.save(ban);
        }
    }

    public PlaylistDetailDTO publishPlaylist(Long playlistId) {
        Playlist playlist = findPlaylist(playlistId);
        playlistAccessService.requireOwner(playlist, SecurityUtils.getCurrentUser());

        playlist.setPublic(true);
        Playlist savedPlaylist = playlistRepository.save(playlist);

        return playlistMapper.toDetailDTO(savedPlaylist);
    }

    public PlaylistDetailDTO unpublishPlaylist(Long playlistId) {
        Playlist playlist = findPlaylist(playlistId);
        playlistAccessService.requireOwner(playlist, SecurityUtils.getCurrentUser());

        playlist.setPublic(false);
        Playlist savedPlaylist = playlistRepository.save(playlist);

        return playlistMapper.toDetailDTO(savedPlaylist);
    }

    @Transactional(readOnly = true)
    public PublicPlaylistPageDTO getPublicPlaylists(int page, int size, String search, PublicPlaylistFilter filter) {
        requireValidPage(page, size);
        User currentUser = SecurityUtils.getCurrentUser();
        Page<Playlist> playlists = playlistRepository.findDiscoverablePlaylists(
                currentUser.getId(), containsPattern(search), filter.includesSaved(), filter.includesUnsaved(),
                PageRequest.of(page, size));
        return new PublicPlaylistPageDTO(
                playlistMapper.toPublicSummaryDTOs(playlists.getContent()),
                page,
                size,
                playlists.getTotalElements(),
                playlists.hasNext());
    }

    public PublicPlaylistSummaryDTO savePlaylist(Long playlistId) {
        User user = SecurityUtils.getCurrentUser();
        Playlist playlist = findPlaylist(playlistId);

        if (!playlist.isPublic() || playlist.isHiddenFromExplore()) {
            throw new ConflictException("Only a publicly published playlist can be saved");
        }
        if (playlist.isOwnedBy(user)) {
            throw new ConflictException("The playlist owner already has it in their own library");
        }
        if (savedPlaylistRepository.existsByUserIdAndPlaylistId(user.getId(), playlistId)) {
            throw new ConflictException("This playlist is already saved");
        }

        SavedPlaylist savedPlaylist = new SavedPlaylist();
        savedPlaylist.setUser(user);
        savedPlaylist.setPlaylist(playlist);
        savedPlaylist.setSavedAt(Instant.now());
        savedPlaylistRepository.save(savedPlaylist);

        return playlistMapper.toPublicSummaryDTO(playlist);
    }

    public void unsavePlaylist(Long playlistId) {
        User user = SecurityUtils.getCurrentUser();

        SavedPlaylist savedPlaylist = savedPlaylistRepository.findByUserIdAndPlaylistId(user.getId(), playlistId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.SAVED_PLAYLIST, playlistId));

        savedPlaylistRepository.delete(savedPlaylist);
    }
}

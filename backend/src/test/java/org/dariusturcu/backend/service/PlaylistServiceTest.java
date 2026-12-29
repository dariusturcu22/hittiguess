package org.dariusturcu.backend.service;

import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.model.mapper.PlaylistMapper;
import org.dariusturcu.backend.model.mapper.SongMapper;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.playlist.PlaylistInvitePreviewDTO;
import org.dariusturcu.backend.model.playlist.PlaylistMemberDTO;
import org.dariusturcu.backend.model.playlist.PlaylistMembership;
import org.dariusturcu.backend.model.playlist.PublicPlaylistFilter;
import org.dariusturcu.backend.model.playlist.PublicPlaylistSummaryDTO;
import org.dariusturcu.backend.model.playlist.SavedPlaylist;
import org.dariusturcu.backend.model.playlist.UpdateMembershipGrantsRequest;
import org.dariusturcu.backend.model.playlist.UpdatePlaylistRequest;
import org.dariusturcu.backend.model.song.CreateSongRequest;
import org.dariusturcu.backend.model.song.PendingImportOrigin;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.UpdateSongRequest;
import org.dariusturcu.backend.model.song.VerificationStatus;
import org.dariusturcu.backend.model.ai.AiResponse;
import org.dariusturcu.backend.model.ai.SongMetadataResponse;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.PlaylistBanRepository;
import org.dariusturcu.backend.repository.PlaylistMembershipRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.SavedPlaylistRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.web.server.ResponseStatusException;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PlaylistServiceTest {

    @Mock
    private PlaylistRepository playlistRepository;
    @Mock
    private SongRepository songRepository;
    @Mock
    private PlaylistMapper playlistMapper;
    @Mock
    private SongMapper songMapper;
    @Mock
    private PlaylistAccessService playlistAccessService;
    @Mock
    private PlaylistMembershipRepository playlistMembershipRepository;
    @Mock
    private PlaylistBanRepository playlistBanRepository;
    @Mock
    private SavedPlaylistRepository savedPlaylistRepository;
    @Mock
    private PlaylistRemovalService playlistRemovalService;
    @Mock
    private CatalogSeedingService catalogSeedingService;
    @Mock
    private SongMetadataService songMetadataService;
    @Mock
    private SongCatalogService songCatalogService;
    @Mock
    private ImportQuotaService importQuotaService;

    @InjectMocks
    private PlaylistService playlistService;

    private static final Long PLAYLIST_ID = 1L;
    private static final Long SONG_ID = 2L;
    private static final Long OTHER_PLAYLIST_ID = 3L;
    private static final Integer RESOLVED_SITELINKS_COUNT = 24;
    private static final Long OWNER_ID = 10L;
    private static final Long MEMBER_ID = 20L;
    private static final Long OTHER_USER_ID = 30L;
    private static final String INVITE_CODE = "invite-code-abc123";
    private static final String UNKNOWN_INVITE_CODE = "unknown-invite-code";

    private User currentUser;
    private User owner;
    private Playlist playlist;

    @BeforeEach
    void setUp() {
        currentUser = new User();
        currentUser.setId(OWNER_ID);
        currentUser.setUsername("current-user");
        currentUser.setRole(Role.USER);

        owner = currentUser;

        playlist = new Playlist();
        playlist.setId(PLAYLIST_ID);
        playlist.setOwner(owner);
        playlist.setMemberships(new ArrayList<>());

        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(currentUser), null, null)
        );

        // Lenient: getPublicPlaylists and unsavePlaylist never look a playlist up by ID, so a
        // strict stub here would fail those tests as an unused stubbing.
        lenient().when(playlistRepository.findById(PLAYLIST_ID)).thenReturn(Optional.of(playlist));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private Song songWithStatus(VerificationStatus status) {
        Song song = new Song();
        song.setId(SONG_ID);
        song.getPlaylists().add(playlist);
        song.setVerificationStatus(status);
        return song;
    }

    private UpdateSongRequest anyUpdateRequest() {
        return new UpdateSongRequest("Artist", "Title", 2000, "dQw4w9WgXcQ", "abcdef", null);
    }

    private CreateSongRequest anyCreateRequest() {
        return new CreateSongRequest("Artist", "Title", 2000, "dQw4w9WgXcQ", "abcdef", null);
    }

    private PlaylistMembership memberMembership() {
        User member = new User();
        member.setId(MEMBER_ID);
        member.setUsername("member");
        member.setRole(Role.USER);

        PlaylistMembership membership = new PlaylistMembership();
        membership.setPlaylist(playlist);
        membership.setUser(member);
        membership.setCanRead(true);
        membership.setCanWrite(true);
        membership.setCanDelete(true);
        membership.setDisplayName("member");
        membership.setJoinedAt(Instant.now());
        return membership;
    }

    @ParameterizedTest
    @EnumSource(value = VerificationStatus.class, names = {"UNVERIFIED", "MANUAL_ENTRY"})
    void updateSongAcceptsAnEditForEditableStatuses(VerificationStatus status) {
        Song song = songWithStatus(status);
        UpdateSongRequest request = anyUpdateRequest();
        when(songRepository.findById(SONG_ID)).thenReturn(Optional.of(song));
        when(songRepository.existsByIdAndPlaylistsId(SONG_ID, PLAYLIST_ID)).thenReturn(true);
        when(playlistAccessService.canWrite(playlist, currentUser)).thenReturn(true);
        when(songMapper.updateEntity(song, request)).thenReturn(song);

        playlistService.updateSong(PLAYLIST_ID, SONG_ID, request);

        verify(songMapper).updateEntity(song, request);
    }

    private Playlist otherPlaylistHolding(Song song) {
        Playlist otherPlaylist = new Playlist();
        otherPlaylist.setId(OTHER_PLAYLIST_ID);
        song.getPlaylists().add(otherPlaylist);
        return otherPlaylist;
    }

    @Test
    void updateSongRefusesASongSharedWithAPlaylistTheEditorCantWrite() {
        Song song = songWithStatus(VerificationStatus.UNVERIFIED);
        Playlist otherPlaylist = otherPlaylistHolding(song);
        UpdateSongRequest request = anyUpdateRequest();
        when(songRepository.findById(SONG_ID)).thenReturn(Optional.of(song));
        when(songRepository.existsByIdAndPlaylistsId(SONG_ID, PLAYLIST_ID)).thenReturn(true);
        lenient().when(playlistAccessService.canWrite(playlist, currentUser)).thenReturn(true);
        when(playlistAccessService.canWrite(otherPlaylist, currentUser)).thenReturn(false);

        assertThatThrownBy(() -> playlistService.updateSong(PLAYLIST_ID, SONG_ID, request))
                .isInstanceOf(ConflictException.class);

        verify(songMapper, never()).updateEntity(any(), any());
    }

    @Test
    void updateSongAllowsASongSharedOnlyWithPlaylistsTheEditorCanWrite() {
        Song song = songWithStatus(VerificationStatus.UNVERIFIED);
        Playlist otherPlaylist = otherPlaylistHolding(song);
        UpdateSongRequest request = anyUpdateRequest();
        when(songRepository.findById(SONG_ID)).thenReturn(Optional.of(song));
        when(songRepository.existsByIdAndPlaylistsId(SONG_ID, PLAYLIST_ID)).thenReturn(true);
        when(playlistAccessService.canWrite(playlist, currentUser)).thenReturn(true);
        when(playlistAccessService.canWrite(otherPlaylist, currentUser)).thenReturn(true);
        when(songMapper.updateEntity(song, request)).thenReturn(song);

        playlistService.updateSong(PLAYLIST_ID, SONG_ID, request);

        verify(songMapper).updateEntity(song, request);
    }

    @ParameterizedTest
    @EnumSource(value = VerificationStatus.class, names = {"VERIFIED", "NEEDS_REVIEW"})
    void updateSongRejectsAnEditForLockedStatuses(VerificationStatus status) {
        Song song = songWithStatus(status);
        UpdateSongRequest request = anyUpdateRequest();
        when(songRepository.findById(SONG_ID)).thenReturn(Optional.of(song));
        when(songRepository.existsByIdAndPlaylistsId(SONG_ID, PLAYLIST_ID)).thenReturn(true);

        assertThatThrownBy(() -> playlistService.updateSong(PLAYLIST_ID, SONG_ID, request))
                .isInstanceOf(AccessDeniedException.class);

        verify(songMapper, never()).updateEntity(any(), any());
    }

    @Test
    void updateSongRejectsAMemberWithoutWriteAccess() {
        UpdateSongRequest request = anyUpdateRequest();
        doThrow(new AccessDeniedException("You don't have write access to this playlist"))
                .when(playlistAccessService).requireWrite(playlist, currentUser);

        assertThatThrownBy(() -> playlistService.updateSong(PLAYLIST_ID, SONG_ID, request))
                .isInstanceOf(AccessDeniedException.class);

        verify(songMapper, never()).updateEntity(any(), any());
    }

    @Test
    void updateSongRejectsABlockedVideoId() {
        Song song = songWithStatus(VerificationStatus.UNVERIFIED);
        UpdateSongRequest request = anyUpdateRequest();
        when(songRepository.findById(SONG_ID)).thenReturn(Optional.of(song));
        when(songRepository.existsByIdAndPlaylistsId(SONG_ID, PLAYLIST_ID)).thenReturn(true);
        when(playlistAccessService.canWrite(playlist, currentUser)).thenReturn(true);
        doThrow(new ConflictException("This video was removed after a notice and cannot be added again"))
                .when(songCatalogService).requireNotBlocked(request.youtubeId());

        assertThatThrownBy(() -> playlistService.updateSong(PLAYLIST_ID, SONG_ID, request))
                .isInstanceOf(ConflictException.class);

        verify(songMapper, never()).updateEntity(any(), any());
        verify(playlistRepository, never()).save(any());
    }

    @Test
    void createSongLinksAnAlreadyKnownSongInsteadOfCreatingADuplicate() {
        CreateSongRequest request = anyCreateRequest();
        Song existingSong = songWithStatus(VerificationStatus.VERIFIED);
        existingSong.getPlaylists().clear();
        when(songCatalogService.findKnownSong(request.youtubeId())).thenReturn(Optional.of(existingSong));
        when(songRepository.existsByIdAndPlaylistsId(SONG_ID, PLAYLIST_ID)).thenReturn(false);
        when(songMapper.toDTO(existingSong)).thenReturn(null);

        playlistService.createSong(PLAYLIST_ID, request);

        verify(songRepository, never()).save(any());
        verify(catalogSeedingService, never()).enqueuePatientRecheck(any(), any(), any());
        verify(playlistRepository).save(playlist);
        assertThat(playlist.getSongs()).contains(existingSong);
    }

    @Test
    void createSongGivesTheTypedYearToAKnownSongThatHasNone() {
        CreateSongRequest request = anyCreateRequest();
        Song existingSong = songWithStatus(VerificationStatus.MANUAL_ENTRY);
        existingSong.setReleaseYear(Song.NO_RELEASE_YEAR);
        when(songCatalogService.findKnownSong(request.youtubeId())).thenReturn(Optional.of(existingSong));

        playlistService.createSong(PLAYLIST_ID, request);

        assertThat(existingSong.getReleaseYear()).isEqualTo(request.releaseYear());
    }

    @Test
    void createSongKeepsTheYearOfAKnownSong() {
        CreateSongRequest request = anyCreateRequest();
        int storedYear = request.releaseYear() - 1;
        Song existingSong = songWithStatus(VerificationStatus.UNVERIFIED);
        existingSong.setReleaseYear(storedYear);
        when(songCatalogService.findKnownSong(request.youtubeId())).thenReturn(Optional.of(existingSong));

        playlistService.createSong(PLAYLIST_ID, request);

        assertThat(existingSong.getReleaseYear()).isEqualTo(storedYear);
    }

    @Test
    void createSongDoesNotRelinkASongAlreadyInThePlaylist() {
        CreateSongRequest request = anyCreateRequest();
        Song existingSong = songWithStatus(VerificationStatus.VERIFIED);
        when(songCatalogService.findKnownSong(request.youtubeId())).thenReturn(Optional.of(existingSong));
        when(songRepository.existsByIdAndPlaylistsId(SONG_ID, PLAYLIST_ID)).thenReturn(true);
        when(songMapper.toDTO(existingSong)).thenReturn(null);

        playlistService.createSong(PLAYLIST_ID, request);

        verify(songRepository, never()).save(any());
        verify(playlistRepository, never()).save(any());
        verify(catalogSeedingService, never()).enqueuePatientRecheck(any(), any(), any());
    }

    @Test
    void createSongResolvesAGenuinelyNewYoutubeIdAndSchedulesItForPatientReprocessing() {
        CreateSongRequest request = anyCreateRequest();
        Song newSong = new Song();
        newSong.setId(SONG_ID);
        when(songMapper.toEntity(request)).thenReturn(newSong);
        when(songRepository.save(newSong)).thenReturn(newSong);
        when(songMapper.toDTO(newSong)).thenReturn(null);
        when(importQuotaService.tryReserveSongLookup(OWNER_ID)).thenReturn(true);

        playlistService.createSong(PLAYLIST_ID, request);

        verify(catalogSeedingService).enqueuePatientRecheck(eq(request.youtubeId()), eq(PendingImportOrigin.USER_ADD_RECHECK), any());
        verify(playlistRepository).save(playlist);
        assertThat(playlist.getSongs()).contains(newSong);
    }

    @Test
    void createSongStillAddsTheSongButSkipsThePaidRecheckOnceTheDailyLookupLimitIsUsed() {
        CreateSongRequest request = anyCreateRequest();
        Song newSong = new Song();
        newSong.setId(SONG_ID);
        when(songMapper.toEntity(request)).thenReturn(newSong);
        when(songRepository.save(newSong)).thenReturn(newSong);
        when(songMapper.toDTO(newSong)).thenReturn(null);
        when(importQuotaService.tryReserveSongLookup(OWNER_ID)).thenReturn(false);

        playlistService.createSong(PLAYLIST_ID, request);

        verify(catalogSeedingService, never()).enqueuePatientRecheck(any(), any(), any());
        verify(playlistRepository).save(playlist);
        assertThat(playlist.getSongs()).contains(newSong);
    }

    @Test
    void createSongPersistsServerResolvedMetadataForAnUnchangedConfirmedPreview() {
        CreateSongRequest request = new CreateSongRequest(
                "Artist", "Title", 2000, "dQw4w9WgXcQ", "abcdef", null, true);
        Song newSong = new Song();
        newSong.setId(SONG_ID);
        SongMetadataResponse metadata = new SongMetadataResponse(
                "Title", List.of("Artist"), List.of(), 2000, "abcdef", "high", "sources", "matched", "VERIFIED", RESOLVED_SITELINKS_COUNT, null, null);
        AiResponse response = new AiResponse(metadata, null, 0L, null, "SUCCESS", null, null);
        when(songMapper.toEntity(request)).thenReturn(newSong);
        when(songMetadataService.findCachedPreview(request.youtubeId())).thenReturn(Optional.of(response));
        when(songRepository.save(newSong)).thenReturn(newSong);
        when(songMapper.toDTO(newSong)).thenReturn(null);

        playlistService.createSong(PLAYLIST_ID, request);

        assertThat(newSong.getVerificationStatus()).isEqualTo(VerificationStatus.VERIFIED);
        assertThat(newSong.getConfidence()).isEqualTo("high");
        assertThat(newSong.getWikidataSitelinksCount()).isEqualTo(RESOLVED_SITELINKS_COUNT);
    }

    @Test
    void createSongRunsNoNewLookupWhenTheConfirmedPreviewIsNoLongerCached() {
        CreateSongRequest request = new CreateSongRequest(
                "Artist", "Title", 2000, "dQw4w9WgXcQ", "abcdef", null, true);
        Song newSong = new Song();
        newSong.setId(SONG_ID);
        when(songMapper.toEntity(request)).thenReturn(newSong);
        when(songMetadataService.findCachedPreview(request.youtubeId())).thenReturn(Optional.empty());
        when(songRepository.save(newSong)).thenReturn(newSong);
        when(songMapper.toDTO(newSong)).thenReturn(null);

        playlistService.createSong(PLAYLIST_ID, request);

        verify(songMetadataService, never()).resolveByYoutubeId(any());
        assertThat(newSong.getVerificationStatus()).isEqualTo(VerificationStatus.UNVERIFIED);
    }

    @Test
    void createSongDoesNotApplyResolvedMetadataWhenTheSubmittedSongDiffers() {
        CreateSongRequest request = new CreateSongRequest(
                "Artist", "Edited title", 2000, "dQw4w9WgXcQ", "abcdef", null, true);
        Song newSong = new Song();
        newSong.setId(SONG_ID);
        SongMetadataResponse metadata = new SongMetadataResponse(
                "Original title", List.of("Artist"), List.of(), 2000, "abcdef", "high", "sources", "matched", "VERIFIED", null, null, null);
        AiResponse response = new AiResponse(metadata, null, 0L, null, "SUCCESS", null, null);
        when(songMapper.toEntity(request)).thenReturn(newSong);
        when(songMetadataService.findCachedPreview(request.youtubeId())).thenReturn(Optional.of(response));
        when(songRepository.save(newSong)).thenReturn(newSong);
        when(songMapper.toDTO(newSong)).thenReturn(null);

        playlistService.createSong(PLAYLIST_ID, request);

        assertThat(newSong.getVerificationStatus()).isEqualTo(VerificationStatus.UNVERIFIED);
        assertThat(newSong.getConfidence()).isNull();
    }

    @Test
    void deleteSongRejectsAMemberWithoutDeleteAccess() {
        doThrow(new AccessDeniedException("You don't have delete access to this playlist"))
                .when(playlistAccessService).requireDelete(playlist, currentUser);

        assertThatThrownBy(() -> playlistService.deleteSong(PLAYLIST_ID, SONG_ID))
                .isInstanceOf(AccessDeniedException.class);

        verify(playlistRepository, never()).save(any());
    }

    @Test
    void updatePlaylistRejectsANonOwnerMember() {
        UpdatePlaylistRequest request = new UpdatePlaylistRequest("New name", null, null);
        doThrow(new AccessDeniedException("Only the playlist owner can perform this action"))
                .when(playlistAccessService).requireOwner(playlist, currentUser);

        assertThatThrownBy(() -> playlistService.updatePlaylist(PLAYLIST_ID, request))
                .isInstanceOf(AccessDeniedException.class);

        verify(playlistMapper, never()).updateEntity(any(), any());
    }

    @Test
    void deletePlaylistDeletesForItsOwner() {
        playlistService.deletePlaylist(PLAYLIST_ID);

        verify(playlistAccessService).requireOwner(playlist, currentUser);
        verify(playlistRemovalService).deleteWithDependents(playlist);
    }

    @Test
    void deletePlaylistRejectsANonOwnerMember() {
        doThrow(new AccessDeniedException("Only the playlist owner can perform this action"))
                .when(playlistAccessService).requireOwner(playlist, currentUser);

        assertThatThrownBy(() -> playlistService.deletePlaylist(PLAYLIST_ID))
                .isInstanceOf(AccessDeniedException.class);

        verify(playlistRepository, never()).delete(any());
    }

    @Test
    void updateMemberGrantsRejectsANonOwnerMember() {
        UpdateMembershipGrantsRequest request = new UpdateMembershipGrantsRequest(false, null, null);
        doThrow(new AccessDeniedException("Only the playlist owner can perform this action"))
                .when(playlistAccessService).requireOwner(playlist, currentUser);

        assertThatThrownBy(() -> playlistService.updateMemberGrants(PLAYLIST_ID, MEMBER_ID, request))
                .isInstanceOf(AccessDeniedException.class);

        verify(playlistMembershipRepository, never()).save(any());
    }

    @Test
    void updateMemberGrantsRejectsChangingTheOwnersOwnGrants() {
        UpdateMembershipGrantsRequest request = new UpdateMembershipGrantsRequest(false, null, null);

        assertThatThrownBy(() -> playlistService.updateMemberGrants(PLAYLIST_ID, OWNER_ID, request))
                .isInstanceOf(ConflictException.class);

        verify(playlistMembershipRepository, never()).save(any());
    }

    @Test
    void updateMemberGrantsChangesOnlyTheProvidedFields() {
        PlaylistMembership membership = memberMembership();
        when(playlistMembershipRepository.findByPlaylistIdAndUserId(PLAYLIST_ID, MEMBER_ID))
                .thenReturn(Optional.of(membership));
        when(playlistMembershipRepository.save(membership)).thenReturn(membership);

        playlistService.updateMemberGrants(PLAYLIST_ID, MEMBER_ID, new UpdateMembershipGrantsRequest(false, null, null));

        assertThat(membership.isCanRead()).isFalse();
        assertThat(membership.isCanWrite()).isTrue();
        assertThat(membership.isCanDelete()).isTrue();
    }

    @Test
    void transferOwnershipRejectsANonOwnerMember() {
        doThrow(new AccessDeniedException("Only the playlist owner can perform this action"))
                .when(playlistAccessService).requireOwner(playlist, currentUser);

        assertThatThrownBy(() -> playlistService.transferOwnership(PLAYLIST_ID, MEMBER_ID))
                .isInstanceOf(AccessDeniedException.class);

        verify(playlistRepository, never()).save(any());
    }

    @Test
    void transferOwnershipRejectsTransferringToTheCurrentOwner() {
        assertThatThrownBy(() -> playlistService.transferOwnership(PLAYLIST_ID, OWNER_ID))
                .isInstanceOf(ConflictException.class);

        verify(playlistRepository, never()).save(any());
    }

    @Test
    void transferOwnershipRejectsANonMemberTarget() {
        when(playlistMembershipRepository.findByPlaylistIdAndUserId(PLAYLIST_ID, MEMBER_ID))
                .thenReturn(Optional.empty());

        assertThatThrownBy(() -> playlistService.transferOwnership(PLAYLIST_ID, MEMBER_ID))
                .isInstanceOf(ResourceNotFoundException.class);

        verify(playlistRepository, never()).save(any());
    }

    @Test
    void transferOwnershipMovesTheOwnerToTheChosenMemberAndKeepsThePreviousOwnerAsAMember() {
        PlaylistMembership membership = memberMembership();
        playlist.getMemberships().add(membership);
        when(playlistMembershipRepository.findByPlaylistIdAndUserId(PLAYLIST_ID, MEMBER_ID))
                .thenReturn(Optional.of(membership));
        when(playlistRepository.save(playlist)).thenReturn(playlist);
        when(playlistMapper.toDetailDTO(playlist)).thenReturn(null);

        playlistService.transferOwnership(PLAYLIST_ID, MEMBER_ID);

        assertThat(playlist.getOwner()).isEqualTo(membership.getUser());
        assertThat(playlist.getMemberships()).contains(membership);
        verify(playlistRepository).save(playlist);
    }

    @Test
    void kickMemberRejectsANonOwnerMember() {
        doThrow(new AccessDeniedException("Only the playlist owner can perform this action"))
                .when(playlistAccessService).requireOwner(playlist, currentUser);

        assertThatThrownBy(() -> playlistService.kickMember(PLAYLIST_ID, MEMBER_ID))
                .isInstanceOf(AccessDeniedException.class);

        verify(playlistRepository, never()).save(any());
    }

    @Test
    void kickMemberRejectsKickingTheOwner() {
        assertThatThrownBy(() -> playlistService.kickMember(PLAYLIST_ID, OWNER_ID))
                .isInstanceOf(ConflictException.class);

        verify(playlistRepository, never()).save(any());
    }

    @Test
    void kickMemberRemovesTheMembershipWithoutCreatingABan() {
        PlaylistMembership membership = memberMembership();
        playlist.getMemberships().add(membership);
        when(playlistMembershipRepository.findByPlaylistIdAndUserId(PLAYLIST_ID, MEMBER_ID))
                .thenReturn(Optional.of(membership));

        playlistService.kickMember(PLAYLIST_ID, MEMBER_ID);

        assertThat(playlist.getMemberships()).doesNotContain(membership);
        verify(playlistBanRepository, never()).save(any());
        verify(playlistRepository).save(playlist);
    }

    @Test
    void banMemberRejectsANonOwnerMember() {
        doThrow(new AccessDeniedException("Only the playlist owner can perform this action"))
                .when(playlistAccessService).requireOwner(playlist, currentUser);

        assertThatThrownBy(() -> playlistService.banMember(PLAYLIST_ID, MEMBER_ID))
                .isInstanceOf(AccessDeniedException.class);

        verify(playlistBanRepository, never()).save(any());
    }

    @Test
    void banMemberRejectsBanningTheOwner() {
        assertThatThrownBy(() -> playlistService.banMember(PLAYLIST_ID, OWNER_ID))
                .isInstanceOf(ConflictException.class);

        verify(playlistBanRepository, never()).save(any());
    }

    @Test
    void banMemberRemovesTheMembershipAndCreatesABan() {
        PlaylistMembership membership = memberMembership();
        playlist.getMemberships().add(membership);
        when(playlistMembershipRepository.findByPlaylistIdAndUserId(PLAYLIST_ID, MEMBER_ID))
                .thenReturn(Optional.of(membership));
        when(playlistBanRepository.existsByPlaylistIdAndUserId(PLAYLIST_ID, MEMBER_ID)).thenReturn(false);

        playlistService.banMember(PLAYLIST_ID, MEMBER_ID);

        assertThat(playlist.getMemberships()).doesNotContain(membership);
        verify(playlistBanRepository).save(any());
        verify(playlistRepository).save(playlist);
    }

    @Test
    void getSongRejectsASongThatDoesNotBelongToThePlaylist() {
        Song song = songWithStatus(VerificationStatus.UNVERIFIED);
        when(songRepository.findById(SONG_ID)).thenReturn(Optional.of(song));
        when(songRepository.existsByIdAndPlaylistsId(SONG_ID, PLAYLIST_ID)).thenReturn(false);

        assertThatThrownBy(() -> playlistService.getSong(PLAYLIST_ID, SONG_ID))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void deleteSongOnlyUnlinksWhenTheSongBelongsToAnotherPlaylist() {
        Song song = songWithStatus(VerificationStatus.UNVERIFIED);
        Playlist otherPlaylist = new Playlist();
        otherPlaylist.setId(99L);
        song.getPlaylists().add(otherPlaylist);
        when(songRepository.findById(SONG_ID)).thenReturn(Optional.of(song));
        when(songRepository.existsByIdAndPlaylistsId(SONG_ID, PLAYLIST_ID)).thenReturn(true);

        playlistService.deleteSong(PLAYLIST_ID, SONG_ID);

        verify(playlistRepository).unlinkSong(PLAYLIST_ID, SONG_ID);
        verify(songRepository, never()).delete(any());
    }

    @Test
    void deleteSongOnlyUnlinksAndNeverDeletesEvenWhenItsTheOnlyPlaylistItBelongsTo() {
        Song song = songWithStatus(VerificationStatus.UNVERIFIED);
        when(songRepository.findById(SONG_ID)).thenReturn(Optional.of(song));
        when(songRepository.existsByIdAndPlaylistsId(SONG_ID, PLAYLIST_ID)).thenReturn(true);

        playlistService.deleteSong(PLAYLIST_ID, SONG_ID);

        verify(playlistRepository).unlinkSong(PLAYLIST_ID, SONG_ID);
        verify(songRepository, never()).delete(any());
    }

    @Test
    void publishPlaylistRejectsANonOwnerMember() {
        doThrow(new AccessDeniedException("Only the playlist owner can perform this action"))
                .when(playlistAccessService).requireOwner(playlist, currentUser);

        assertThatThrownBy(() -> playlistService.publishPlaylist(PLAYLIST_ID))
                .isInstanceOf(AccessDeniedException.class);

        verify(playlistRepository, never()).save(any());
    }

    @Test
    void publishPlaylistMarksThePlaylistPublic() {
        when(playlistRepository.save(playlist)).thenReturn(playlist);

        playlistService.publishPlaylist(PLAYLIST_ID);

        assertThat(playlist.isPublic()).isTrue();
        verify(playlistMapper).toDetailDTO(playlist);
    }

    @Test
    void unpublishPlaylistRejectsANonOwnerMember() {
        doThrow(new AccessDeniedException("Only the playlist owner can perform this action"))
                .when(playlistAccessService).requireOwner(playlist, currentUser);

        assertThatThrownBy(() -> playlistService.unpublishPlaylist(PLAYLIST_ID))
                .isInstanceOf(AccessDeniedException.class);

        verify(playlistRepository, never()).save(any());
    }

    @Test
    void unpublishPlaylistMarksThePlaylistPrivateAgain() {
        playlist.setPublic(true);
        when(playlistRepository.save(playlist)).thenReturn(playlist);

        playlistService.unpublishPlaylist(PLAYLIST_ID);

        assertThat(playlist.isPublic()).isFalse();
        verify(playlistMapper).toDetailDTO(playlist);
    }

    @Test
    void getPublicPlaylistsMapsOnePageFilteredForTheCaller() {
        Playlist publicPlaylist = new Playlist();
        publicPlaylist.setId(99L);
        PublicPlaylistSummaryDTO summary = new PublicPlaylistSummaryDTO(99L, "Public", "abcdef", 0, null, List.of());
        when(playlistRepository.findDiscoverablePlaylists(
                OWNER_ID, "%100!% mix%", false, true, PageRequest.of(1, 2)))
                .thenReturn(new PageImpl<>(List.of(publicPlaylist), PageRequest.of(1, 2), 5));
        when(playlistMapper.toPublicSummaryDTOs(List.of(publicPlaylist))).thenReturn(List.of(summary));

        var result = playlistService.getPublicPlaylists(1, 2, " 100% mix ", PublicPlaylistFilter.NOT_SAVED);

        assertThat(result.items()).containsExactly(summary);
        assertThat(result.page()).isEqualTo(1);
        assertThat(result.totalElements()).isEqualTo(5);
        assertThat(result.hasMore()).isTrue();
    }

    @Test
    void getPublicPlaylistsRejectsAPageOutsideTheAllowedRange() {
        assertThatThrownBy(() -> playlistService.getPublicPlaylists(-1, 24, "", PublicPlaylistFilter.ALL))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> playlistService.getPublicPlaylists(0, 0, "", PublicPlaylistFilter.ALL))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> playlistService.getPublicPlaylists(0, 101, "", PublicPlaylistFilter.ALL))
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void getInvitePreviewReturnsTheMappedPreviewForAValidCode() {
        PlaylistInvitePreviewDTO preview = new PlaylistInvitePreviewDTO(
                "Midnight Radio",
                "cba6f7",
                1,
                List.of(
                        new PlaylistMemberDTO(OWNER_ID, "current-user", "owner", null, true, true, true, true, Instant.now()),
                        new PlaylistMemberDTO(MEMBER_ID, "member", "member", null, false, true, true, true, Instant.now())
                )
        );
        when(playlistRepository.findPlaylistByInviteCode(INVITE_CODE)).thenReturn(Optional.of(playlist));
        when(playlistMapper.toInvitePreviewDTO(playlist)).thenReturn(preview);

        PlaylistInvitePreviewDTO result = playlistService.getInvitePreview(INVITE_CODE);

        assertThat(result).isEqualTo(preview);
    }

    @Test
    void getInvitePreviewRejectsAnUnknownInviteCode() {
        when(playlistRepository.findPlaylistByInviteCode(UNKNOWN_INVITE_CODE)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> playlistService.getInvitePreview(UNKNOWN_INVITE_CODE))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void savePlaylistRejectsAPlaylistThatIsNotPublic() {
        assertThatThrownBy(() -> playlistService.savePlaylist(PLAYLIST_ID))
                .isInstanceOf(ConflictException.class);

        verify(savedPlaylistRepository, never()).save(any());
    }

    @Test
    void savePlaylistRejectsTheOwnerSavingTheirOwnPlaylist() {
        playlist.setPublic(true);

        assertThatThrownBy(() -> playlistService.savePlaylist(PLAYLIST_ID))
                .isInstanceOf(ConflictException.class);

        verify(savedPlaylistRepository, never()).save(any());
    }

    @Test
    void savePlaylistRejectsAnAlreadySavedPlaylist() {
        User anotherOwner = new User();
        anotherOwner.setId(OTHER_USER_ID);
        playlist.setOwner(anotherOwner);
        playlist.setPublic(true);
        when(savedPlaylistRepository.existsByUserIdAndPlaylistId(OWNER_ID, PLAYLIST_ID)).thenReturn(true);

        assertThatThrownBy(() -> playlistService.savePlaylist(PLAYLIST_ID))
                .isInstanceOf(ConflictException.class);

        verify(savedPlaylistRepository, never()).save(any());
    }

    @Test
    void savePlaylistSavesAPublicPlaylistOwnedByAnotherUser() {
        User anotherOwner = new User();
        anotherOwner.setId(OTHER_USER_ID);
        playlist.setOwner(anotherOwner);
        playlist.setPublic(true);
        PublicPlaylistSummaryDTO summary = new PublicPlaylistSummaryDTO(PLAYLIST_ID, "Playlist", "abcdef", 0, null, List.of());
        when(savedPlaylistRepository.existsByUserIdAndPlaylistId(OWNER_ID, PLAYLIST_ID)).thenReturn(false);
        when(playlistMapper.toPublicSummaryDTO(playlist)).thenReturn(summary);

        PublicPlaylistSummaryDTO result = playlistService.savePlaylist(PLAYLIST_ID);

        assertThat(result).isEqualTo(summary);
        verify(savedPlaylistRepository).save(any(SavedPlaylist.class));
    }

    @Test
    void unsavePlaylistRejectsAPlaylistThatWasNeverSaved() {
        when(savedPlaylistRepository.findByUserIdAndPlaylistId(OWNER_ID, PLAYLIST_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> playlistService.unsavePlaylist(PLAYLIST_ID))
                .isInstanceOf(ResourceNotFoundException.class);

        verify(savedPlaylistRepository, never()).delete(any());
    }

    @Test
    void unsavePlaylistRemovesAnExistingSavedPlaylist() {
        SavedPlaylist savedPlaylist = new SavedPlaylist();
        when(savedPlaylistRepository.findByUserIdAndPlaylistId(OWNER_ID, PLAYLIST_ID))
                .thenReturn(Optional.of(savedPlaylist));

        playlistService.unsavePlaylist(PLAYLIST_ID);

        verify(savedPlaylistRepository).delete(savedPlaylist);
    }
}

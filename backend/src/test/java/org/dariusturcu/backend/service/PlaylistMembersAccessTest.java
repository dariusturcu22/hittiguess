package org.dariusturcu.backend.service;

import org.dariusturcu.backend.analytics.AnalyticsEventType;
import org.dariusturcu.backend.analytics.UsageEvent;
import org.dariusturcu.backend.model.mapper.PlaylistMapper;
import org.dariusturcu.backend.model.mapper.SongMapper;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.playlist.PlaylistMemberDTO;
import org.dariusturcu.backend.model.playlist.PlaylistMembership;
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
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.ArrayList;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class PlaylistMembersAccessTest {

    private static final Long PLAYLIST_ID = 1L;
    private static final Long OWNER_ID = 10L;
    private static final Long MEMBER_ID = 20L;
    private static final Long STRANGER_ID = 30L;

    private final PlaylistRepository playlistRepository = mock(PlaylistRepository.class);
    private final PlaylistMembershipRepository playlistMembershipRepository = mock(PlaylistMembershipRepository.class);
    private final PlaylistMapper playlistMapper = mock(PlaylistMapper.class);

    private final ApplicationEventPublisher eventPublisher = mock(ApplicationEventPublisher.class);

    private PlaylistService playlistService;
    private User owner;
    private User member;
    private User stranger;
    private Playlist publicPlaylist;

    @BeforeEach
    void setUp() {
        playlistService = new PlaylistService(
                playlistRepository, mock(SongRepository.class), playlistMapper, mock(SongMapper.class),
                new PlaylistAccessService(playlistMembershipRepository), playlistMembershipRepository,
                mock(PlaylistBanRepository.class), mock(SavedPlaylistRepository.class),
                mock(PlaylistRemovalService.class), mock(CatalogSeedingService.class),
                mock(SongMetadataService.class), mock(SongCatalogService.class), mock(ImportQuotaService.class), new InviteCodeGenerator(), eventPublisher);

        owner = userWithId(OWNER_ID);
        member = userWithId(MEMBER_ID);
        stranger = userWithId(STRANGER_ID);

        publicPlaylist = new Playlist();
        publicPlaylist.setId(PLAYLIST_ID);
        publicPlaylist.setOwner(owner);
        publicPlaylist.setPublic(true);
        publicPlaylist.setMemberships(new ArrayList<>());
        PlaylistMembership memberMembership = new PlaylistMembership();
        memberMembership.setPlaylist(publicPlaylist);
        memberMembership.setUser(member);
        memberMembership.setCanRead(true);
        publicPlaylist.getMemberships().add(memberMembership);

        when(playlistRepository.findById(PLAYLIST_ID)).thenReturn(Optional.of(publicPlaylist));
        when(playlistMembershipRepository.findByPlaylistIdAndUserId(PLAYLIST_ID, MEMBER_ID))
                .thenReturn(Optional.of(memberMembership));
        when(playlistMembershipRepository.findByPlaylistIdAndUserId(PLAYLIST_ID, STRANGER_ID))
                .thenReturn(Optional.empty());
        when(playlistMapper.toMemberDTO(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.anyBoolean()))
                .thenReturn(mock(PlaylistMemberDTO.class));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private static User userWithId(Long userId) {
        User user = new User();
        user.setId(userId);
        user.setUsername("user-" + userId);
        user.setRole(Role.USER);
        return user;
    }

    private void signInAs(User user) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null));
    }

    @Test
    void aNewPlaylistIsCountedWithoutItsOwner() {
        signInAs(owner);

        playlistService.createPlaylist();

        verify(eventPublisher).publishEvent(UsageEvent.of(AnalyticsEventType.PLAYLIST_CREATED));
    }

    @Test
    void aSignedInNonMemberCannotListTheMembersOfAPublicPlaylist() {
        signInAs(stranger);

        assertThatThrownBy(() -> playlistService.getMembers(PLAYLIST_ID))
                .isInstanceOf(AccessDeniedException.class);

        verify(playlistMapper, never()).toMemberDTO(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.anyBoolean());
    }

    @Test
    void aMemberCanListTheMembersOfAPublicPlaylist() {
        signInAs(member);

        assertThat(playlistService.getMembers(PLAYLIST_ID)).hasSize(1);
    }

    @Test
    void theOwnerCanListTheMembersOfAPublicPlaylist() {
        signInAs(owner);

        assertThat(playlistService.getMembers(PLAYLIST_ID)).hasSize(1);
    }
}

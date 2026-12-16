package org.dariusturcu.backend.model.mapper;

import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.playlist.PlaylistDetailDTO;
import org.dariusturcu.backend.model.playlist.PlaylistInvitePreviewDTO;
import org.dariusturcu.backend.model.playlist.PlaylistMembership;
import org.dariusturcu.backend.model.playlist.PlaylistPreviewSong;
import org.dariusturcu.backend.model.playlist.PlaylistSongCount;
import org.dariusturcu.backend.model.playlist.PlaylistSummaryDTO;
import org.dariusturcu.backend.model.playlist.UpdatePlaylistRequest;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class PlaylistMapperTest {

    @Test
    void detailIncludesCreationTimeWithoutInventingLegacyDates() {
        User owner = new User();
        owner.setId(OWNER_ID);
        Playlist playlist = new Playlist();
        playlist.setOwner(owner);
        assertThat(playlistMapper.toDetailDTO(playlist).createdAt()).isNull();
        Instant createdAt = Instant.parse("2026-10-09T10:00:00Z");
        playlist.setCreatedAt(createdAt);
        assertThat(playlistMapper.toDetailDTO(playlist).createdAt()).isEqualTo(createdAt);
    }

    private static final Long OWNER_ID = 10L;
    private static final Long MEMBER_ID = 20L;
    private static final Long STRANGER_ID = 30L;
    private static final Long PLAYLIST_ID = 40L;
    private static final Long EMPTY_PLAYLIST_ID = 41L;

    private final PlaylistRepository playlistRepository = mock(PlaylistRepository.class);
    private final PlaylistMapper playlistMapper = new PlaylistMapper(new SongMapper(), playlistRepository);

    private PlaylistMembership membershipFor(User user, String displayName) {
        PlaylistMembership membership = new PlaylistMembership();
        membership.setUser(user);
        membership.setDisplayName(displayName);
        membership.setCanRead(true);
        membership.setCanWrite(true);
        membership.setCanDelete(true);
        membership.setJoinedAt(Instant.now());
        return membership;
    }

    private Playlist playlistWithOwnerAndMember() {
        User owner = new User();
        owner.setId(OWNER_ID);
        owner.setUsername("owner-user");
        User member = new User();
        member.setId(MEMBER_ID);
        member.setUsername("member-user");
        Playlist playlist = new Playlist();
        playlist.setOwner(owner);
        playlist.setInviteCode("ABCDEFGH");
        playlist.addMembership(membershipFor(owner, "Owner"));
        playlist.addMembership(membershipFor(member, "Member"));
        return playlist;
    }

    @Test
    void detailForAMemberKeepsTheInviteCodeAndTheMemberList() {
        PlaylistDetailDTO detail = playlistMapper.toDetailDTOForViewer(playlistWithOwnerAndMember(), MEMBER_ID);

        assertThat(detail.inviteCode()).isEqualTo("ABCDEFGH");
        assertThat(detail.members()).hasSize(2);
    }

    @Test
    void detailForTheOwnerKeepsTheInviteCodeAndTheMemberList() {
        PlaylistDetailDTO detail = playlistMapper.toDetailDTOForViewer(playlistWithOwnerAndMember(), OWNER_ID);

        assertThat(detail.inviteCode()).isEqualTo("ABCDEFGH");
        assertThat(detail.members()).hasSize(2);
    }

    @Test
    void detailForAStrangerHidesTheInviteCodeAndListsOnlyTheOwner() {
        PlaylistDetailDTO detail = playlistMapper.toDetailDTOForViewer(playlistWithOwnerAndMember(), STRANGER_ID);

        assertThat(detail.inviteCode()).isNull();
        assertThat(detail.members()).hasSize(1);
        assertThat(detail.members()).allMatch(memberDto -> memberDto.owner());
    }

    @Test
    void toInvitePreviewDTOCarriesTheNameColorSongCountAndFlagsEachMembersOwnerStatus() {
        User owner = new User();
        owner.setId(OWNER_ID);
        owner.setUsername("owner-user");

        User member = new User();
        member.setId(MEMBER_ID);
        member.setUsername("member-user");

        Playlist playlist = new Playlist();
        playlist.setName("Midnight Radio");
        playlist.setColor("cba6f7");
        playlist.setOwner(owner);
        playlist.setId(PLAYLIST_ID);
        when(playlistRepository.countSongs(PLAYLIST_ID)).thenReturn(2L);
        playlist.getMemberships().add(membershipFor(owner, "Owner"));
        playlist.getMemberships().add(membershipFor(member, "Member"));

        PlaylistInvitePreviewDTO preview = playlistMapper.toInvitePreviewDTO(playlist);

        assertThat(preview.name()).isEqualTo("Midnight Radio");
        assertThat(preview.color()).isEqualTo("cba6f7");
        assertThat(preview.songCount()).isEqualTo(2);
        assertThat(preview.members()).hasSize(2);
        assertThat(preview.members().get(0).owner()).isTrue();
        assertThat(preview.members().get(1).owner()).isFalse();
    }

    @Test
    void summariesTakeCountsAndCoversFromTheRepositoryWithoutReadingSongs() {
        User owner = new User();
        owner.setId(OWNER_ID);
        Playlist filled = new Playlist();
        filled.setId(PLAYLIST_ID);
        filled.setOwner(owner);
        filled.setSongs(null);
        Playlist empty = new Playlist();
        empty.setId(EMPTY_PLAYLIST_ID);
        empty.setOwner(owner);
        empty.setSongs(null);
        PlaylistPreviewSong previewSong = mock(PlaylistPreviewSong.class);
        when(previewSong.getPlaylistId()).thenReturn(PLAYLIST_ID);
        when(previewSong.getYoutubeId()).thenReturn("cover-video");
        when(playlistRepository.countSongsByPlaylistIds(List.of(PLAYLIST_ID, EMPTY_PLAYLIST_ID)))
                .thenReturn(List.of(new PlaylistSongCount(PLAYLIST_ID, 500)));
        when(playlistRepository.findPreviewSongs(List.of(PLAYLIST_ID, EMPTY_PLAYLIST_ID), 4))
                .thenReturn(List.of(previewSong));

        List<PlaylistSummaryDTO> summaries = playlistMapper.toSummaryDTOs(List.of(filled, empty), OWNER_ID);

        assertThat(summaries).extracting(PlaylistSummaryDTO::songCount).containsExactly(500, 0);
        assertThat(summaries).extracting(PlaylistSummaryDTO::previewYoutubeIds)
                .containsExactly(List.of("cover-video"), List.of());
    }

    @Test
    void toDetailDTOCarriesTheDescription() {
        User owner = new User();
        owner.setId(OWNER_ID);
        owner.setUsername("owner-user");

        Playlist playlist = new Playlist();
        playlist.setName("Midnight Radio");
        playlist.setColor("cba6f7");
        playlist.setDescription("Late-night driving songs");
        playlist.setInviteCode("invite-code");
        playlist.setOwner(owner);
        playlist.getMemberships().add(membershipFor(owner, "Owner"));

        PlaylistDetailDTO detail = playlistMapper.toDetailDTO(playlist);

        assertThat(detail.description()).isEqualTo("Late-night driving songs");
    }

    @Test
    void updateEntitySetsTheDescription() {
        Playlist playlist = new Playlist();
        playlist.setDescription("Old description");

        playlistMapper.updateEntity(playlist, new UpdatePlaylistRequest(null, null, "New description"));

        assertThat(playlist.getDescription()).isEqualTo("New description");
    }

    @Test
    void updateEntityClearsTheDescriptionOnABlankValue() {
        Playlist playlist = new Playlist();
        playlist.setDescription("Old description");

        playlistMapper.updateEntity(playlist, new UpdatePlaylistRequest(null, null, "   "));

        assertThat(playlist.getDescription()).isNull();
    }

    @Test
    void updateEntityLeavesTheDescriptionUntouchedWhenNotProvided() {
        Playlist playlist = new Playlist();
        playlist.setDescription("Unchanged description");

        playlistMapper.updateEntity(playlist, new UpdatePlaylistRequest("New name", null, null));

        assertThat(playlist.getDescription()).isEqualTo("Unchanged description");
    }
}

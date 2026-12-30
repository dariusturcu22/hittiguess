package org.dariusturcu.backend.service;

import org.dariusturcu.backend.repository.BlockedVideoRepository;
import org.dariusturcu.backend.model.mapper.PlaylistMapper;
import org.dariusturcu.backend.model.mapper.SongMapper;
import org.dariusturcu.backend.model.mapper.UserMapper;
import org.dariusturcu.backend.model.playlist.ImportFromPlaylistResultDTO;
import org.dariusturcu.backend.model.playlist.JoinPlaylistRequest;
import org.dariusturcu.backend.model.playlist.Playlist;
import org.dariusturcu.backend.model.song.ArtistRole;
import org.dariusturcu.backend.model.song.Song;
import org.dariusturcu.backend.model.song.SongArtist;
import org.dariusturcu.backend.model.song.UpdateSongRequest;
import org.dariusturcu.backend.model.song.VerificationStatus;
import org.dariusturcu.backend.model.playlist.PlaylistMembership;
import org.dariusturcu.backend.model.song.SongDTO;
import org.dariusturcu.backend.model.song.CreateSongRequest;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.PlaylistBanRepository;
import org.dariusturcu.backend.repository.PlaylistMembershipRepository;
import org.dariusturcu.backend.repository.PlaylistRepository;
import org.dariusturcu.backend.repository.SavedPlaylistRepository;
import org.dariusturcu.backend.repository.SongRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.UserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.boot.security.oauth2.client.autoconfigure.OAuth2ClientAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Bean;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Exercises PlaylistImportService against Postgres using a minimal JPA context.
 */
@Testcontainers
@SpringBootTest(classes = PlaylistImportIntegrationTest.JpaTestConfig.class)
@Transactional
class PlaylistImportIntegrationTest {

    @Configuration
    @EnableAutoConfiguration(exclude = OAuth2ClientAutoConfiguration.class)
    @EntityScan("org.dariusturcu.backend.model")
    @EnableJpaRepositories(basePackageClasses = SongRepository.class)
    static class JpaTestConfig {
        @Bean
        SongMapper songMapper() {
            return new SongMapper();
        }

        @Bean
        PlaylistMapper playlistMapper(SongMapper songMapper, PlaylistRepository playlistRepository) {
            return new PlaylistMapper(songMapper, playlistRepository);
        }

        @Bean
        UserMapper userMapper() {
            return new UserMapper(new org.dariusturcu.backend.service.RemotePlayModeAllowlist(org.dariusturcu.backend.service.RemotePlayModeAllowlist.ALL_ACCOUNTS));
        }

        @Bean
        PlaylistAccessService playlistAccessService(PlaylistMembershipRepository playlistMembershipRepository) {
            return new PlaylistAccessService(playlistMembershipRepository);
        }

        @Bean
        PlaylistImportService playlistImportService(
                PlaylistRepository playlistRepository,
                PlaylistAccessService playlistAccessService,
                SongRepository songRepository) {
            return new PlaylistImportService(playlistRepository, playlistAccessService);
        }

        @Bean
        SongCatalogService songCatalogService(SongRepository songRepository,
                                              org.dariusturcu.backend.repository.AlternateYoutubeIdRepository alternateYoutubeIdRepository,
                org.dariusturcu.backend.repository.BlockedVideoRepository blockedVideoRepository) {
            return new SongCatalogService(songRepository, alternateYoutubeIdRepository, blockedVideoRepository);
        }

        @Bean
        PlaylistRemovalService playlistRemovalService(
                PlaylistRepository playlistRepository,
                SavedPlaylistRepository savedPlaylistRepository,
                PlaylistBanRepository playlistBanRepository) {
            return new PlaylistRemovalService(playlistRepository, savedPlaylistRepository, playlistBanRepository);
        }

        @Bean
        PlaylistService playlistService(
                PlaylistRepository playlistRepository,
                SongRepository songRepository,
                PlaylistMapper playlistMapper,
                SongMapper songMapper,
                PlaylistAccessService playlistAccessService,
                PlaylistMembershipRepository playlistMembershipRepository,
                PlaylistBanRepository playlistBanRepository,
                SavedPlaylistRepository savedPlaylistRepository,
                PlaylistRemovalService playlistRemovalService,
                SongCatalogService songCatalogService) {
            return new PlaylistService(playlistRepository, songRepository, playlistMapper, songMapper,
                    playlistAccessService, playlistMembershipRepository, playlistBanRepository,
                    savedPlaylistRepository, playlistRemovalService, Mockito.mock(CatalogSeedingService.class),
                    Mockito.mock(SongMetadataService.class), songCatalogService,
                    Mockito.mock(ImportQuotaService.class), new InviteCodeGenerator(), event -> { });
        }
    }

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("pgvector/pgvector:pg18");

    @DynamicPropertySource
    static void configureDataSource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @Autowired
    private UserRepository userRepository;
    @Autowired
    private PlaylistRepository playlistRepository;
    @Autowired
    private SongRepository songRepository;
    @Autowired
    private PlaylistMembershipRepository playlistMembershipRepository;
    @Autowired
    private PlaylistImportService playlistImportService;
    @Autowired
    private PlaylistService playlistService;
    @PersistenceContext
    private EntityManager entityManager;

    private static final String KNOWN_YOUTUBE_ID = "dQw4w9WgXcQ";
    private static final int RACING_SONG_COUNT = 40;
    private static final int RACING_IMPORTS = 6;
    private static final long RACE_WAIT_SECONDS = 30;

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private User persistUser(String usernamePrefix) {
        User user = new User();
        user.setUsername(usernamePrefix + "-" + UUID.randomUUID());
        user.setEmail(usernamePrefix + "-" + UUID.randomUUID() + "@example.com");
        user.setAuthProvider(AuthProvider.LOCAL);
        user.setRole(Role.USER);
        return userRepository.save(user);
    }

    private void actAs(User user) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(user), null, null));
    }

    private Playlist persistPlaylist(User owner, String inviteCode) {
        Playlist playlist = new Playlist();
        playlist.setName("Playlist " + inviteCode);
        playlist.setInviteCode(inviteCode);
        playlist.setOwner(owner);
        return playlistRepository.save(playlist);
    }

    private Song persistSong(User addedBy, String title) {
        Song song = new Song();
        song.setTitle(title);
        song.setReleaseYear(2000);
        song.setYoutubeId(KNOWN_YOUTUBE_ID);
        song.setAddedBy(addedBy);
        return songRepository.save(song);
    }

    private void linkSong(Playlist playlist, Song song) {
        playlist.addSong(song);
        playlistRepository.save(playlist);
    }

    // Linking writes the join table directly, so the loaded collection is read again.
    private Playlist reload(Long playlistId) {
        entityManager.flush();
        entityManager.clear();
        return playlistRepository.findById(playlistId).orElseThrow();
    }

    @Test
    void importsEverySourceSongIntoAnEmptyTarget() {
        User owner = persistUser("owner");
        actAs(owner);

        Playlist source = persistPlaylist(owner, "SRCFULL1");
        Playlist target = persistPlaylist(owner, "TGTEMPT1");
        Song firstSong = persistSong(owner, "First");
        Song secondSong = persistSong(owner, "Second");
        linkSong(source, firstSong);
        linkSong(source, secondSong);

        ImportFromPlaylistResultDTO result =
                playlistImportService.importFromPlaylist(target.getId(), source.getId());

        assertThat(result.importedCount()).isEqualTo(2);
        assertThat(result.skippedCount()).isZero();
        assertThat(reload(target.getId()).getSongs())
                .extracting(Song::getId)
                .containsExactlyInAnyOrder(firstSong.getId(), secondSong.getId());
    }

    @Test
    void skipsSongsAlreadyPresentInTheTarget() {
        User owner = persistUser("owner");
        actAs(owner);

        Playlist source = persistPlaylist(owner, "SRCOVER1");
        Playlist target = persistPlaylist(owner, "TGTOVER1");
        Song sharedSong = persistSong(owner, "Shared");
        Song sourceOnlySong = persistSong(owner, "Source Only");
        linkSong(source, sharedSong);
        linkSong(source, sourceOnlySong);
        linkSong(target, sharedSong);

        ImportFromPlaylistResultDTO result =
                playlistImportService.importFromPlaylist(target.getId(), source.getId());

        assertThat(result.importedCount()).isEqualTo(1);
        assertThat(result.skippedCount()).isEqualTo(1);
        assertThat(reload(target.getId()).getSongs())
                .extracting(Song::getId)
                .containsExactlyInAnyOrder(sharedSong.getId(), sourceOnlySong.getId());
    }

    @Test
    void linksSongsByIdForCallersWithoutManagedEntities() {
        User owner = persistUser("owner");
        Playlist target = persistPlaylist(owner, "TGTIDS01");
        Song song = persistSong(owner, "ById");
        entityManager.clear();
        actAs(owner);

        playlistImportService.addResolvedSongIds(target.getId(), List.of(song.getId()));

        assertThat(reload(target.getId()).getSongs())
                .extracting(Song::getId)
                .containsExactly(song.getId());
    }

    @Test
    void deletePlaylistWithSongsUnlinksThemWithoutDeletingSongs() {
        User owner = persistUser("owner");
        actAs(owner);
        Playlist playlist = persistPlaylist(owner, "TGTDEL01");
        Song song = persistSong(owner, "Doomed");
        linkSong(playlist, song);

        playlistService.deletePlaylist(playlist.getId());

        assertThat(playlistRepository.findById(playlist.getId())).isEmpty();
        assertThat(songRepository.findById(song.getId())).isPresent();
    }

    @Test
    void anEditedSongKeepsItsNewArtistAndTitle() {
        User owner = persistUser("owner");
        actAs(owner);
        Playlist playlist = persistPlaylist(owner, "TGTEDIT1");
        Song song = persistSong(owner, "Old title");
        song.setVerificationStatus(VerificationStatus.MANUAL_ENTRY);
        SongArtist oldArtist = new SongArtist();
        oldArtist.setSong(song);
        oldArtist.setName("Old artist");
        oldArtist.setRole(ArtistRole.MAIN);
        oldArtist.setDisplayOrder(0);
        song.getArtists().add(oldArtist);
        linkSong(playlist, song);
        reload(playlist.getId());

        playlistService.updateSong(playlist.getId(), song.getId(),
                new UpdateSongRequest("New artist", "New title", 1999, KNOWN_YOUTUBE_ID, null, null));
        reload(playlist.getId());

        Song editedSong = songRepository.findById(song.getId()).orElseThrow();
        assertThat(editedSong.getTitle()).isEqualTo("New title");
        assertThat(editedSong.getArtists()).extracting(SongArtist::getName).containsExactly("New artist");
    }

    @Test
    void rejectsARequesterWithoutWriteAccessToTheTarget() {
        User targetOwner = persistUser("target-owner");
        User sourceOwner = persistUser("source-owner");

        actAs(targetOwner);
        Playlist target = persistPlaylist(targetOwner, "TGTPROT1");
        String targetInviteCode = target.getInviteCode();

        actAs(sourceOwner);
        Playlist source = persistPlaylist(sourceOwner, "SRCOWN01");
        Song song = persistSong(sourceOwner, "Song");
        linkSong(source, song);

        playlistService.joinPlaylist(targetInviteCode, new JoinPlaylistRequest("Guest", null));

        var membership = playlistMembershipRepository
                .findByPlaylistIdAndUserId(target.getId(), sourceOwner.getId()).orElseThrow();
        membership.setCanWrite(false);
        playlistMembershipRepository.save(membership);

        actAs(sourceOwner);
        Long targetId = target.getId();
        Long sourceId = source.getId();
        assertThatThrownBy(() -> playlistImportService.importFromPlaylist(targetId, sourceId))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void rejectsASourceTheRequesterCannotRead() {
        User sourceOwner = persistUser("source-owner");
        User importer = persistUser("importer");

        actAs(sourceOwner);
        Playlist source = persistPlaylist(sourceOwner, "SRCPRIV1");
        Song song = persistSong(sourceOwner, "Private Song");
        linkSong(source, song);

        actAs(importer);
        Playlist target = persistPlaylist(importer, "TGTOWN01");

        Long targetId = target.getId();
        Long sourceId = source.getId();
        assertThatThrownBy(() -> playlistImportService.importFromPlaylist(targetId, sourceId))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void importsFromAPublicPlaylistTheRequesterNeitherOwnsNorIsAMemberOf() {
        User sourceOwner = persistUser("source-owner");
        User importer = persistUser("importer");

        actAs(sourceOwner);
        Playlist source = persistPlaylist(sourceOwner, "SRCPUB01");
        source.setPublic(true);
        playlistRepository.save(source);
        Song song = persistSong(sourceOwner, "Public Song");
        linkSong(source, song);

        actAs(importer);
        Playlist target = persistPlaylist(importer, "TGTPUB01");

        ImportFromPlaylistResultDTO result =
                playlistImportService.importFromPlaylist(target.getId(), source.getId());

        assertThat(result.importedCount()).isEqualTo(1);
        assertThat(reload(target.getId()).getSongs())
                .extracting(Song::getId)
                .containsExactly(song.getId());
    }

    @Test
    void importsNothingFromAnEmptySource() {
        User owner = persistUser("owner");
        actAs(owner);

        Playlist source = persistPlaylist(owner, "SRCNONE1");
        Playlist target = persistPlaylist(owner, "TGTNONE1");

        ImportFromPlaylistResultDTO result =
                playlistImportService.importFromPlaylist(target.getId(), source.getId());

        assertThat(result.importedCount()).isZero();
        assertThat(result.skippedCount()).isZero();
        assertThat(reload(target.getId()).getSongs()).isEmpty();
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void concurrentImportsOfOverlappingSongsLinkEachSongOnce() throws Exception {
        User owner = persistUser("racing-owner");
        actAs(owner);
        Playlist source = persistPlaylist(owner, "SRCRACE1");
        Playlist target = persistPlaylist(owner, "TGTRACE1");
        List<Long> songIds = IntStream.range(0, RACING_SONG_COUNT)
                .mapToObj(position -> persistSong(owner, "Racing " + position).getId())
                .toList();
        playlistImportService.addResolvedSongIds(source.getId(), songIds);
        CyclicBarrier allImportsStarted = new CyclicBarrier(RACING_IMPORTS);

        try (ExecutorService imports = Executors.newFixedThreadPool(RACING_IMPORTS)) {
            List<Future<?>> results = IntStream.range(0, RACING_IMPORTS).<Future<?>>mapToObj(position -> imports.submit(() -> {
                actAs(owner);
                try {
                    allImportsStarted.await(RACE_WAIT_SECONDS, TimeUnit.SECONDS);
                    if (position % 2 == 0) {
                        playlistImportService.addResolvedSongIds(target.getId(), songIds.reversed());
                    } else {
                        playlistImportService.importFromPlaylist(target.getId(), source.getId());
                    }
                } finally {
                    SecurityContextHolder.clearContext();
                }
                return null;
            })).toList();
            for (Future<?> result : results) {
                result.get(RACE_WAIT_SECONDS, TimeUnit.SECONDS);
            }
        }

        assertThat(playlistRepository.countSongs(target.getId())).isEqualTo(RACING_SONG_COUNT);
    }

    @Test
    void aSeededSongShowsWhoAddedItToThePlaylist() {
        User owner = persistUser("owner");
        Playlist playlist = persistPlaylist(owner, "TGTADD01");
        Song seededSong = persistSong(null, "Seeded");
        actAs(owner);

        SongDTO createdSong = playlistService.createSong(playlist.getId(), requestFor(seededSong));

        assertThat(createdSong.id()).isEqualTo(seededSong.getId());
        assertThat(createdSong.addedBy().username()).isEqualTo(owner.getUsername());
        assertThat(shownAdder(playlist, seededSong)).isEqualTo(owner.getUsername());
    }

    @Test
    void eachPlaylistNamesItsOwnAdder() {
        User firstOwner = persistUser("first");
        User secondOwner = persistUser("second");
        Playlist firstPlaylist = persistPlaylist(firstOwner, "TGTADD02");
        Playlist secondPlaylist = persistPlaylist(secondOwner, "TGTADD03");
        firstPlaylist.setPublic(true);
        Song song = persistSong(firstOwner, "Shared");
        actAs(firstOwner);
        playlistImportService.addResolvedSongIds(firstPlaylist.getId(), List.of(song.getId()));
        actAs(secondOwner);
        playlistImportService.importFromPlaylist(secondPlaylist.getId(), firstPlaylist.getId());

        assertThat(shownAdder(secondPlaylist, song)).isEqualTo(secondOwner.getUsername());
        actAs(firstOwner);
        assertThat(shownAdder(firstPlaylist, song)).isEqualTo(firstOwner.getUsername());
    }

    @Test
    void laterChangesKeepTheFirstAdderOfEverySong() {
        User owner = persistUser("owner");
        User member = persistUser("member");
        Playlist playlist = persistPlaylist(owner, "TGTADD04");
        playlist.addMembership(writingMember(member));
        playlistRepository.save(playlist);
        Song firstSong = persistSong(null, "First");
        Song secondSong = persistSong(null, "Second");
        secondSong.setYoutubeId("abcdefghijk");
        actAs(owner);
        playlistImportService.addResolvedSongIds(playlist.getId(), List.of(firstSong.getId()));
        actAs(member);

        playlistService.createSong(playlist.getId(), requestFor(firstSong));
        playlistService.createSong(playlist.getId(), requestFor(secondSong));

        assertThat(shownAdder(playlist, firstSong)).isEqualTo(owner.getUsername());
        assertThat(shownAdder(playlist, secondSong)).isEqualTo(member.getUsername());
    }

    @Test
    void aSongOfADeletedAccountStaysWithoutAName() {
        User owner = persistUser("owner");
        Playlist playlist = persistPlaylist(owner, "TGTADD05");
        User formerMember = persistUser("former");
        Song song = persistSong(null, "Kept");
        playlistRepository.linkSongs(playlist.getId(), List.of(song.getId()), formerMember.getId());
        userRepository.delete(formerMember);
        entityManager.flush();
        actAs(owner);

        assertThat(playlistService.getSong(playlist.getId(), song.getId()).addedBy()).isNull();
    }

    private String shownAdder(Playlist playlist, Song song) {
        entityManager.flush();
        entityManager.clear();
        String shownOnSongPage = playlistService.getSong(playlist.getId(), song.getId()).addedBy().username();
        assertThat(playlistService.getSongs(playlist.getId(), 0, RACING_SONG_COUNT, "").items())
                .filteredOn(listedSong -> listedSong.id().equals(song.getId()))
                .extracting(listedSong -> listedSong.addedBy().username())
                .containsExactly(shownOnSongPage);
        return shownOnSongPage;
    }

    private static PlaylistMembership writingMember(User user) {
        PlaylistMembership membership = new PlaylistMembership();
        membership.setUser(user);
        membership.setDisplayName(user.getUsername());
        membership.setCanRead(true);
        membership.setCanWrite(true);
        membership.setJoinedAt(Instant.now());
        return membership;
    }

    private static CreateSongRequest requestFor(Song song) {
        return new CreateSongRequest("Artist", song.getTitle(), song.getReleaseYear(), song.getYoutubeId(), "abcdef", null, null);
    }
}

package org.dariusturcu.backend.service;

import org.dariusturcu.backend.exception.RateLimitExceededException;
import org.dariusturcu.backend.model.ai.AiResponse;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.security.UserPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class SongMetadataServiceTest {

    private static final Long CURRENT_USER_ID = 7L;
    private static final String YOUTUBE_URL = "https://youtube.com/watch?v=dQw4w9WgXcQ";
    private static final String RESOLVE_ENDPOINT = "/metadata/resolve";

    private MockRestServiceServer mockServer;
    private SongMetadataService songMetadataService;
    private final SongCatalogService songCatalogService = org.mockito.Mockito.mock(SongCatalogService.class);
    private final ImportQuotaService importQuotaService = org.mockito.Mockito.mock(ImportQuotaService.class);

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder();
        mockServer = MockRestServiceServer.bindTo(builder).build();
        songMetadataService = new SongMetadataService(builder.build(), songCatalogService, importQuotaService);

        User currentUser = new User();
        currentUser.setId(CURRENT_USER_ID);
        currentUser.setUsername("current-user");
        currentUser.setRole(Role.USER);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new UserPrincipal(currentUser), null, null)
        );
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private void expectResolveCallReturning(String jsonBody) {
        mockServer.expect(requestTo(org.hamcrest.Matchers.endsWith(RESOLVE_ENDPOINT)))
                .andExpect(method(org.springframework.http.HttpMethod.POST))
                .andRespond(withSuccess(jsonBody, MediaType.APPLICATION_JSON));
    }

    @Test
    void successfulResolutionPassesThroughContent() {
        expectResolveCallReturning("""
                {"status":"SUCCESS","model":"fixture-model","content":{
                  "title":"Title","main_artists":["Artist"],"featured_artists":["Guest"],"release_year":1999,
                  "color":"8B5CF6",
                  "confidence":"high","source":"MusicBrainz","reasoning":"Matched."}}
                """);

        AiResponse result = songMetadataService.fetchMetadata(YOUTUBE_URL);

        assertThat(result.status()).isEqualTo("SUCCESS");
        assertThat(result.content()).isNotNull();
        assertThat(result.content().title()).isEqualTo("Title");
        assertThat(result.content().mainArtists()).containsExactly("Artist");
        assertThat(result.content().featuredArtists()).containsExactly("Guest");
        assertThat(result.rejectionReason()).isNull();
        assertThat(songMetadataService.findCachedPreview("dQw4w9WgXcQ")).contains(result);
        verify(songCatalogService, never()).persist(any(), any(), any());
        mockServer.verify();
    }

    @Test
    void verifiedPreviewImmediatelyPersistsTheServerResultForTheCurrentUser() {
        expectResolveCallReturning("""
                {"status":"SUCCESS","model":"model","content":{
                  "title":"Title","main_artists":["Artist"],"featured_artists":[],"release_year":1999,
                  "color":"8B5CF6","confidence":"high","source":"sources","reasoning":"Agreement",
                  "verification_status":"VERIFIED","canonical_song_id":null}}
                """);

        AiResponse result = songMetadataService.fetchMetadata(YOUTUBE_URL);

        verify(songCatalogService).persist(eq("dQw4w9WgXcQ"), eq(result.content()),
                eq(org.dariusturcu.backend.security.util.SecurityUtils.getCurrentUser()));
        mockServer.verify();
    }

    @Test
    void duplicateIdentitySurvivesTheAiWireFormatConversion() {
        Long matchedSongId = 42L;
        expectResolveCallReturning("""
                {"status":"SUCCESS","model":"model","content":{
                  "title":"Title","main_artists":["Artist"],"featured_artists":[],"release_year":1999,
                  "color":"8B5CF6","confidence":"high","source":"pgvector-duplicate-match",
                  "reasoning":"Matched","verification_status":"VERIFIED","canonical_song_id":%s}}
                """.formatted(matchedSongId));

        AiResponse result = songMetadataService.fetchMetadata(YOUTUBE_URL);

        assertThat(result.content().canonicalSongId()).isEqualTo(matchedSongId);
        verify(songCatalogService).persist(eq("dQw4w9WgXcQ"), eq(result.content()), any(User.class));
        mockServer.verify();
    }

    @Test
    void rejectedResolutionCarriesReasonAndDetailWithoutContent() {
        String detail = "The submission's YouTube text was flagged as a prompt-injection attempt.";
        expectResolveCallReturning("""
                {"status":"REJECTED","model":"fixture-model","content":null,
                 "rejection_reason":"PROMPT_INJECTION",
                 "rejection_detail":"%s"}
                """.formatted(detail));

        AiResponse result = songMetadataService.fetchMetadata(YOUTUBE_URL);

        assertThat(result.status()).isEqualTo("REJECTED");
        assertThat(result.content()).isNull();
        assertThat(result.rejectionReason()).isEqualTo("PROMPT_INJECTION");
        assertThat(result.rejectionDetail()).isEqualTo(detail);
        mockServer.verify();
    }

    @Test
    void errorStatusFromAiServiceMapsToError() {
        expectResolveCallReturning("""
                {"status":"ERROR","model":"fixture-model","content":null}
                """);

        AiResponse result = songMetadataService.fetchMetadata(YOUTUBE_URL);

        assertThat(result.status()).isEqualTo("ERROR");
        assertThat(result.content()).isNull();
        assertThat(result.rejectionReason()).isNull();
        assertThat(result.rejectionDetail()).isNull();
        mockServer.verify();
    }

    @Test
    void transportFailureMapsToError() {
        mockServer.expect(requestTo(org.hamcrest.Matchers.endsWith(RESOLVE_ENDPOINT)))
                .andRespond(withServerError());

        AiResponse result = songMetadataService.fetchMetadata(YOUTUBE_URL);

        assertThat(result.status()).isEqualTo("ERROR");
        assertThat(result.content()).isNull();
        mockServer.verify();
    }

    @Test
    void aLookupReservesOneDailySongLookupForTheCurrentUser() {
        expectResolveCallReturning("""
                {"status":"ERROR","model":"fixture-model","content":null}
                """);

        songMetadataService.fetchMetadata(YOUTUBE_URL);

        verify(importQuotaService).reserveSongLookup(CURRENT_USER_ID);
        mockServer.verify();
    }

    @Test
    void aLookupOverTheDailyLimitIsRefusedBeforeTheAiServiceIsCalled() {
        doThrow(new RateLimitExceededException("limit")).when(importQuotaService).reserveSongLookup(CURRENT_USER_ID);

        assertThatThrownBy(() -> songMetadataService.fetchMetadata(YOUTUBE_URL))
                .isInstanceOf(RateLimitExceededException.class);

        mockServer.verify();
    }

    @Test
    void anInvalidLinkDoesNotUseUpTheDailyLimit() {
        assertThatThrownBy(() -> songMetadataService.fetchMetadata("not a youtube link"))
                .isInstanceOf(ResponseStatusException.class);

        verify(importQuotaService, never()).reserveSongLookup(any());
    }

    @Test
    void aBlockedVideoIsRefusedBeforeReservingQuotaOrCallingAi() {
        doThrow(new org.dariusturcu.backend.exception.ConflictException("blocked"))
                .when(songCatalogService).requireNotBlocked("dQw4w9WgXcQ");

        assertThatThrownBy(() -> songMetadataService.fetchMetadata(YOUTUBE_URL))
                .isInstanceOf(org.dariusturcu.backend.exception.ConflictException.class);

        verify(importQuotaService, never()).reserveSongLookup(any());
        mockServer.verify();
    }
}

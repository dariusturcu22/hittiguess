package org.dariusturcu.backend.controller;

import org.dariusturcu.backend.service.SongMetadataService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class SongMetadataControllerTest {

    private static final String LOOKUP_PATH = "/api/metadata/song";
    private static final String YOUTUBE_URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    private static final String OVERSIZED_URL = "https://www.youtube.com/watch?v=" + "a".repeat(2001);

    private final SongMetadataService songMetadataService = mock(SongMetadataService.class);
    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.standaloneSetup(new SongMetadataController(songMetadataService)).build();
    }

    @Test
    void theLookupIsAPostThatReadsTheLinkFromTheBody() throws Exception {
        mockMvc.perform(post(LOOKUP_PATH)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"youtubeUrl\":\"" + YOUTUBE_URL + "\"}"))
                .andExpect(status().isOk());

        verify(songMetadataService).fetchMetadata(YOUTUBE_URL);
    }

    @Test
    void theLookupIsNotReachableWithAGetRequest() throws Exception {
        mockMvc.perform(get(LOOKUP_PATH).param("youtubeUrl", YOUTUBE_URL))
                .andExpect(status().isMethodNotAllowed());

        verify(songMetadataService, never()).fetchMetadata(any());
    }

    @Test
    void aBlankOrOversizedLinkIsRejectedBeforeTheLookupRuns() throws Exception {
        mockMvc.perform(post(LOOKUP_PATH).contentType(MediaType.APPLICATION_JSON).content("{\"youtubeUrl\":\" \"}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post(LOOKUP_PATH).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"youtubeUrl\":\"" + OVERSIZED_URL + "\"}"))
                .andExpect(status().isBadRequest());

        verify(songMetadataService, never()).fetchMetadata(any());
    }
}

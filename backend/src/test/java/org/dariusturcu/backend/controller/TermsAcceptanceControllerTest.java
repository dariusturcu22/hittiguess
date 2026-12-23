package org.dariusturcu.backend.controller;

import org.dariusturcu.backend.service.EmailChangeService;
import org.dariusturcu.backend.service.PersonalDataExportService;
import org.dariusturcu.backend.service.PlaylistService;
import org.dariusturcu.backend.service.UserService;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class TermsAcceptanceControllerTest {

    private final UserService userService = mock(UserService.class);
    private final MockMvc mockMvc = MockMvcBuilders
            .standaloneSetup(new UserController(
                    userService,
                    mock(PlaylistService.class),
                    mock(PersonalDataExportService.class),
                    mock(EmailChangeService.class)))
            .build();

    @Test
    void acceptCurrentTermsRecordsConsentAndReturnsNoContent() throws Exception {
        mockMvc.perform(post("/api/users/me/accept-terms"))
                .andExpect(status().isNoContent());

        verify(userService).acceptCurrentTerms();
    }
}

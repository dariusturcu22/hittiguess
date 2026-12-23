package org.dariusturcu.backend.controller;

import org.dariusturcu.backend.exception.GlobalExceptionHandler;
import org.dariusturcu.backend.model.auth.RegisterResult;
import org.dariusturcu.backend.security.util.JwtUtil;
import org.dariusturcu.backend.service.AuthService;
import org.dariusturcu.backend.service.RegistrationGate;
import org.dariusturcu.backend.service.TwoFactorService;
import org.dariusturcu.backend.util.CookieUtil;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The registration waitlist switch gates POST /auth/register before any account is created.
 */
class AuthControllerRegistrationTest {

    private static final String REGISTER_PATH = "/auth/register";
    private static final String REGISTER_BODY =
            "{\"username\":\"newplayer\",\"email\":\"new@example.com\",\"password\":\"secret1\",\"acceptedTerms\":true}";
    private static final String REGISTER_BODY_WITHOUT_TERMS =
            "{\"username\":\"newplayer\",\"email\":\"new@example.com\",\"password\":\"secret1\",\"acceptedTerms\":false}";

    private final AuthService authService = mock(AuthService.class);
    private final RegistrationGate registrationGate = new RegistrationGate(false);

    private final MockMvc mockMvc = MockMvcBuilders
            .standaloneSetup(new AuthController(authService, mock(TwoFactorService.class),
                    registrationGate, mock(CookieUtil.class), mock(JwtUtil.class),
                    mock(org.dariusturcu.backend.security.AllowedOriginPolicy.class)))
            .setControllerAdvice(new GlobalExceptionHandler())
            .build();

    @Test
    void registersAnAccountWhileTheWaitlistIsOff() throws Exception {
        when(authService.register(any())).thenReturn(new RegisterResult(1L, "newplayer", "new@example.com"));

        mockMvc.perform(post(REGISTER_PATH).contentType(MediaType.APPLICATION_JSON).content(REGISTER_BODY))
                .andExpect(status().isOk());

        verify(authService).register(any());
    }

    @Test
    void refusesRegistrationWithTheWaitlistMessageAndCreatesNoAccountWhileOn() throws Exception {
        registrationGate.setWaitlistEnabled(true);

        mockMvc.perform(post(REGISTER_PATH).contentType(MediaType.APPLICATION_JSON).content(REGISTER_BODY))
                .andExpect(status().isServiceUnavailable())
                .andExpect(content().string(org.hamcrest.Matchers.containsString(RegistrationGate.WAITLIST_MESSAGE)));

        verify(authService, never()).register(any());
    }

    @Test
    void refusesRegistrationWithoutAcceptedTerms() throws Exception {
        mockMvc.perform(post(REGISTER_PATH).contentType(MediaType.APPLICATION_JSON).content(REGISTER_BODY_WITHOUT_TERMS))
                .andExpect(status().isBadRequest());

        verify(authService, never()).register(any());
    }
}

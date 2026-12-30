package org.dariusturcu.backend.controller;

import org.dariusturcu.backend.exception.GlobalExceptionHandler;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.ratelimit.JoinCodeGuard;
import org.dariusturcu.backend.security.util.JwtUtil;
import org.dariusturcu.backend.service.GuestService;
import org.dariusturcu.backend.util.CookieUtil;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The code check and the join share one limit, so the check gives a guesser no extra tries. */
@ExtendWith(MockitoExtension.class)
class GuestCodeCheckLimitTest {

    private static final int MISSES_BEFORE_THE_LIMIT = 30;
    private static final int REPEATED_GOOD_CHECKS = 15;
    private static final String WRONG_CODE = "ZZZZ";
    private static final String GOOD_CODE = "KQXJ";

    @Mock
    private GuestService guestService;
    @Mock
    private CookieUtil cookieUtil;
    @Mock
    private JwtUtil jwtUtil;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        lenient().doThrow(new ResourceNotFoundException("unknown")).when(guestService).checkCode(eq(WRONG_CODE), any());
        mockMvc = MockMvcBuilders
                .standaloneSetup(new GuestController(guestService, cookieUtil, jwtUtil, new JoinCodeGuard()))
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    private ResultActions send(String path, String body) throws Exception {
        return mockMvc.perform(post(path).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ResultActions check(String code) throws Exception {
        return send("/api/guest/check-code", "{\"code\":\"" + code + "\"}");
    }

    @Test
    void wrongCodesReachTheLimitForTheCheckAndTheJoin() throws Exception {
        for (int miss = 0; miss < MISSES_BEFORE_THE_LIMIT; miss++) {
            check(WRONG_CODE).andExpect(status().isNotFound());
        }

        check(WRONG_CODE).andExpect(status().isTooManyRequests());
        send("/api/guest/join", "{\"code\":\"" + GOOD_CODE + "\",\"name\":\"Sam\",\"pictureId\":\"owl\"}")
                .andExpect(status().isTooManyRequests());
    }

    @Test
    void aGoodCodeCostsNothing() throws Exception {
        for (int repeat = 0; repeat < REPEATED_GOOD_CHECKS; repeat++) {
            check(GOOD_CODE).andExpect(status().isNoContent());
        }
    }

    @Test
    void anEmptyCodeIsRefused() throws Exception {
        check("").andExpect(status().isBadRequest());
    }
}

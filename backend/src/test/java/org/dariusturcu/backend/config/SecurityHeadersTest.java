package org.dariusturcu.backend.config;

import org.dariusturcu.backend.ratelimit.RateLimitTestSupport;
import org.dariusturcu.backend.ratelimit.RateLimitingFilter;
import org.dariusturcu.backend.security.JwtAuthenticationFilter;
import org.dariusturcu.backend.security.oauth2.CustomOAuth2UserService;
import org.dariusturcu.backend.security.oauth2.HttpCookieOAuth2AuthorizationRequestRepository;
import org.dariusturcu.backend.security.oauth2.OAuth2AuthenticationFailureHandler;
import org.dariusturcu.backend.security.oauth2.OAuth2AuthenticationSuccessHandler;
import org.dariusturcu.backend.security.oauth2.ReturnToOAuth2AuthorizationRequestResolver;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.security.oauth2.client.autoconfigure.OAuth2ClientAutoConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.ObjectMapper;

import java.util.List;

import static org.mockito.Mockito.mock;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(
        controllers = SecurityHeadersTest.ProbeController.class,
        excludeAutoConfiguration = OAuth2ClientAutoConfiguration.class)
@Import({SecurityHeadersTest.SecurityTestConfig.class, SecurityConfig.class})
class SecurityHeadersTest {

    private static final String PUBLIC_PROBE_PATH = "/api/enums/probe";
    private static final String PROTECTED_PROBE_PATH = "/api/playlists/1";
    private static final String EXPECTED_API_CONTENT_SECURITY_POLICY =
            "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
    private static final String EXPECTED_API_PERMISSIONS_POLICY =
            "camera=(), microphone=(), geolocation=()";
    private static final String EXPECTED_REFERRER_POLICY = "no-referrer";
    private static final String EXPECTED_CACHE_CONTROL =
            "no-cache, no-store, max-age=0, must-revalidate";

    @RestController
    static class ProbeController {
        @GetMapping(PUBLIC_PROBE_PATH)
        String publicProbe() {
            return "ok";
        }

        @GetMapping(PROTECTED_PROBE_PATH)
        String protectedProbe() {
            return "ok";
        }

        @GetMapping({"/swagger-ui/index.html", "/v3/api-docs"})
        String apiDocumentation() {
            return "ok";
        }
    }

    @Configuration
    @EnableWebSecurity
    static class SecurityTestConfig {
        @Bean
        ProbeController probeController() {
            return new ProbeController();
        }

        @Bean
        JwtAuthenticationFilter jwtAuthenticationFilter() {
            return new JwtAuthenticationFilter(
                    mock(org.dariusturcu.backend.security.util.JwtUtil.class),
                    new org.dariusturcu.backend.util.CookieUtil(),
                    mock(org.dariusturcu.backend.security.CustomUserDetailsService.class));
        }

        @Bean
        RateLimitingFilter rateLimitingFilter() {
            return new RateLimitingFilter(new ObjectMapper());
        }

        @Bean
        SecurityConfig securityConfig(
                JwtAuthenticationFilter jwtAuthenticationFilter,
                RateLimitingFilter rateLimitingFilter,
                UserDetailsService userDetailsService,
                CustomOAuth2UserService customOAuth2UserService,
                OAuth2AuthenticationSuccessHandler successHandler,
                OAuth2AuthenticationFailureHandler failureHandler,
                HttpCookieOAuth2AuthorizationRequestRepository authorizationRequestRepository,
                ReturnToOAuth2AuthorizationRequestResolver returnToAuthorizationRequestResolver,
                ObjectMapper objectMapper) {
            return new SecurityConfig(
                    jwtAuthenticationFilter,
                    rateLimitingFilter,
                    userDetailsService,
                    customOAuth2UserService,
                    successHandler,
                    failureHandler,
                    authorizationRequestRepository,
                    returnToAuthorizationRequestResolver,
                    objectMapper,
                    List.of("http://localhost:3000"), 8081);
        }

        @Bean
        UserDetailsService userDetailsService() {
            return mock(UserDetailsService.class);
        }

        @Bean
        CustomOAuth2UserService customOAuth2UserService() {
            return mock(CustomOAuth2UserService.class);
        }

        @Bean
        OAuth2AuthenticationSuccessHandler successHandler() {
            return mock(OAuth2AuthenticationSuccessHandler.class);
        }

        @Bean
        OAuth2AuthenticationFailureHandler failureHandler() {
            return mock(OAuth2AuthenticationFailureHandler.class);
        }

        @Bean
        HttpCookieOAuth2AuthorizationRequestRepository authorizationRequestRepository() {
            return mock(HttpCookieOAuth2AuthorizationRequestRepository.class);
        }

        @Bean
        ReturnToOAuth2AuthorizationRequestResolver returnToAuthorizationRequestResolver() {
            return mock(ReturnToOAuth2AuthorizationRequestResolver.class);
        }

        @Bean
        ClientRegistrationRepository clientRegistrationRepository() {
            return mock(ClientRegistrationRepository.class);
        }

        @Bean
        ObjectMapper objectMapper() {
            return new ObjectMapper();
        }
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private RateLimitingFilter rateLimitingFilter;

    @BeforeEach
    void resetRateLimits() {
        RateLimitTestSupport.reset(rateLimitingFilter);
    }

    @Test
    void publicApiResponseSendsSecurityHeaders() throws Exception {
        assertApiSecurityHeaders(mockMvc.perform(get(PUBLIC_PROBE_PATH))
                .andExpect(status().isOk()));
    }

    @Test
    void unauthenticatedApiResponseKeepsSecurityHeaders() throws Exception {
        assertApiSecurityHeaders(mockMvc.perform(get(PROTECTED_PROBE_PATH))
                .andExpect(status().isUnauthorized()));
    }

    @Test
    void httpsRequestSendsStrictTransportSecurity() throws Exception {
        mockMvc.perform(get(PUBLIC_PROBE_PATH).secure(true))
                .andExpect(status().isOk())
                .andExpect(header().string(
                        "Strict-Transport-Security", "max-age=31536000 ; includeSubDomains"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"/swagger-ui/index.html", "/v3/api-docs"})
    void apiDocumentationSkipsTheStrictApiContentSecurityPolicy(String path) throws Exception {
        mockMvc.perform(get(path))
                .andExpect(status().isOk())
                .andExpect(header().doesNotExist("Content-Security-Policy"))
                .andExpect(header().string("Referrer-Policy", EXPECTED_REFERRER_POLICY))
                .andExpect(header().string("Permissions-Policy", EXPECTED_API_PERMISSIONS_POLICY))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"));
    }

    private void assertApiSecurityHeaders(org.springframework.test.web.servlet.ResultActions resultActions) throws Exception {
        resultActions
                .andExpect(header().string("Content-Security-Policy", EXPECTED_API_CONTENT_SECURITY_POLICY))
                .andExpect(header().string("Referrer-Policy", EXPECTED_REFERRER_POLICY))
                .andExpect(header().string("Permissions-Policy", EXPECTED_API_PERMISSIONS_POLICY))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("X-Frame-Options", "DENY"))
                .andExpect(header().string("Cache-Control", EXPECTED_CACHE_CONTROL));
    }
}

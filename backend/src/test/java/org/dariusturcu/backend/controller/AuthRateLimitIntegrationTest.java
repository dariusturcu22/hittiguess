package org.dariusturcu.backend.controller;

import org.dariusturcu.backend.security.AllowedOriginPolicy;
import org.dariusturcu.backend.ratelimit.RateLimitTestSupport;
import org.dariusturcu.backend.ratelimit.RateLimitingFilter;
import org.dariusturcu.backend.repository.EmailVerificationTokenRepository;
import org.dariusturcu.backend.repository.PasswordResetTokenRepository;
import org.dariusturcu.backend.repository.RefreshTokenRepository;
import org.dariusturcu.backend.repository.TwoFactorBackupCodeRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.CustomUserDetailsService;
import org.dariusturcu.backend.security.util.JwtUtil;
import org.dariusturcu.backend.security.util.TotpSecretCipher;
import org.dariusturcu.backend.service.AuthService;
import org.dariusturcu.backend.service.EmailService;
import org.dariusturcu.backend.service.LoginAttemptService;
import org.dariusturcu.backend.service.TwoFactorService;
import org.dariusturcu.backend.util.CookieUtil;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.boot.security.oauth2.client.autoconfigure.OAuth2ClientAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.mockito.Mockito.mock;

import java.sql.SQLException;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Verifies per-IP rate limiting across auth endpoints under sequential and concurrent MockMvc
 * requests, using a minimal security context to avoid external HTTP client beans.
 */
@Testcontainers
@SpringBootTest(classes = AuthRateLimitIntegrationTest.WebTestConfig.class)
@AutoConfigureMockMvc
class AuthRateLimitIntegrationTest {

    private static final int REGISTER_MAX_REQUESTS_PER_WINDOW = 5;
    private static final int LOGIN_MAX_REQUESTS_PER_WINDOW = 10;
    private static final int EMAIL_SENDING_MAX_REQUESTS_PER_WINDOW = 3;
    private static final int TOKEN_SUBMISSION_MAX_REQUESTS_PER_WINDOW = 10;
    private static final int CONCURRENT_LOGIN_ATTEMPTS = 20;
    private static final int CONCURRENCY_TEST_TIMEOUT_SECONDS = 10;

    @Configuration
    @EnableAutoConfiguration(exclude = OAuth2ClientAutoConfiguration.class)
    @EntityScan("org.dariusturcu.backend.model")
    @EnableJpaRepositories(basePackageClasses = UserRepository.class)
    @EnableWebSecurity
    @Import({JwtUtil.class, CookieUtil.class, CustomUserDetailsService.class, RateLimitingFilter.class})
    static class WebTestConfig {
        @Bean
        EmailService emailService() {
            return mock(EmailService.class);
        }

        @Bean
        TwoFactorService twoFactorService(UserRepository userRepository,
                                           TwoFactorBackupCodeRepository backupCodeRepository,
                                           PasswordEncoder passwordEncoder,
                                           LoginAttemptService loginAttemptService) {
            return new TwoFactorService(userRepository, backupCodeRepository, passwordEncoder, loginAttemptService,
                    new TotpSecretCipher("", "integration-test-jwt-secret-integration-test-jwt-secret"));
        }

        @Bean
        LoginAttemptService loginAttemptService(UserRepository userRepository) {
            return new LoginAttemptService(userRepository);
        }

        @Bean
        AuthService authService(UserRepository userRepository, RefreshTokenRepository refreshTokenRepository,
                                 EmailVerificationTokenRepository emailVerificationTokenRepository,
                                 PasswordResetTokenRepository passwordResetTokenRepository,
                                 PasswordEncoder passwordEncoder, JwtUtil jwtUtil,
                                 AuthenticationManager authenticationManager,
                                 EmailService emailService, TwoFactorService twoFactorService,
                                 LoginAttemptService loginAttemptService, ApplicationEventPublisher eventPublisher) {
            return new AuthService(userRepository, refreshTokenRepository, emailVerificationTokenRepository,
                    passwordResetTokenRepository, passwordEncoder, jwtUtil, authenticationManager,
                    emailService, twoFactorService, loginAttemptService, eventPublisher);
        }

        @Bean
        org.dariusturcu.backend.service.RegistrationGate registrationGate() {
            return new org.dariusturcu.backend.service.RegistrationGate(false);
        }

        @Bean
        AuthController authController(AuthService authService, TwoFactorService twoFactorService,
                                       org.dariusturcu.backend.service.RegistrationGate registrationGate,
                                       CookieUtil cookieUtil, JwtUtil jwtUtil) {
            return new AuthController(authService, twoFactorService, registrationGate, cookieUtil, jwtUtil,
                    new AllowedOriginPolicy(List.of("http://localhost:3000")));
        }

        @Bean
        PasswordEncoder passwordEncoder() {
            return new BCryptPasswordEncoder(4);
        }

        @Bean
        DaoAuthenticationProvider authenticationProvider(CustomUserDetailsService userDetailsService,
                                                           PasswordEncoder passwordEncoder) {
            DaoAuthenticationProvider provider = new DaoAuthenticationProvider(userDetailsService);
            provider.setPasswordEncoder(passwordEncoder);
            return provider;
        }

        @Bean
        AuthenticationManager authenticationManager(AuthenticationConfiguration configuration) throws Exception {
            return configuration.getAuthenticationManager();
        }

        @Bean
        SecurityFilterChain securityFilterChain(HttpSecurity http, RateLimitingFilter rateLimitingFilter) throws Exception {
            return http
                    .authorizeHttpRequests(auth -> auth.requestMatchers("/auth/**").permitAll().anyRequest().authenticated())
                    .addFilterBefore(rateLimitingFilter, UsernamePasswordAuthenticationFilter.class)
                    .build();
        }
    }

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("pgvector/pgvector:pg18");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("spring.flyway.enabled", () -> false);
        registry.add("jwt.secret", () -> "integration-test-jwt-secret-integration-test-jwt-secret");
        registry.add("jwt.expiration", () -> "900000");
        registry.add("jwt.refresh-expiration", () -> "604800000");
        registry.add("jwt.two-factor-pending-expiration", () -> "300000");
        registry.add("email.verification-token-expiration", () -> "86400000");
        registry.add("email.password-reset-token-expiration", () -> "3600000");
        registry.add("frontend.url", () -> "http://localhost:3000");
        registry.add("app.env", () -> "test");
    }

    @BeforeAll
    static void migrate() throws SQLException {
        Flyway.configure()
                .dataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())
                .load()
                .migrate();
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private RateLimitingFilter rateLimitingFilter;

    // Clear shared per-IP rate-limit buckets between tests.
    @AfterEach
    void resetRateLimiter() {
        RateLimitTestSupport.reset(rateLimitingFilter);
    }

    private String registerRequestBody(String username) {
        return """
                {"username":"%s","email":"%s@example.com","password":"password123","acceptedTerms":true}
                """.formatted(username, username);
    }

    private String loginRequestBody(String email) {
        return """
                {"email":"%s","password":"wrong-password"}
                """.formatted(email);
    }

    // Truncate nanoTime suffix to stay within the 20-character username limit.
    private String shortUniqueUsername(String label) {
        return label + (System.nanoTime() % 1_000_000L);
    }

    @Test
    void registrationRequestsUnderTheLimitAreNotRateLimited() throws Exception {
        String usernamePrefix = shortUniqueUsername("reg");

        for (int requestNumber = 0; requestNumber < REGISTER_MAX_REQUESTS_PER_WINDOW; requestNumber++) {
            mockMvc.perform(post("/auth/register").with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(registerRequestBody(usernamePrefix + requestNumber)))
                    .andExpect(status().isOk());
        }
    }

    @Test
    void theRegistrationRequestOverTheLimitIsRejectedWithTheAppsStandardErrorShape() throws Exception {
        String usernamePrefix = shortUniqueUsername("regover");

        for (int requestNumber = 0; requestNumber < REGISTER_MAX_REQUESTS_PER_WINDOW; requestNumber++) {
            mockMvc.perform(post("/auth/register").with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(registerRequestBody(usernamePrefix + "-" + requestNumber)));
        }

        mockMvc.perform(post("/auth/register").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(registerRequestBody(usernamePrefix + "-overflow")))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.status").value(HttpStatus.TOO_MANY_REQUESTS.value()))
                .andExpect(jsonPath("$.message").exists())
                .andExpect(jsonPath("$.timestamp").exists());
    }

    @Test
    void loginRequestsOverTheLimitAreRejectedRegardlessOfCredentialCorrectness() throws Exception {
        String email = "rate-limit-login-" + System.nanoTime() + "@example.com";

        for (int requestNumber = 0; requestNumber < LOGIN_MAX_REQUESTS_PER_WINDOW; requestNumber++) {
            mockMvc.perform(post("/auth/login").with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(loginRequestBody(email)));
        }

        mockMvc.perform(post("/auth/login").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(loginRequestBody(email)))
                .andExpect(status().isTooManyRequests());
    }

    @Test
    void theLoginRateLimitHoldsUnderRealConcurrentTraffic() throws Exception {
        String email = "rate-limit-login-concurrent-" + System.nanoTime() + "@example.com";
        ExecutorService executorService = Executors.newFixedThreadPool(CONCURRENT_LOGIN_ATTEMPTS);

        List<Callable<Integer>> loginAttempts = IntStream.range(0, CONCURRENT_LOGIN_ATTEMPTS)
                .<Callable<Integer>>mapToObj(attemptNumber -> () -> mockMvc.perform(post("/auth/login").with(csrf())
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(loginRequestBody(email)))
                        .andReturn().getResponse().getStatus())
                .collect(Collectors.toList());

        List<Future<Integer>> futures = executorService.invokeAll(loginAttempts, CONCURRENCY_TEST_TIMEOUT_SECONDS, TimeUnit.SECONDS);
        executorService.shutdownNow();

        long rateLimitedCount = futures.stream()
                .map(this::resultOrRateLimited)
                .filter(status -> status == HttpStatus.TOO_MANY_REQUESTS.value())
                .count();
        long notRateLimitedCount = futures.size() - rateLimitedCount;

        assertThat(notRateLimitedCount).isEqualTo(LOGIN_MAX_REQUESTS_PER_WINDOW);
        assertThat(rateLimitedCount).isEqualTo(CONCURRENT_LOGIN_ATTEMPTS - LOGIN_MAX_REQUESTS_PER_WINDOW);
    }

    private String resendVerificationRequestBody(String email) {
        return """
                {"email":"%s"}
                """.formatted(email);
    }

    private String passwordResetRequestBody(String email) {
        return """
                {"email":"%s"}
                """.formatted(email);
    }

    private String twoFactorVerifyRequestBody(String pendingToken, String code) {
        return """
                {"pendingToken":"%s","code":"%s"}
                """.formatted(pendingToken, code);
    }

    @Test
    void resendVerificationRequestsOverTheLimitAreRejected() throws Exception {
        String email = "rate-limit-resend-" + System.nanoTime() + "@example.com";

        for (int requestNumber = 0; requestNumber < EMAIL_SENDING_MAX_REQUESTS_PER_WINDOW; requestNumber++) {
            mockMvc.perform(post("/auth/resend-verification").with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(resendVerificationRequestBody(email)));
        }

        mockMvc.perform(post("/auth/resend-verification").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(resendVerificationRequestBody(email)))
                .andExpect(status().isTooManyRequests());
    }

    @Test
    void passwordResetRequestsOverTheLimitAreRejected() throws Exception {
        String email = "rate-limit-reset-" + System.nanoTime() + "@example.com";

        for (int requestNumber = 0; requestNumber < EMAIL_SENDING_MAX_REQUESTS_PER_WINDOW; requestNumber++) {
            mockMvc.perform(post("/auth/password-reset/request").with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(passwordResetRequestBody(email)));
        }

        mockMvc.perform(post("/auth/password-reset/request").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(passwordResetRequestBody(email)))
                .andExpect(status().isTooManyRequests());
    }

    @Test
    void twoFactorVerifyRequestsOverTheLimitAreRejected() throws Exception {
        for (int requestNumber = 0; requestNumber < TOKEN_SUBMISSION_MAX_REQUESTS_PER_WINDOW; requestNumber++) {
            mockMvc.perform(post("/auth/2fa/verify").with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(twoFactorVerifyRequestBody("not-a-real-token", "000000")));
        }

        mockMvc.perform(post("/auth/2fa/verify").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(twoFactorVerifyRequestBody("not-a-real-token", "000000")))
                .andExpect(status().isTooManyRequests());
    }

    private int resultOrRateLimited(Future<Integer> future) {
        try {
            return future.get();
        } catch (Exception exception) {
            throw new RuntimeException(exception);
        }
    }
}

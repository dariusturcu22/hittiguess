package org.dariusturcu.backend.config;

import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.UserRepository;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Optional;

/**
 * Seeds three idempotent test accounts on startup when dev.seed-test-accounts=true and the
 * production profile is inactive. Accounts start email-verified so login succeeds without
 * registration; account 1 is ADMIN and its role is enforced on startup (see docs/DEV_SETUP.md).
 */
@Component
@Profile("!" + EnvironmentGuard.PRODUCTION_PROFILE)
@ConditionalOnProperty(name = TestAccountSeeder.SEED_PROPERTY, havingValue = "true")
public class TestAccountSeeder implements ApplicationRunner {

    public static final String SEED_PROPERTY = "dev.seed-test-accounts";

    public record TestAccount(String username, String email, String password, Role role) {
    }

    public static final TestAccount TEST_ACCOUNT_1 =
            new TestAccount("hittiguess-test-agent-1", "test-agent-1@hittiguess.local", "HittiguessTestAgent1!2026", Role.ADMIN);
    public static final TestAccount TEST_ACCOUNT_2 =
            new TestAccount("hittiguess-test-agent-2", "test-agent-2@hittiguess.local", "HittiguessTestAgent2!2026", Role.TEST);
    public static final TestAccount TEST_ACCOUNT_3 =
            new TestAccount("hittiguess-test-agent-3", "test-agent-3@hittiguess.local", "HittiguessTestAgent3!2026", Role.TEST);

    public static final List<TestAccount> TEST_ACCOUNTS = List.of(TEST_ACCOUNT_1, TEST_ACCOUNT_2, TEST_ACCOUNT_3);

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    public TestAccountSeeder(UserRepository userRepository, PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Override
    public void run(ApplicationArguments args) {
        seedTestAccounts();
    }

    public void seedTestAccounts() {
        for (TestAccount testAccount : TEST_ACCOUNTS) {
            seedTestAccount(testAccount);
        }
    }

    private void seedTestAccount(TestAccount testAccount) {
        Optional<User> existingUser = userRepository.findUserByEmail(testAccount.email());
        if (existingUser.isPresent()) {
            if (existingUser.get().getRole() != testAccount.role()) {
                existingUser.get().setRole(testAccount.role());
                userRepository.save(existingUser.get());
            }
            return;
        }

        User user = new User();
        user.setUsername(testAccount.username());
        user.setEmail(testAccount.email());
        user.setPassword(passwordEncoder.encode(testAccount.password()));
        user.setAuthProvider(AuthProvider.LOCAL);
        user.setRole(testAccount.role());
        user.setEmailVerified(true);
        // Scripted journeys sign in with these accounts, so the first-run panel stays closed.
        user.setHowToPlaySeen(true);
        userRepository.save(user);
    }
}

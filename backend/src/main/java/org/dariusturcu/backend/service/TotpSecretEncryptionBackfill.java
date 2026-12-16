package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.util.TotpSecretCipher;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

// Encrypts on startup the two-factor secrets that are still plain or use the derived key
// after a dedicated key was configured.
@Component
@RequiredArgsConstructor
@Slf4j
public class TotpSecretEncryptionBackfill implements ApplicationRunner {

    private final UserRepository userRepository;
    private final TotpSecretCipher totpSecretCipher;

    @Override
    @Transactional
    public void run(ApplicationArguments arguments) {
        List<User> outdatedUsers = userRepository.findByTotpSecretIsNotNull().stream()
                .filter(user -> totpSecretCipher.needsEncryption(user.getTotpSecret()))
                .toList();
        outdatedUsers.forEach(user ->
                user.setTotpSecret(totpSecretCipher.encrypt(totpSecretCipher.decrypt(user.getTotpSecret()))));
        if (!outdatedUsers.isEmpty()) {
            log.info("Encrypted the two-factor secrets of {} accounts", outdatedUsers.size());
        }
    }
}

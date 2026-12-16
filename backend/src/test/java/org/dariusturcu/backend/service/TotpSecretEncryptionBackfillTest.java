package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.util.TotpSecretCipher;
import org.junit.jupiter.api.Test;
import org.springframework.boot.DefaultApplicationArguments;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class TotpSecretEncryptionBackfillTest {

    private static final String PLAIN_SECRET = "JBSWY3DPEHPK3PXP";

    private final UserRepository userRepository = mock(UserRepository.class);
    private final TotpSecretCipher totpSecretCipher =
            new TotpSecretCipher("", "backfill-test-signing-secret-of-sufficient-length");

    @Test
    void encryptsAPlainSecretAndLeavesAnEncryptedOneAlone() {
        User plainUser = new User();
        plainUser.setTotpSecret(PLAIN_SECRET);
        User encryptedUser = new User();
        String encryptedValue = totpSecretCipher.encrypt(PLAIN_SECRET);
        encryptedUser.setTotpSecret(encryptedValue);
        when(userRepository.findByTotpSecretIsNotNull()).thenReturn(List.of(plainUser, encryptedUser));

        new TotpSecretEncryptionBackfill(userRepository, totpSecretCipher).run(new DefaultApplicationArguments());

        assertThat(plainUser.getTotpSecret()).doesNotContain(PLAIN_SECRET);
        assertThat(totpSecretCipher.decrypt(plainUser.getTotpSecret())).isEqualTo(PLAIN_SECRET);
        assertThat(encryptedUser.getTotpSecret()).isEqualTo(encryptedValue);
    }
}

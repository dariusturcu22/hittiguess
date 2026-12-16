package org.dariusturcu.backend.security.util;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class TotpSecretCipherTest {

    private static final String SIGNING_SECRET = "cipher-test-signing-secret-of-sufficient-length";
    private static final String DEDICATED_KEY = "cipher-test-dedicated-key-of-sufficient-length";
    private static final String PLAIN_SECRET = "JBSWY3DPEHPK3PXP";

    private final TotpSecretCipher derivedKeyCipher = new TotpSecretCipher("", SIGNING_SECRET);
    private final TotpSecretCipher dedicatedKeyCipher = new TotpSecretCipher(DEDICATED_KEY, SIGNING_SECRET);

    @Test
    void theStoredValueDoesNotContainThePlainSecretAndOpensAgain() {
        String storedValue = derivedKeyCipher.encrypt(PLAIN_SECRET);

        assertThat(storedValue).doesNotContain(PLAIN_SECRET);
        assertThat(derivedKeyCipher.decrypt(storedValue)).isEqualTo(PLAIN_SECRET);
        assertThat(derivedKeyCipher.needsEncryption(storedValue)).isFalse();
    }

    @Test
    void everyEncryptionUsesAFreshInitializationVector() {
        assertThat(derivedKeyCipher.encrypt(PLAIN_SECRET)).isNotEqualTo(derivedKeyCipher.encrypt(PLAIN_SECRET));
    }

    @Test
    void aPlainValueFromBeforeEncryptionStillReadsAndNeedsEncryption() {
        assertThat(derivedKeyCipher.decrypt(PLAIN_SECRET)).isEqualTo(PLAIN_SECRET);
        assertThat(derivedKeyCipher.needsEncryption(PLAIN_SECRET)).isTrue();
    }

    @Test
    void aValueWrittenWithTheDerivedKeyMovesToTheDedicatedKey() {
        String storedValue = derivedKeyCipher.encrypt(PLAIN_SECRET);

        assertThat(dedicatedKeyCipher.decrypt(storedValue)).isEqualTo(PLAIN_SECRET);
        assertThat(dedicatedKeyCipher.needsEncryption(storedValue)).isTrue();
    }

    @Test
    void aValueUnderAnUnknownKeyIsRefused() {
        String storedValue = dedicatedKeyCipher.encrypt(PLAIN_SECRET);

        assertThatThrownBy(() -> derivedKeyCipher.decrypt(storedValue)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void aShortDedicatedKeyStopsStartup() {
        assertThatThrownBy(() -> new TotpSecretCipher("short-key", SIGNING_SECRET))
                .isInstanceOf(IllegalStateException.class);
    }
}

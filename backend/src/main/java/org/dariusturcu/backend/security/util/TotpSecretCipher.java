package org.dariusturcu.backend.security.util;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.AEADBadTagException;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.Optional;

// AES-256-GCM for the stored two-factor secrets. The key comes from
// security.totp-encryption-key when set, and is otherwise derived from jwt.secret. The derived
// key stays readable after a dedicated key is added, so existing rows can be re-encrypted.
// A value without the prefix is a plain secret written before encryption.
@Component
public class TotpSecretCipher {
    private static final String ENCRYPTED_PREFIX = "enc:v1:";
    private static final String CIPHER_TRANSFORMATION = "AES/GCM/NoPadding";
    private static final String KEY_ALGORITHM = "AES";
    private static final String KEY_DERIVATION_ALGORITHM = "HmacSHA256";
    private static final String KEY_DERIVATION_LABEL = "hittiguess:totp-secret:v1";
    private static final int INITIALIZATION_VECTOR_BYTES = 12;
    private static final int AUTHENTICATION_TAG_BITS = 128;
    private static final int MINIMUM_DEDICATED_KEY_LENGTH = 32;

    private final SecretKey encryptionKey;
    private final SecretKey derivedFallbackKey;
    private final SecureRandom secureRandom = new SecureRandom();

    public TotpSecretCipher(
            @Value("${security.totp-encryption-key:}") String dedicatedKey,
            @Value("${jwt.secret}") String signingSecret
    ) {
        boolean hasDedicatedKey = !dedicatedKey.isBlank();
        if (hasDedicatedKey && dedicatedKey.length() < MINIMUM_DEDICATED_KEY_LENGTH) {
            throw new IllegalStateException("security.totp-encryption-key (TOTP_ENCRYPTION_KEY) must be at least "
                    + MINIMUM_DEDICATED_KEY_LENGTH + " characters");
        }
        this.derivedFallbackKey = deriveKey(signingSecret);
        this.encryptionKey = hasDedicatedKey ? deriveKey(dedicatedKey) : derivedFallbackKey;
    }

    public String encrypt(String plainSecret) {
        byte[] initializationVector = new byte[INITIALIZATION_VECTOR_BYTES];
        secureRandom.nextBytes(initializationVector);
        try {
            Cipher cipher = Cipher.getInstance(CIPHER_TRANSFORMATION);
            cipher.init(Cipher.ENCRYPT_MODE, encryptionKey,
                    new GCMParameterSpec(AUTHENTICATION_TAG_BITS, initializationVector));
            byte[] cipherText = cipher.doFinal(plainSecret.getBytes(StandardCharsets.UTF_8));
            byte[] payload = Arrays.copyOf(initializationVector, initializationVector.length + cipherText.length);
            System.arraycopy(cipherText, 0, payload, initializationVector.length, cipherText.length);
            return ENCRYPTED_PREFIX + Base64.getEncoder().encodeToString(payload);
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("Could not encrypt a two-factor secret", exception);
        }
    }

    public String decrypt(String storedValue) {
        if (!isEncrypted(storedValue)) {
            return storedValue;
        }
        return decryptWith(storedValue, encryptionKey)
                .or(() -> decryptWith(storedValue, derivedFallbackKey))
                .orElseThrow(() -> new IllegalStateException("No configured key opens a stored two-factor secret"));
    }

    public boolean needsEncryption(String storedValue) {
        return !isEncrypted(storedValue) || decryptWith(storedValue, encryptionKey).isEmpty();
    }

    private boolean isEncrypted(String storedValue) {
        return storedValue.startsWith(ENCRYPTED_PREFIX);
    }

    private Optional<String> decryptWith(String storedValue, SecretKey key) {
        byte[] payload = Base64.getDecoder().decode(storedValue.substring(ENCRYPTED_PREFIX.length()));
        try {
            Cipher cipher = Cipher.getInstance(CIPHER_TRANSFORMATION);
            cipher.init(Cipher.DECRYPT_MODE, key,
                    new GCMParameterSpec(AUTHENTICATION_TAG_BITS, payload, 0, INITIALIZATION_VECTOR_BYTES));
            byte[] plainSecret = cipher.doFinal(payload, INITIALIZATION_VECTOR_BYTES,
                    payload.length - INITIALIZATION_VECTOR_BYTES);
            return Optional.of(new String(plainSecret, StandardCharsets.UTF_8));
        } catch (AEADBadTagException wrongKey) {
            return Optional.empty();
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("Could not decrypt a two-factor secret", exception);
        }
    }

    private static SecretKey deriveKey(String keyMaterial) {
        try {
            Mac keyDerivation = Mac.getInstance(KEY_DERIVATION_ALGORITHM);
            keyDerivation.init(new SecretKeySpec(keyMaterial.getBytes(StandardCharsets.UTF_8), KEY_DERIVATION_ALGORITHM));
            byte[] derivedBytes = keyDerivation.doFinal(KEY_DERIVATION_LABEL.getBytes(StandardCharsets.UTF_8));
            return new SecretKeySpec(derivedBytes, KEY_ALGORITHM);
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("Could not derive the two-factor encryption key", exception);
        }
    }
}

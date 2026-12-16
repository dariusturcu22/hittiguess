package org.dariusturcu.backend.service;

import dev.samstevens.totp.code.CodeGenerator;
import dev.samstevens.totp.code.DefaultCodeGenerator;
import dev.samstevens.totp.code.HashingAlgorithm;
import dev.samstevens.totp.exceptions.CodeGenerationException;
import dev.samstevens.totp.exceptions.TimeProviderException;
import dev.samstevens.totp.qr.QrData;
import dev.samstevens.totp.secret.DefaultSecretGenerator;
import dev.samstevens.totp.secret.SecretGenerator;
import dev.samstevens.totp.time.SystemTimeProvider;
import dev.samstevens.totp.time.TimeProvider;
import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.model.TwoFactorBackupCode;
import org.dariusturcu.backend.model.auth.TwoFactorSetupResponse;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.TwoFactorBackupCodeRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.util.TotpSecretCipher;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.List;
import java.util.OptionalLong;

@Service
@RequiredArgsConstructor
@Transactional
public class TwoFactorService {
    private static final String TOTP_ISSUER = "hittiguess";
    private static final int TOTP_DIGITS = 6;
    private static final int TOTP_PERIOD_SECONDS = 30;
    // Allows one step of clock drift on either side of current time.
    private static final int ALLOWED_TIME_PERIOD_DISCREPANCY = 1;
    private static final int BACKUP_CODE_COUNT = 10;
    private static final int BACKUP_CODE_LENGTH = 10;
    private static final String BACKUP_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final String TOO_MANY_ATTEMPTS_MESSAGE = "Too many failed attempts, try again later";

    private final UserRepository userRepository;
    private final TwoFactorBackupCodeRepository backupCodeRepository;
    private final PasswordEncoder passwordEncoder;
    private final LoginAttemptService loginAttemptService;
    private final TotpSecretCipher totpSecretCipher;

    private final SecretGenerator secretGenerator = new DefaultSecretGenerator();
    private final CodeGenerator codeGenerator = new DefaultCodeGenerator();
    private final TimeProvider timeProvider = new SystemTimeProvider();
    private final SecureRandom secureRandom = new SecureRandom();

    // Refused while enabled so setup cannot overwrite the active secret without disable verification.
    public TwoFactorSetupResponse setup(User user) {
        if (user.isTwoFactorEnabled()) {
            throw new ConflictException("Two-factor authentication is already on. Turn it off before setting it up again.");
        }
        String secret = secretGenerator.generate();
        user.setTotpSecret(totpSecretCipher.encrypt(secret));
        user.setTotpLastUsedStep(null);
        userRepository.save(user);
        return new TwoFactorSetupResponse(secret, buildProvisioningUri(user, secret));
    }

    public List<String> confirm(User user, String code) {
        requireNotLocked(user);
        if (user.getTotpSecret() == null) {
            throw new ConflictException("Two-factor setup has not been started");
        }
        if (!verifyAndRecordTotpCode(user, code)) {
            loginAttemptService.recordFailure(user.getId());
            throw new IllegalArgumentException("Invalid verification code");
        }

        loginAttemptService.resetFailures(user);
        user.setTwoFactorEnabled(true);
        userRepository.save(user);
        return generateBackupCodes(user);
    }

    public void disable(User user, String currentPassword, String code) {
        requireNotLocked(user);
        boolean passwordMatches = user.getPassword() != null
                && currentPassword != null
                && passwordEncoder.matches(currentPassword, user.getPassword());
        boolean codeMatches = !passwordMatches && code != null && verifyLoginCode(user, code);

        if (!passwordMatches && !codeMatches) {
            loginAttemptService.recordFailure(user.getId());
            throw new IllegalArgumentException(
                    "Current password or a valid authentication code is required to disable two-factor authentication");
        }

        loginAttemptService.resetFailures(user);
        user.setTotpSecret(null);
        user.setTotpLastUsedStep(null);
        user.setTwoFactorEnabled(false);
        userRepository.save(user);
        backupCodeRepository.deleteByUser(user);
    }

    private void requireNotLocked(User user) {
        if (loginAttemptService.isLocked(user)) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, TOO_MANY_ATTEMPTS_MESSAGE);
        }
    }

    public boolean verifyLoginCode(User user, String code) {
        return verifyAndRecordTotpCode(user, code) || verifyAndConsumeBackupCode(user, code);
    }

    public boolean verifyTotpCode(String secret, String code) {
        return matchingTotpStep(secret, code).isPresent();
    }

    // Rejects codes from the last used time step or earlier to prevent replay.
    private boolean verifyAndRecordTotpCode(User user, String code) {
        if (user.getTotpSecret() == null) {
            return false;
        }
        OptionalLong matchedStep = matchingTotpStep(totpSecretCipher.decrypt(user.getTotpSecret()), code);
        if (matchedStep.isEmpty()) {
            return false;
        }
        Long lastUsedStep = user.getTotpLastUsedStep();
        if (lastUsedStep != null && matchedStep.getAsLong() <= lastUsedStep) {
            return false;
        }
        user.setTotpLastUsedStep(matchedStep.getAsLong());
        userRepository.save(user);
        return true;
    }

    private OptionalLong matchingTotpStep(String secret, String code) {
        if (secret == null || code == null) {
            return OptionalLong.empty();
        }
        try {
            long currentStep = Math.floorDiv(timeProvider.getTime(), TOTP_PERIOD_SECONDS);
            for (long step = currentStep - ALLOWED_TIME_PERIOD_DISCREPANCY; step <= currentStep + ALLOWED_TIME_PERIOD_DISCREPANCY; step++) {
                if (MessageDigest.isEqual(codeGenerator.generate(secret, step).getBytes(StandardCharsets.UTF_8), code.getBytes(StandardCharsets.UTF_8))) {
                    return OptionalLong.of(step);
                }
            }
        } catch (CodeGenerationException | TimeProviderException exception) {
            return OptionalLong.empty();
        }
        return OptionalLong.empty();
    }

    public boolean verifyAndConsumeBackupCode(User user, String code) {
        List<TwoFactorBackupCode> unusedCodes = backupCodeRepository.findByUserAndUsedFalse(user);
        for (TwoFactorBackupCode backupCode : unusedCodes) {
            if (passwordEncoder.matches(code, backupCode.getCodeHash())) {
                backupCode.setUsed(true);
                backupCodeRepository.save(backupCode);
                return true;
            }
        }
        return false;
    }

    private String buildProvisioningUri(User user, String secret) {
        QrData data = new QrData.Builder()
                .label(user.getEmail())
                .secret(secret)
                .issuer(TOTP_ISSUER)
                .algorithm(HashingAlgorithm.SHA1)
                .digits(TOTP_DIGITS)
                .period(TOTP_PERIOD_SECONDS)
                .build();
        return data.getUri();
    }

    private List<String> generateBackupCodes(User user) {
        backupCodeRepository.deleteByUser(user);

        List<String> rawCodes = new ArrayList<>();
        List<TwoFactorBackupCode> entities = new ArrayList<>();
        for (int codeIndex = 0; codeIndex < BACKUP_CODE_COUNT; codeIndex++) {
            String rawCode = generateRawBackupCode();
            rawCodes.add(rawCode);

            TwoFactorBackupCode entity = new TwoFactorBackupCode();
            entity.setUser(user);
            entity.setCodeHash(passwordEncoder.encode(rawCode));
            entities.add(entity);
        }
        backupCodeRepository.saveAll(entities);
        return rawCodes;
    }

    private String generateRawBackupCode() {
        StringBuilder code = new StringBuilder(BACKUP_CODE_LENGTH);
        for (int characterIndex = 0; characterIndex < BACKUP_CODE_LENGTH; characterIndex++) {
            int alphabetPosition = secureRandom.nextInt(BACKUP_CODE_ALPHABET.length());
            code.append(BACKUP_CODE_ALPHABET.charAt(alphabetPosition));
        }
        return code.toString();
    }
}

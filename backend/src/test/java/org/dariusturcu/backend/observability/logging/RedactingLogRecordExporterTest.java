package org.dariusturcu.backend.observability.logging;

import io.opentelemetry.api.common.AttributeKey;
import io.opentelemetry.sdk.logs.SdkLoggerProvider;
import io.opentelemetry.sdk.logs.data.LogRecordData;
import io.opentelemetry.sdk.logs.export.SimpleLogRecordProcessor;
import io.opentelemetry.sdk.testing.exporter.InMemoryLogRecordExporter;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class RedactingLogRecordExporterTest {

    private static final String SCOPE = "redaction-test";
    private static final String EMAIL = "player@example.com";
    private static final String CLIENT_ADDRESS = "203.0.113.42";
    private static final String RESET_TOKEN = "a1b2c3d4-e5f6-7890-ab12-cd34ef567890";
    private static final AttributeKey<String> CLIENT_KEY = AttributeKey.stringKey("client");
    private static final AttributeKey<String> EXCEPTION_KEY = AttributeKey.stringKey("exception.message");
    private static final AttributeKey<List<String>> RECIPIENTS_KEY = AttributeKey.stringArrayKey("recipients");
    private static final AttributeKey<Long> ATTEMPTS_KEY = AttributeKey.longKey("attempts");
    private static final long ATTEMPTS = 3L;

    @Test
    void masksTheBodyAndEveryTextAttributeBeforeExport() {
        InMemoryLogRecordExporter collected = InMemoryLogRecordExporter.create();
        try (SdkLoggerProvider provider = SdkLoggerProvider.builder()
                .addLogRecordProcessor(SimpleLogRecordProcessor.create(new RedactingLogRecordExporter(collected)))
                .build()) {

            provider.get(SCOPE).logRecordBuilder()
                    .setBody("reset link /reset-password#token=" + RESET_TOKEN)
                    .setAttribute(CLIENT_KEY, CLIENT_ADDRESS)
                    .setAttribute(EXCEPTION_KEY, "no account for " + EMAIL)
                    .setAttribute(RECIPIENTS_KEY, List.of(EMAIL))
                    .setAttribute(ATTEMPTS_KEY, ATTEMPTS)
                    .emit();

            assertThat(collected.getFinishedLogRecordItems()).singleElement().satisfies(exported -> {
                assertThat(exported.getBodyValue().asString())
                        .isEqualTo("reset link /reset-password#token=" + LogRedactor.REDACTED);
                assertThat(exported.getAttributes().get(CLIENT_KEY)).isEqualTo(LogRedactor.REDACTED);
                assertThat(exported.getAttributes().get(EXCEPTION_KEY))
                        .isEqualTo("no account for " + LogRedactor.REDACTED);
                assertThat(exported.getAttributes().get(RECIPIENTS_KEY)).containsExactly(LogRedactor.REDACTED);
                assertThat(exported.getAttributes().get(ATTEMPTS_KEY)).isEqualTo(ATTEMPTS);
            });
        }
    }
}

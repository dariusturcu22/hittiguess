package org.dariusturcu.backend.observability.logging;

import io.opentelemetry.api.OpenTelemetry;
import io.opentelemetry.instrumentation.spring.autoconfigure.OpenTelemetryAutoConfiguration;
import io.opentelemetry.sdk.OpenTelemetrySdk;
import io.opentelemetry.sdk.autoconfigure.spi.AutoConfigurationCustomizer;
import io.opentelemetry.sdk.autoconfigure.spi.AutoConfigurationCustomizerProvider;
import io.opentelemetry.sdk.testing.exporter.InMemoryLogRecordExporter;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

class LogExportRedactionConfigTest {

    private static final String SCOPE = "redaction-wiring-test";
    private static final String EMAIL = "player@example.com";
    private static final int FLUSH_TIMEOUT_SECONDS = 10;

    @Test
    void theOpenTelemetryStarterExportsLogsThroughTheRedactingExporter() {
        InMemoryLogRecordExporter collected = InMemoryLogRecordExporter.create();

        new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(OpenTelemetryAutoConfiguration.class))
                .withUserConfiguration(LogExportRedactionConfig.class)
                .withBean("collectingExporter", AutoConfigurationCustomizerProvider.class,
                        () -> replacingLogExporter(collected))
                .withPropertyValues("otel.sdk.disabled=false", "otel.traces.exporter=none",
                        "otel.metrics.exporter=none", "otel.logs.exporter=otlp")
                .run(context -> {
                    OpenTelemetrySdk openTelemetry = (OpenTelemetrySdk) context.getBean(OpenTelemetry.class);
                    openTelemetry.getLogsBridge().get(SCOPE).logRecordBuilder().setBody("signed up " + EMAIL).emit();
                    openTelemetry.getSdkLoggerProvider().forceFlush().join(FLUSH_TIMEOUT_SECONDS, TimeUnit.SECONDS);

                    assertThat(collected.getFinishedLogRecordItems())
                            .extracting(exported -> exported.getBodyValue().asString())
                            .contains("signed up " + LogRedactor.REDACTED);
                });
    }

    // Stands in for the OTLP exporter and runs first, so the redacting exporter wraps it.
    private static AutoConfigurationCustomizerProvider replacingLogExporter(InMemoryLogRecordExporter collected) {
        return new AutoConfigurationCustomizerProvider() {
            @Override
            public void customize(AutoConfigurationCustomizer customizer) {
                customizer.addLogRecordExporterCustomizer((exporter, properties) -> collected);
            }

            @Override
            public int order() {
                return Integer.MIN_VALUE;
            }
        };
    }
}

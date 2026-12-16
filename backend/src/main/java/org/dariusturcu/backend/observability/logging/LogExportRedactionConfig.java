package org.dariusturcu.backend.observability.logging;

import io.opentelemetry.sdk.autoconfigure.spi.AutoConfigurationCustomizerProvider;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

// The OTEL log appender bypasses the console encoder, so the exported records are masked here.
@Configuration
public class LogExportRedactionConfig {

    @Bean
    public AutoConfigurationCustomizerProvider logExportRedaction() {
        return customizer -> customizer.addLogRecordExporterCustomizer(
                (exporter, properties) -> new RedactingLogRecordExporter(exporter));
    }
}

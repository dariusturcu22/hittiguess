package org.dariusturcu.backend.observability.logging;

import io.opentelemetry.api.common.AttributeKey;
import io.opentelemetry.api.common.AttributeType;
import io.opentelemetry.api.common.Attributes;
import io.opentelemetry.api.common.AttributesBuilder;
import io.opentelemetry.api.common.Value;
import io.opentelemetry.api.logs.Severity;
import io.opentelemetry.api.trace.SpanContext;
import io.opentelemetry.sdk.common.CompletableResultCode;
import io.opentelemetry.sdk.common.InstrumentationScopeInfo;
import io.opentelemetry.sdk.logs.data.Body;
import io.opentelemetry.sdk.logs.data.LogRecordData;
import io.opentelemetry.sdk.logs.export.LogRecordExporter;
import io.opentelemetry.sdk.resources.Resource;

import java.util.Collection;
import java.util.List;

/**
 * Passes every exported log record through {@link LogRedactor}: the body, and every attribute that
 * holds text, which covers MDC values, exception messages and stack traces.
 */
public class RedactingLogRecordExporter implements LogRecordExporter {

    private final LogRecordExporter delegate;

    public RedactingLogRecordExporter(LogRecordExporter delegate) {
        this.delegate = delegate;
    }

    @Override
    public CompletableResultCode export(Collection<LogRecordData> records) {
        List<LogRecordData> redactedRecords = records.stream()
                .<LogRecordData>map(RedactedLogRecord::new)
                .toList();
        return delegate.export(redactedRecords);
    }

    @Override
    public CompletableResultCode flush() {
        return delegate.flush();
    }

    @Override
    public CompletableResultCode shutdown() {
        return delegate.shutdown();
    }

    private static Value<?> redact(Value<?> value) {
        return value == null ? null : Value.of(LogRedactor.redact(value.asString()));
    }

    private static Attributes redact(Attributes attributes) {
        AttributesBuilder redacted = Attributes.builder();
        attributes.forEach((key, value) -> putRedacted(redacted, key, value));
        return redacted.build();
    }

    @SuppressWarnings("unchecked")
    private static void putRedacted(AttributesBuilder redacted, AttributeKey<?> key, Object value) {
        if (key.getType() == AttributeType.STRING) {
            redacted.put((AttributeKey<String>) key, LogRedactor.redact((String) value));
        } else if (key.getType() == AttributeType.STRING_ARRAY) {
            List<String> entries = ((List<String>) value).stream().map(LogRedactor::redact).toList();
            redacted.put((AttributeKey<List<String>>) key, entries);
        } else if (key.getType() == AttributeType.VALUE) {
            redacted.put(key.getKey(), redact((Value<?>) value).asString());
        } else {
            redacted.put((AttributeKey<Object>) key, value);
        }
    }

    private record RedactedLogRecord(LogRecordData original) implements LogRecordData {

        @Override
        public Resource getResource() {
            return original.getResource();
        }

        @Override
        public InstrumentationScopeInfo getInstrumentationScopeInfo() {
            return original.getInstrumentationScopeInfo();
        }

        @Override
        public long getTimestampEpochNanos() {
            return original.getTimestampEpochNanos();
        }

        @Override
        public long getObservedTimestampEpochNanos() {
            return original.getObservedTimestampEpochNanos();
        }

        @Override
        public SpanContext getSpanContext() {
            return original.getSpanContext();
        }

        @Override
        public Severity getSeverity() {
            return original.getSeverity();
        }

        @Override
        public String getSeverityText() {
            return original.getSeverityText();
        }

        @Override
        @SuppressWarnings("deprecation")
        public Body getBody() {
            Value<?> body = getBodyValue();
            return body == null ? Body.empty() : Body.string(body.asString());
        }

        @Override
        public Value<?> getBodyValue() {
            return redact(original.getBodyValue());
        }

        @Override
        public Attributes getAttributes() {
            return redact(original.getAttributes());
        }

        @Override
        public int getTotalAttributeCount() {
            return original.getTotalAttributeCount();
        }

        @Override
        public String getEventName() {
            return original.getEventName();
        }
    }
}

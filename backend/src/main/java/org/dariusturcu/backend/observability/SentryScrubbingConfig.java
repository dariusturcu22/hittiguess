package org.dariusturcu.backend.observability;

import io.sentry.Breadcrumb;
import io.sentry.SentryEvent;
import io.sentry.SentryOptions;
import io.sentry.protocol.Message;
import io.sentry.protocol.Request;
import io.sentry.protocol.SentryException;
import org.dariusturcu.backend.observability.logging.LogRedactor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.List;

/** Applies the log redaction rules to everything Sentry would send, and drops request data. */
@Configuration
public class SentryScrubbingConfig {

    @Bean
    public SentryOptions.BeforeSendCallback sentryEventScrubber() {
        return (event, hint) -> {
            scrub(event);
            return event;
        };
    }

    @Bean
    public SentryOptions.BeforeBreadcrumbCallback sentryBreadcrumbScrubber() {
        return (breadcrumb, hint) -> {
            scrub(breadcrumb);
            return breadcrumb;
        };
    }

    private static void scrub(SentryEvent event) {
        Message message = event.getMessage();
        if (message != null) {
            message.setMessage(LogRedactor.redact(message.getMessage()));
            message.setFormatted(LogRedactor.redact(message.getFormatted()));
            List<String> parameters = message.getParams();
            if (parameters != null) {
                message.setParams(parameters.stream().map(LogRedactor::redact).toList());
            }
        }
        List<SentryException> exceptions = event.getExceptions();
        if (exceptions != null) {
            exceptions.forEach(exception -> exception.setValue(LogRedactor.redact(exception.getValue())));
        }
        Request request = event.getRequest();
        if (request != null) {
            request.setUrl(LogRedactor.redact(request.getUrl()));
            request.setQueryString(null);
            request.setCookies(null);
            request.setHeaders(null);
            request.setData(null);
        }
        event.setUser(null);
    }

    private static void scrub(Breadcrumb breadcrumb) {
        breadcrumb.setMessage(LogRedactor.redact(breadcrumb.getMessage()));
        breadcrumb.getData().replaceAll((key, value) ->
                value instanceof String text ? LogRedactor.redact(text) : value);
    }
}

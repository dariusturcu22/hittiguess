package org.dariusturcu.backend.observability.logging;

import java.util.List;
import java.util.regex.Pattern;

/**
 * Masks personal and secret values in a string before it reaches a log sink. This is a safety net:
 * log statements should never interpolate such values in the first place, but a message, an MDC
 * value, or an exception text can carry one by accident, so every log line passes through here.
 * The patterns cover email addresses, bearer and JWT-like tokens, cookie header values, and IPv4
 * and IPv6 literals. Opaque correlation and trace ids are not personal data and are not masked.
 */
public final class LogRedactor {

    static final String REDACTED = "[REDACTED]";

    private static final Pattern EMAIL_PATTERN = Pattern.compile(
            "[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");

    // A JWT is three base64url segments separated by dots; access and refresh tokens take this shape.
    private static final Pattern JWT_PATTERN = Pattern.compile(
            "\\b[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}\\b");

    private static final Pattern BEARER_PATTERN = Pattern.compile(
            "(?i)(?<prefix>bearer\\s+)(?<token>[A-Za-z0-9._~+/-]+=*)");

    // A Cookie or Set-Cookie header value, the whole value after the header name.
    private static final Pattern COOKIE_HEADER_PATTERN = Pattern.compile(
            "(?i)(?<prefix>(?:set-)?cookie:\\s*)(?<value>[^\\r\\n]+)");

    // A single name=value cookie pair for the auth and session cookies the app sets.
    private static final Pattern AUTH_COOKIE_PATTERN = Pattern.compile(
            "(?i)(?<prefix>\\b(?:access_token|refresh_token|session_hint|xsrf-token)=)(?<value>[^;\\s,]+)");

    private static final Pattern IPV4_PATTERN = Pattern.compile(
            "\\b(?:(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\b");

    // An IPv6 literal with at least two colon-separated hextet groups, including compressed forms.
    private static final Pattern IPV6_PATTERN = Pattern.compile(
            "(?<![:.\\w])(?:[0-9A-Fa-f]{1,4}:){2,7}[0-9A-Fa-f]{0,4}(?::[0-9A-Fa-f]{1,4})*\\b|\\b(?:[0-9A-Fa-f]{1,4}:){1,7}:");

    private record RedactionRule(Pattern pattern, String replacement) {
    }

    // Order matters: header and bearer rules keep their prefix and mask only the value; the broad
    // token and address rules run afterward on whatever remains.
    private static final List<RedactionRule> RULES = List.of(
            new RedactionRule(EMAIL_PATTERN, REDACTED),
            new RedactionRule(COOKIE_HEADER_PATTERN, "${prefix}" + REDACTED),
            new RedactionRule(AUTH_COOKIE_PATTERN, "${prefix}" + REDACTED),
            new RedactionRule(BEARER_PATTERN, "${prefix}" + REDACTED),
            new RedactionRule(JWT_PATTERN, REDACTED),
            new RedactionRule(IPV6_PATTERN, REDACTED),
            new RedactionRule(IPV4_PATTERN, REDACTED));

    private LogRedactor() {
    }

    public static String redact(String rawValue) {
        if (rawValue == null || rawValue.isEmpty()) {
            return rawValue;
        }
        String redacted = rawValue;
        for (RedactionRule rule : RULES) {
            redacted = rule.pattern().matcher(redacted).replaceAll(rule.replacement());
        }
        return redacted;
    }
}

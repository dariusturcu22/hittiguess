package org.dariusturcu.backend.observability.logging;

import java.net.InetAddress;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Masks personal and secret values in a string before it reaches a log sink. This is a safety net:
 * log statements should never interpolate such values in the first place, but a message, an MDC
 * value, or an exception text can carry one by accident, so every log line passes through here.
 * The rules cover email addresses, bearer and JWT-like tokens, token parameter values, cookie header
 * values, and IPv4 and IPv6 literals. Opaque correlation and trace ids are not personal data and are not masked.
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

    // Any run of hex digits with at least two colons is only a candidate: clock times and other
    // colon separated values have the same shape, so each candidate is parsed before it is masked.
    private static final Pattern IPV6_CANDIDATE_PATTERN = Pattern.compile(
            "(?<![\\w.])(?<address>[0-9A-Fa-f]{0,4}(?::[0-9A-Fa-f]{0,4}){2,}(?:(?:\\.\\d{1,3}){3})?)"
                    + "(?<zone>%[0-9A-Za-z]+)?(?!\\w)");

    private static final Pattern HEX_DIGIT_PATTERN = Pattern.compile("[0-9A-Fa-f]");

    // The value of any token parameter, such as a reset or verification link fragment.
    private static final Pattern TOKEN_PARAMETER_PATTERN = Pattern.compile(
            "(?i)(?<prefix>token=)(?<value>[^&#;,\\s\"']+)");

    private static final String ADDRESS_SEPARATOR = ":";
    private static final String COMPRESSED_GROUP = "::";

    private record RedactionRule(Pattern pattern, String replacement) {
    }

    // Order matters: header and bearer rules keep their prefix and mask only the value; the broad
    // token rules run afterward on whatever remains.
    private static final List<RedactionRule> RULES = List.of(
            new RedactionRule(EMAIL_PATTERN, REDACTED),
            new RedactionRule(COOKIE_HEADER_PATTERN, "${prefix}" + REDACTED),
            new RedactionRule(AUTH_COOKIE_PATTERN, "${prefix}" + REDACTED),
            new RedactionRule(TOKEN_PARAMETER_PATTERN, "${prefix}" + REDACTED),
            new RedactionRule(BEARER_PATTERN, "${prefix}" + REDACTED),
            new RedactionRule(JWT_PATTERN, REDACTED));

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
        // IPv6 runs before IPv4 so an address with an embedded IPv4 part is masked whole.
        redacted = IPV6_CANDIDATE_PATTERN.matcher(redacted)
                .replaceAll(candidate -> Matcher.quoteReplacement(redactIpv6Candidate(candidate.group())));
        return IPV4_PATTERN.matcher(redacted).replaceAll(REDACTED);
    }

    private static String redactIpv6Candidate(String candidate) {
        if (isIpv6Literal(candidate)) {
            return REDACTED;
        }
        boolean endsWithSentenceColon = candidate.endsWith(ADDRESS_SEPARATOR)
                && !candidate.endsWith(COMPRESSED_GROUP);
        if (endsWithSentenceColon) {
            String address = candidate.substring(0, candidate.length() - ADDRESS_SEPARATOR.length());
            if (isIpv6Literal(address)) {
                return REDACTED + ADDRESS_SEPARATOR;
            }
        }
        return candidate;
    }

    private static boolean isIpv6Literal(String candidate) {
        int zoneStart = candidate.indexOf('%');
        String address = zoneStart < 0 ? candidate : candidate.substring(0, zoneStart);
        if (!HEX_DIGIT_PATTERN.matcher(address).find()) {
            return false;
        }
        try {
            InetAddress.ofLiteral(address);
            return true;
        } catch (IllegalArgumentException notAnAddress) {
            return false;
        }
    }
}

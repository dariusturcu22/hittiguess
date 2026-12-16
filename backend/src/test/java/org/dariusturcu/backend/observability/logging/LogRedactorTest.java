package org.dariusturcu.backend.observability.logging;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class LogRedactorTest {

    @Test
    void masksAnEmailAddress() {
        String redacted = LogRedactor.redact("contact player.one+tag@example.co.uk now");

        assertThat(redacted).doesNotContain("player.one+tag@example.co.uk");
        assertThat(redacted).contains(LogRedactor.REDACTED);
    }

    @Test
    void masksAJwtStyleToken() {
        String token = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U";
        String redacted = LogRedactor.redact("token=" + token);

        assertThat(redacted).doesNotContain(token);
        assertThat(redacted).contains(LogRedactor.REDACTED);
    }

    @Test
    void masksABearerTokenButKeepsTheScheme() {
        String redacted = LogRedactor.redact("Authorization: Bearer abc123DEF456ghi789");

        assertThat(redacted).doesNotContain("abc123DEF456ghi789");
        assertThat(redacted).contains("Bearer " + LogRedactor.REDACTED);
    }

    @Test
    void masksACookieHeaderValueButKeepsTheHeaderName() {
        String redacted = LogRedactor.redact("Cookie: access_token=secretvalue; session_hint=1");

        assertThat(redacted).doesNotContain("secretvalue");
        assertThat(redacted.toLowerCase()).contains("cookie:");
        assertThat(redacted).contains(LogRedactor.REDACTED);
    }

    @Test
    void masksAnAuthCookiePairInRunningText() {
        String redacted = LogRedactor.redact("saw refresh_token=longsecret1234 on the request");

        assertThat(redacted).doesNotContain("longsecret1234");
        assertThat(redacted).contains("refresh_token=" + LogRedactor.REDACTED);
    }

    @Test
    void masksAnIpv4Address() {
        String redacted = LogRedactor.redact("request from 203.0.113.42 handled");

        assertThat(redacted).doesNotContain("203.0.113.42");
        assertThat(redacted).contains(LogRedactor.REDACTED);
    }

    @Test
    void masksAnIpv6Address() {
        String redacted = LogRedactor.redact("request from 2001:0db8:85a3:0000:0000:8a2e:0370:7334 handled");

        assertThat(redacted).doesNotContain("2001:0db8:85a3:0000:0000:8a2e:0370:7334");
        assertThat(redacted).contains(LogRedactor.REDACTED);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "fe80::1",
            "::1",
            "2001:db8::",
            "::ffff:192.0.2.1",
            "2001:db8:85a3::8a2e:370:7334",
            "fe80::1%eth0"
    })
    void masksACompressedOrMappedIpv6AddressWhole(String address) {
        String redacted = LogRedactor.redact("peer " + address + " connected");

        assertThat(redacted).isEqualTo("peer " + LogRedactor.REDACTED + " connected");
    }

    @Test
    void masksAnIpv6AddressBesideOtherPunctuation() {
        String redacted = LogRedactor.redact("[2001:db8::1]:8080 client=2001:db8::2: refused from 2001:db8::3.");

        assertThat(redacted).isEqualTo("[" + LogRedactor.REDACTED + "]:8080 client="
                + LogRedactor.REDACTED + ": refused from " + LogRedactor.REDACTED + ".");
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "scheduled at 17:15:10 UTC",
            "started 2026-12-16T17:15:10.123Z",
            "called ArrayList::add on the list",
            "ratio 16:9:1 kept",
            "value :: is empty"
    })
    void keepsTimesAndOtherColonSeparatedText(String message) {
        assertThat(LogRedactor.redact(message)).isEqualTo(message);
    }

    @Test
    void masksAUuidTokenInALinkFragmentOrQuery() {
        String resetToken = "a1b2c3d4-e5f6-7890-ab12-cd34ef567890";

        String redacted = LogRedactor.redact("open https://example.test/reset-password#token=" + resetToken
                + " or /verify-email?token=" + resetToken + "&lang=en");

        assertThat(redacted).doesNotContain(resetToken);
        assertThat(redacted).isEqualTo("open https://example.test/reset-password#token=" + LogRedactor.REDACTED
                + " or /verify-email?token=" + LogRedactor.REDACTED + "&lang=en");
    }

    @Test
    void keepsABareUuidSuchAsARequestId() {
        String message = "request a1b2c3d4-e5f6-7890-ab12-cd34ef567890 finished";

        assertThat(LogRedactor.redact(message)).isEqualTo(message);
    }

    @Test
    void keepsOrdinaryTextAndVersionNumbersIntact() {
        String message = "Started pipeline run 1234 for stage musicbrainz, version 4.1.3";
        String redacted = LogRedactor.redact(message);

        assertThat(redacted).isEqualTo(message);
    }

    @Test
    void returnsNullAndEmptyUnchanged() {
        assertThat(LogRedactor.redact(null)).isNull();
        assertThat(LogRedactor.redact("")).isEmpty();
    }
}

package org.dariusturcu.backend.ratelimit;

import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Detects a proxy setup where every client resolves to the proxy's own address. A request that still
 * carries a forwarded-for header but resolves to an internal address means the direct peer is not in
 * the trusted proxy range, so all clients would share one rate limit bucket. The warning is logged once.
 */
@Slf4j
final class ClientAddressDiagnostics {

    static final String FORWARDED_FOR_HEADER = "X-Forwarded-For";
    static final String TRUSTED_PROXY_PROPERTY = "server.tomcat.remoteip.internal-proxies";

    private static final int IPV4_ADDRESS_LENGTH = 4;
    private static final int CARRIER_GRADE_NAT_FIRST_OCTET = 100;
    private static final int CARRIER_GRADE_NAT_SECOND_OCTET_MASK = 0xC0;
    private static final int CARRIER_GRADE_NAT_SECOND_OCTET_PREFIX = 0x40;
    private static final int UNIQUE_LOCAL_FIRST_BYTE_MASK = 0xFE;
    private static final int UNIQUE_LOCAL_FIRST_BYTE_PREFIX = 0xFC;
    private static final int BYTE_MASK = 0xFF;

    private final boolean enabled;
    private final AtomicBoolean warned = new AtomicBoolean();

    ClientAddressDiagnostics(boolean enabled) {
        this.enabled = enabled;
    }

    void inspect(HttpServletRequest request) {
        if (!enabled || request.getHeader(FORWARDED_FOR_HEADER) == null) {
            return;
        }
        if (isInternalAddress(request.getRemoteAddr()) && warned.compareAndSet(false, true)) {
            log.warn("A forwarded request resolved to an internal client address, so clients may share one rate limit. "
                    + "Check that the proxy range is listed in {}.", TRUSTED_PROXY_PROPERTY);
        }
    }

    static boolean isInternalAddress(String address) {
        if (address == null || address.isBlank()) {
            return false;
        }
        try {
            InetAddress parsed = InetAddress.getByName(address);
            return parsed.isLoopbackAddress() || parsed.isSiteLocalAddress() || parsed.isLinkLocalAddress()
                    || parsed.isAnyLocalAddress() || isCarrierGradeNat(parsed.getAddress())
                    || isUniqueLocalIpv6(parsed.getAddress());
        } catch (UnknownHostException unparseableAddress) {
            return false;
        }
    }

    private static boolean isCarrierGradeNat(byte[] octets) {
        return octets.length == IPV4_ADDRESS_LENGTH
                && (octets[0] & BYTE_MASK) == CARRIER_GRADE_NAT_FIRST_OCTET
                && (octets[1] & CARRIER_GRADE_NAT_SECOND_OCTET_MASK) == CARRIER_GRADE_NAT_SECOND_OCTET_PREFIX;
    }

    private static boolean isUniqueLocalIpv6(byte[] octets) {
        return octets.length > IPV4_ADDRESS_LENGTH
                && (octets[0] & UNIQUE_LOCAL_FIRST_BYTE_MASK) == UNIQUE_LOCAL_FIRST_BYTE_PREFIX;
    }
}

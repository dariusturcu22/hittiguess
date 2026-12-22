package org.dariusturcu.backend.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Refuses a browser request whose Origin is not a configured frontend. A request without the
 * header does not come from a cross-site page, because browsers always send it on a POST.
 */
@Component
public class AllowedOriginPolicy {

    private final List<String> allowedFrontendOrigins;

    public AllowedOriginPolicy(@Value("${frontend.allowed-origins}") List<String> allowedFrontendOrigins) {
        this.allowedFrontendOrigins = allowedFrontendOrigins;
    }

    public boolean permits(String originHeader) {
        return originHeader == null || allowedFrontendOrigins.contains(originHeader);
    }
}

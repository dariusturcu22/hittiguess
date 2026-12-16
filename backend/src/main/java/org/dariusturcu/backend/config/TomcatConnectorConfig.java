package org.dariusturcu.backend.config;

import org.springframework.boot.tomcat.servlet.TomcatServletWebServerFactory;
import org.springframework.boot.web.server.WebServerFactoryCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class TomcatConnectorConfig {

    // A browser can list more preferred languages than Tomcat accepts by default, and Tomcat
    // fails the whole request above the limit. The request header size limit still bounds the list.
    private static final int MAX_ACCEPTED_LOCALES = 100;

    @Bean
    WebServerFactoryCustomizer<TomcatServletWebServerFactory> acceptedLocaleLimit() {
        return factory -> factory.addConnectorCustomizers(
                connector -> connector.setMaxLocaleCount(MAX_ACCEPTED_LOCALES));
    }
}

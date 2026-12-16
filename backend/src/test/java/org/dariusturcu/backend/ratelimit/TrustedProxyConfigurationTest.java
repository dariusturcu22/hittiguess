package org.dariusturcu.backend.ratelimit;

import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.autoconfigure.context.ConfigurationPropertiesAutoConfiguration;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.boot.tomcat.autoconfigure.servlet.TomcatServletWebServerAutoConfiguration;
import org.springframework.boot.web.server.servlet.context.AnnotationConfigServletWebServerApplicationContext;
import org.springframework.boot.web.server.servlet.context.ServletWebServerApplicationContext;
import org.springframework.boot.web.servlet.ServletRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Starts Tomcat with the real application.properties and checks which peers may set the client address.
 */
class TrustedProxyConfigurationTest {

    private static final String ECHO_PATH = "/echo-client-address";
    private static final String FORWARDED_CLIENT_ADDRESS = "198.51.100.77";
    private static final String LOOPBACK_ADDRESS = "127.0.0.1";
    private static final String UNRELATED_PROXY_RANGE = "203.0.113.0/24";
    private static final String TRUSTED_PROXY_RANGES_VARIABLE = "TRUSTED_PROXY_RANGES";
    private static final String RANDOM_PORT = "server.port=0";

    @Configuration(proxyBeanMethods = false)
    static class EchoConfiguration {
        @Bean
        ServletRegistrationBean<HttpServlet> echoServlet() {
            HttpServlet servlet = new HttpServlet() {
                @Override
                protected void doGet(HttpServletRequest request, HttpServletResponse response) throws IOException {
                    response.getWriter().write(request.getRemoteAddr());
                }
            };
            return new ServletRegistrationBean<>(servlet, ECHO_PATH);
        }
    }

    private final ApplicationContextRunner runner = new ApplicationContextRunner(
            AnnotationConfigServletWebServerApplicationContext::new)
            .withInitializer(new ConfigDataApplicationContextInitializer())
            .withConfiguration(AutoConfigurations.of(
                    ConfigurationPropertiesAutoConfiguration.class, TomcatServletWebServerAutoConfiguration.class))
            .withUserConfiguration(EchoConfiguration.class);

    private static String resolvedClientAddress(ServletWebServerApplicationContext context) throws Exception {
        int port = context.getWebServer().getPort();
        HttpRequest request = HttpRequest.newBuilder(URI.create("http://" + LOOPBACK_ADDRESS + ":" + port + ECHO_PATH))
                .header(ClientAddressDiagnostics.FORWARDED_FOR_HEADER, FORWARDED_CLIENT_ADDRESS)
                .build();
        return HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString()).body();
    }

    @Test
    void aPeerInTheDefaultTrustedRangeMaySetTheClientAddress() {
        runner.withPropertyValues(RANDOM_PORT).run(context -> {
            assertThat(context).hasNotFailed();
            assertThat(resolvedClientAddress((ServletWebServerApplicationContext) context.getSourceApplicationContext()))
                    .isEqualTo(FORWARDED_CLIENT_ADDRESS);
        });
    }

    @Test
    void aPeerOutsideTheConfiguredTrustedRangeCannotSetTheClientAddress() {
        runner.withPropertyValues(RANDOM_PORT, TRUSTED_PROXY_RANGES_VARIABLE + "=" + UNRELATED_PROXY_RANGE).run(context -> {
            assertThat(context).hasNotFailed();
            assertThat(resolvedClientAddress((ServletWebServerApplicationContext) context.getSourceApplicationContext()))
                    .isEqualTo(LOOPBACK_ADDRESS);
        });
    }
}

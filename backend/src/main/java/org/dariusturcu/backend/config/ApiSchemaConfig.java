package org.dariusturcu.backend.config;

import io.swagger.v3.oas.models.media.Schema;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.List;
import java.util.Map;

@Configuration
public class ApiSchemaConfig {

    private static final int REQUIRED_TEXT_MINIMUM_LENGTH = 1;
    private static final int UNSET_MINIMUM_LENGTH = 0;

    // A size limit on a required field publishes a minimum length of zero, which would let the
    // generated frontend schemas accept an empty value.
    @Bean
    public OpenApiCustomizer requiredTextMinimumLength() {
        return openApi -> {
            if (openApi.getComponents() == null || openApi.getComponents().getSchemas() == null) {
                return;
            }
            openApi.getComponents().getSchemas().values().forEach(ApiSchemaConfig::requireText);
        };
    }

    @SuppressWarnings("rawtypes")
    private static void requireText(Schema<?> model) {
        List<String> requiredNames = model.getRequired();
        Map<String, Schema> properties = model.getProperties();
        if (requiredNames == null || properties == null) {
            return;
        }
        requiredNames.stream()
                .map(properties::get)
                .filter(property -> property != null && property.getMinLength() != null
                        && property.getMinLength() == UNSET_MINIMUM_LENGTH)
                .forEach(property -> property.setMinLength(REQUIRED_TEXT_MINIMUM_LENGTH));
    }
}

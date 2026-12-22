package org.dariusturcu.backend.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.media.StringSchema;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class ApiSchemaConfigTest {

    private static final String REQUIRED_NAME = "email";
    private static final String OPTIONAL_NAME = "nickname";

    @Test
    void onlyRequiredTextGetsAMinimumLengthOfOne() {
        Schema<Object> model = new Schema<>();
        model.addProperty(REQUIRED_NAME, new StringSchema().minLength(0));
        model.addProperty(OPTIONAL_NAME, new StringSchema().minLength(0));
        model.setRequired(List.of(REQUIRED_NAME));
        OpenAPI openApi = new OpenAPI().components(new Components().addSchemas("Request", model));

        new ApiSchemaConfig().requiredTextMinimumLength().customise(openApi);

        assertThat(((Schema<?>) model.getProperties().get(REQUIRED_NAME)).getMinLength()).isEqualTo(1);
        assertThat(((Schema<?>) model.getProperties().get(OPTIONAL_NAME)).getMinLength()).isZero();
    }
}

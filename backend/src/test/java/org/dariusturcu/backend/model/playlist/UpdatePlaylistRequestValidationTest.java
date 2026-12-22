package org.dariusturcu.backend.model.playlist;

import jakarta.validation.Validation;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;

import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class UpdatePlaylistRequestValidationTest {

    private static final String APPROVED_COLOR = "cba6f7";
    private static final String APPROVED_TEAL_COLOR = "94e2d5";
    private static final String APPROVED_RED_COLOR = "e78284";
    private static final String UNAPPROVED_HEX_COLOR = "000000";
    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    @Test
    void acceptsAnApprovedPlaylistColor() {
        assertThat(validationErrorsFor(APPROVED_COLOR)).isEmpty();
    }

    @Test
    void acceptsTheTealAndRedPlaylistColors() {
        assertThat(validationErrorsFor(APPROVED_TEAL_COLOR)).isEmpty();
        assertThat(validationErrorsFor(APPROVED_RED_COLOR)).isEmpty();
    }

    @Test
    void acceptsUppercaseAndMixedCaseApprovedPlaylistColors() {
        assertThat(validationErrorsFor("CBA6F7")).isEmpty();
        assertThat(validationErrorsFor("94E2d5")).isEmpty();
    }

    @Test
    void rejectsAValidHexColorOutsideTheApprovedPalette() {
        assertThat(validationErrorsFor(UNAPPROVED_HEX_COLOR)).isNotEmpty();
    }

    @Test
    void acceptsADescriptionAtTheLengthLimit() {
        String descriptionAtLimit = "a".repeat(Playlist.MAX_DESCRIPTION_LENGTH);
        assertThat(validationErrorsForDescription(descriptionAtLimit)).isEmpty();
    }

    @Test
    void rejectsADescriptionOverTheLengthLimit() {
        String descriptionOverLimit = "a".repeat(Playlist.MAX_DESCRIPTION_LENGTH + 1);
        assertThat(validationErrorsForDescription(descriptionOverLimit)).isNotEmpty();
    }

    private Set<ConstraintViolation<UpdatePlaylistRequest>> validationErrorsFor(String color) {
        return validator.validate(new UpdatePlaylistRequest("Playlist", color, null));
    }

    private Set<ConstraintViolation<UpdatePlaylistRequest>> validationErrorsForDescription(String description) {
        return validator.validate(new UpdatePlaylistRequest("Playlist", APPROVED_COLOR, description));
    }
}

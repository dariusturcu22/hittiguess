package org.dariusturcu.backend.model.group;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class GuestIdentityTest {

    @Test
    void acceptsAPlainName() {
        assertThat(GuestNameFilter.isValid("Darius")).isTrue();
        assertThat(GuestNameFilter.clean("  Darius  ")).isEqualTo("Darius");
    }

    @Test
    void rejectsABlankOrSpacesOnlyName() {
        assertThat(GuestNameFilter.isValid("")).isFalse();
        assertThat(GuestNameFilter.isValid("   ")).isFalse();
        assertThat(GuestNameFilter.isValid(null)).isFalse();
    }

    @Test
    void rejectsAControlCharacterName() {
        assertThat(GuestNameFilter.isValid("bad\u0007name")).isFalse();
    }

    @Test
    void rejectsANameOverThirtyCharacters() {
        assertThat(GuestNameFilter.isValid("x".repeat(31))).isFalse();
        assertThat(GuestNameFilter.isValid("x".repeat(30))).isTrue();
    }

    @Test
    void acceptsOnlyAPictureIdFromTheFixedSet() {
        assertThat(GuestPictures.isValid("fox")).isTrue();
        assertThat(GuestPictures.isValid("dragon")).isFalse();
        assertThat(GuestPictures.isValid(null)).isFalse();
    }
}

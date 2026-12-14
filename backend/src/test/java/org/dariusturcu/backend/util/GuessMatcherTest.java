package org.dariusturcu.backend.util;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class GuessMatcherTest {

    @Test
    void normalizeLowercasesStripsDiacriticsPunctuationAndCollapsesWhitespace() {
        assertThat(GuessMatcher.normalize("  Bohémian   Rhapsody!!  ")).isEqualTo("bohemian rhapsody");
        assertThat(GuessMatcher.normalize("Guns N' Roses")).isEqualTo("guns n roses");
    }

    @Test
    void aSingleCharacterTypoIsWithinBudgetAndCountsAsCorrect() {
        assertThat(GuessMatcher.matches("Qeen", "Queen")).isTrue();
        assertThat(GuessMatcher.matches("Bohemian Rhapsofy", "Bohemian Rhapsody")).isTrue();
    }

    @Test
    void aGuessWhoseLengthDiffersByMoreThanTheBudgetNeverMatches() {
        assertThat(GuessMatcher.matches("Queen" + "x".repeat(10_000), "Queen")).isFalse();
        assertThat(GuessMatcher.matches("Quee", "Queen")).isTrue();
        assertThat(GuessMatcher.matches("Que", "Queen")).isFalse();
    }

    @Test
    void twoEditsAwayFallsOutsideTheBudget() {
        assertThat(GuessMatcher.matches("Bohemian Rhapfady", "Bohemian Rhapsody")).isFalse();
    }

    @Test
    void anAdjacentTranspositionCountsAsOneEditNotTwo() {
        assertThat(GuessMatcher.matches("Bohemian Rhapsdoy", "Bohemian Rhapsody")).isTrue();
    }

    @Test
    void aMissingWordFailsDespiteNormalization() {
        assertThat(GuessMatcher.matches("Beatles", "The Beatles")).isFalse();
    }

    @Test
    void aReorderedPairOfWordsFails() {
        assertThat(GuessMatcher.matches("Rhapsody Bohemian", "Bohemian Rhapsody")).isFalse();
    }

    @Test
    void anAddedWordFails() {
        assertThat(GuessMatcher.matches("Bohemian Rhapsody Song", "Bohemian Rhapsody")).isFalse();
    }

    @Test
    void aShortUnrelatedRealWordSwappedInFailsTheSameAsALongTypo() {
        assertThat(GuessMatcher.matches("Guns App Roses", "Guns N' Roses")).isFalse();
        assertThat(GuessMatcher.matches("Guns and Roses", "Guns N' Roses")).isFalse();
    }

    @Test
    void blankOrEmptyGuessesNeverMatch() {
        assertThat(GuessMatcher.matches("", "Queen")).isFalse();
        assertThat(GuessMatcher.matches("   ", "Queen")).isFalse();
        assertThat(GuessMatcher.matches(null, "Queen")).isFalse();
    }

    @Test
    void matchesAnyArtistAcceptsASingleCorrectNameOnAMultiArtistSong() {
        List<String> artistNames = List.of("Queen", "David Bowie");

        assertThat(GuessMatcher.matchesAnyArtist("David Bowie", artistNames)).isTrue();
        assertThat(GuessMatcher.matchesAnyArtist("Queeen", artistNames)).isTrue();
        assertThat(GuessMatcher.matchesAnyArtist("Elton John", artistNames)).isFalse();
    }
}

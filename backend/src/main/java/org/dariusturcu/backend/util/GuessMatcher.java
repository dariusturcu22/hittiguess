package org.dariusturcu.backend.util;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

// Typo-tolerant matching for guesses using normalization and Damerau-Levenshtein distance up to 1.
public final class GuessMatcher {

    private static final int EDIT_DISTANCE_BUDGET = 1;
    private static final String NON_LETTER_OR_DIGIT_PATTERN = "[^\\p{L}\\p{Nd}\\s]";
    private static final String COMBINING_DIACRITICAL_MARK_PATTERN = "\\p{M}";
    private static final String WHITESPACE_RUN_PATTERN = "\\s+";
    private static final Pattern INNERMOST_BRACKETED_PART = Pattern.compile("\\([^()\\[\\]]*\\)|\\[[^()\\[\\]]*\\]");

    private GuessMatcher() {
    }

    public static String normalize(String input) {
        if (input == null) {
            return "";
        }
        String withoutDiacritics = Normalizer.normalize(input, Normalizer.Form.NFD)
                .replaceAll(COMBINING_DIACRITICAL_MARK_PATTERN, "");
        String lowercased = withoutDiacritics.toLowerCase(Locale.ROOT);
        String withoutPunctuation = lowercased.replaceAll(NON_LETTER_OR_DIGIT_PATTERN, "");
        return withoutPunctuation.trim().replaceAll(WHITESPACE_RUN_PATTERN, " ");
    }

    public static boolean matches(String guess, String canonicalAnswer) {
        String normalizedGuess = normalize(guess);
        String normalizedAnswer = normalize(canonicalAnswer);
        if (normalizedGuess.isEmpty()) {
            return false;
        }
        // Skip matrix allocation when length difference already exceeds edit budget.
        if (Math.abs(normalizedGuess.length() - normalizedAnswer.length()) > EDIT_DISTANCE_BUDGET) {
            return false;
        }
        return damerauLevenshteinDistance(normalizedGuess, normalizedAnswer) <= EDIT_DISTANCE_BUDGET;
    }

    // A bracketed part of a title is optional: the guess may include it or leave it out.
    public static boolean matchesTitle(String guess, String canonicalTitle) {
        if (matches(guess, canonicalTitle)) {
            return true;
        }
        String titleWithoutBrackets = removeBracketedParts(canonicalTitle);
        // A title that is bracketed as a whole has nothing left to compare against.
        return !normalize(titleWithoutBrackets).isEmpty() && matches(guess, titleWithoutBrackets);
    }

    private static String removeBracketedParts(String title) {
        if (title == null) {
            return "";
        }
        String remaining = title;
        String previous;
        do {
            previous = remaining;
            remaining = INNERMOST_BRACKETED_PART.matcher(previous).replaceAll("");
        } while (!remaining.equals(previous));
        return remaining;
    }

    public static boolean matchesAnyArtist(String guess, List<String> artistNames) {
        return artistNames.stream().anyMatch(artistName -> matches(guess, artistName));
    }

    // Restricted Damerau-Levenshtein (optimal string alignment), equivalent to unrestricted for budget 1.
    private static int damerauLevenshteinDistance(String firstString, String secondString) {
        int firstLength = firstString.length();
        int secondLength = secondString.length();
        int[][] distance = new int[firstLength + 1][secondLength + 1];

        for (int rowIndex = 0; rowIndex <= firstLength; rowIndex++) {
            distance[rowIndex][0] = rowIndex;
        }
        for (int columnIndex = 0; columnIndex <= secondLength; columnIndex++) {
            distance[0][columnIndex] = columnIndex;
        }

        for (int rowIndex = 1; rowIndex <= firstLength; rowIndex++) {
            for (int columnIndex = 1; columnIndex <= secondLength; columnIndex++) {
                int substitutionCost = firstString.charAt(rowIndex - 1) == secondString.charAt(columnIndex - 1) ? 0 : 1;
                int deletion = distance[rowIndex - 1][columnIndex] + 1;
                int insertion = distance[rowIndex][columnIndex - 1] + 1;
                int substitution = distance[rowIndex - 1][columnIndex - 1] + substitutionCost;
                int bestSoFar = Math.min(Math.min(deletion, insertion), substitution);

                boolean canTranspose = rowIndex > 1 && columnIndex > 1
                        && firstString.charAt(rowIndex - 1) == secondString.charAt(columnIndex - 2)
                        && firstString.charAt(rowIndex - 2) == secondString.charAt(columnIndex - 1);
                if (canTranspose) {
                    int transposition = distance[rowIndex - 2][columnIndex - 2] + 1;
                    bestSoFar = Math.min(bestSoFar, transposition);
                }

                distance[rowIndex][columnIndex] = bestSoFar;
            }
        }

        return distance[firstLength][secondLength];
    }
}

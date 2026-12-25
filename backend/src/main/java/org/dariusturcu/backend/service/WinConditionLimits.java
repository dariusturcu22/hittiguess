package org.dariusturcu.backend.service;

// The highest card target a game allows. Larger games get a lower one so they still end.
final class WinConditionLimits {

    private static final int SMALL_GROUP_MAX_SIZE = 3;
    static final int MAX_CARD_COUNT_SMALL_GROUP = 20;
    static final int MAX_CARD_COUNT_LARGE_GROUP = 15;

    private WinConditionLimits() {
    }

    static int maximumCardCount(int playerCount) {
        return playerCount <= SMALL_GROUP_MAX_SIZE ? MAX_CARD_COUNT_SMALL_GROUP : MAX_CARD_COUNT_LARGE_GROUP;
    }
}

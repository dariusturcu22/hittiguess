package org.dariusturcu.backend.model.user;

import java.util.List;
import java.util.concurrent.ThreadLocalRandom;

// The ready-made pictures that guests and accounts choose from. The frontend holds the artwork of each id.
public final class ReadyMadePictures {

    public static final List<String> PICTURE_IDS = List.of(
            "fox", "frog", "panda", "owl", "cat",
            "dog", "koala", "rabbit", "tiger", "monkey",
            "pig", "lion", "penguin", "duck", "bear",
            "sloth", "raccoon", "unicorn", "hedgehog", "shark");

    // Marks a stored avatar as a ready-made picture instead of an image address.
    private static final String AVATAR_PREFIX = "guest-picture:";

    public static boolean isValid(String pictureId) {
        return pictureId != null && PICTURE_IDS.contains(pictureId);
    }

    public static String avatarOf(String pictureId) {
        return AVATAR_PREFIX + pictureId;
    }

    public static boolean isReadyMadeAvatar(String avatarUrl) {
        return avatarUrl != null && avatarUrl.startsWith(AVATAR_PREFIX);
    }

    public static String randomPictureId() {
        return PICTURE_IDS.get(ThreadLocalRandom.current().nextInt(PICTURE_IDS.size()));
    }

    private ReadyMadePictures() {
    }
}

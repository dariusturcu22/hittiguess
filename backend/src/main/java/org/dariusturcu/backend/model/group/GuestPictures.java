package org.dariusturcu.backend.model.group;

import java.util.List;
import java.util.Set;

// The fixed set of ready-made pictures a guest can pick. Guests cannot upload. The ids are
// stable strings so the frontend can map each to an image and the set is easy to replace
// later. The server only checks that a chosen id is in this set.
public final class GuestPictures {

    public static final List<String> PICTURE_IDS = List.of(
            "fox",
            "owl",
            "cat",
            "frog",
            "bear",
            "panda",
            "koala",
            "penguin");

    // Marks a member or player avatar as a ready-made picture instead of an image address.
    private static final String AVATAR_PREFIX = "guest-picture:";

    private static final Set<String> ALLOWED = Set.copyOf(PICTURE_IDS);

    public static boolean isValid(String pictureId) {
        return pictureId != null && ALLOWED.contains(pictureId);
    }

    public static String avatarOf(String pictureId) {
        return AVATAR_PREFIX + pictureId;
    }

    private GuestPictures() {
    }
}

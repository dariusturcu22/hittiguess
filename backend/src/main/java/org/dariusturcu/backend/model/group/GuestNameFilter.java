package org.dariusturcu.backend.model.group;

import java.util.regex.Pattern;

// Checks a guest's chosen name with the same rules as a member display name: 1 to 30
// characters, no control characters, and at least one non-space character. The name is
// trimmed first, so leading and trailing spaces do not pass as content.
public final class GuestNameFilter {

    private static final Pattern VALID_NAME = Pattern.compile(MemberIdentityConstraints.DISPLAY_NAME_PATTERN);

    public static boolean isValid(String name) {
        if (name == null) {
            return false;
        }
        String trimmed = name.trim();
        if (trimmed.isEmpty() || trimmed.length() > MemberIdentityConstraints.DISPLAY_NAME_MAX_LENGTH) {
            return false;
        }
        return VALID_NAME.matcher(trimmed).matches();
    }

    public static String clean(String name) {
        return name == null ? "" : name.trim();
    }

    private GuestNameFilter() {
    }
}

package org.dariusturcu.backend.security;

import org.dariusturcu.backend.exception.AdminAccessRequiredException;
import org.dariusturcu.backend.exception.AdminTwoFactorRequiredException;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.security.util.SecurityUtils;
import org.springframework.stereotype.Component;

/**
 * Gates every admin-only endpoint on the ADMIN role and on two-factor authentication. Any
 * admin-scoped operation calls requireAdmin before acting, so a non-admin account can never reach
 * catalog-seeding or backlog-status behavior, and an admin account without two-factor is refused
 * until it enrols through the two-factor setup routes.
 */
@Component
public class AdminAccessGuard {

    public boolean isAdmin(User user) {
        return user != null && user.getRole() == Role.ADMIN;
    }

    public void requireAdmin() {
        User currentUser = SecurityUtils.getCurrentUser();
        if (!isAdmin(currentUser)) {
            throw new AdminAccessRequiredException();
        }
        if (!currentUser.isTwoFactorEnabled()) {
            throw new AdminTwoFactorRequiredException();
        }
    }
}

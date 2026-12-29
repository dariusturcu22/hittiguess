package org.dariusturcu.backend.history;

import io.swagger.v3.oas.annotations.media.Schema;

import java.util.List;

/**
 * How many people finished a game. The estimate counts accounts and guest browsers that share a
 * device as one person. Test accounts are left out of every number.
 */
public record PlayerCount(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) int estimatedPlayers,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) int accounts,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) int guestDevices,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED) List<TestAccount> testAccounts) {

    public record TestAccount(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) long userId,
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED) String username) {
    }
}

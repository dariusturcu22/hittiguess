package org.dariusturcu.backend.model.mapper;

import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.TermsVersion;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.model.user.UserDetailDTO;
import org.dariusturcu.backend.service.RemotePlayModeAllowlist;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class UserMapperTest {

    private static final Long USER_ID = 7L;

    private final UserMapper userMapper =
            new UserMapper(new RemotePlayModeAllowlist(RemotePlayModeAllowlist.ALL_ACCOUNTS));

    @Test
    void detailCarriesTheAdminRole() {
        UserDetailDTO detail = userMapper.toDetailDTO(accountWithRole(Role.ADMIN), List.of());

        assertThat(detail.role()).isEqualTo(Role.ADMIN);
    }

    @Test
    void detailCarriesTheUserRole() {
        UserDetailDTO detail = userMapper.toDetailDTO(accountWithRole(Role.USER), List.of());

        assertThat(detail.role()).isEqualTo(Role.USER);
    }

    @Test
    void detailCarriesTwoFactorEnabledState() {
        User user = accountWithRole(Role.USER);
        user.setTwoFactorEnabled(true);
        UserDetailDTO detail = userMapper.toDetailDTO(user, List.of());

        assertThat(detail.twoFactorEnabled()).isTrue();
    }

    @Test
    void detailCarriesRemotePlayModeAllowedState() {
        UserMapper deniedMapper = new UserMapper(new RemotePlayModeAllowlist(""));
        User user = accountWithRole(Role.USER);
        user.setEmail("stranger@example.com");

        assertThat(userMapper.toDetailDTO(user, List.of()).remotePlayModeAllowed()).isTrue();
        assertThat(deniedMapper.toDetailDTO(user, List.of()).remotePlayModeAllowed()).isFalse();
    }

    @Test
    void theHowToPlayPromptIsPendingUntilTheAccountHasSeenIt() {
        User user = accountWithRole(Role.USER);
        assertThat(userMapper.toDetailDTO(user, List.of()).howToPlayPromptPending()).isTrue();

        user.setHowToPlaySeen(true);
        assertThat(userMapper.toDetailDTO(user, List.of()).howToPlayPromptPending()).isFalse();
    }

    @Test
    void aGuestNeverGetsTheHowToPlayPrompt() {
        User guest = accountWithRole(Role.USER);
        guest.setAuthProvider(AuthProvider.GUEST);

        assertThat(userMapper.toDetailDTO(guest, List.of()).howToPlayPromptPending()).isFalse();
    }

    @Test
    void termsAcceptanceIsRequiredUntilTheCurrentVersionIsRecorded() {
        User user = accountWithRole(Role.USER);
        assertThat(userMapper.toDetailDTO(user, List.of()).termsAcceptanceRequired()).isTrue();

        user.setAcceptedTermsVersion("2025-01-01");
        assertThat(userMapper.toDetailDTO(user, List.of()).termsAcceptanceRequired()).isTrue();

        user.setAcceptedTermsVersion(TermsVersion.CURRENT);
        assertThat(userMapper.toDetailDTO(user, List.of()).termsAcceptanceRequired()).isFalse();

        User guest = accountWithRole(Role.USER);
        guest.setAuthProvider(AuthProvider.GUEST);
        assertThat(userMapper.toDetailDTO(guest, List.of()).termsAcceptanceRequired()).isFalse();
    }

    private User accountWithRole(Role role) {
        User user = new User();
        user.setId(USER_ID);
        user.setUsername("account-username");
        user.setAuthProvider(AuthProvider.LOCAL);
        user.setRole(role);
        return user;
    }
}

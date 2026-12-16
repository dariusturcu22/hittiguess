package org.dariusturcu.backend.service;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class RegistrationGateTest {

    @Test
    void registrationIsOpenByDefault() {
        RegistrationGate gate = new RegistrationGate(false);

        assertThat(gate.isWaitlistEnabled()).isFalse();
        assertThatCode(gate::requireRegistrationOpen).doesNotThrowAnyException();
    }

    @Test
    void theConfiguredDefaultCanStartTheWaitlistOn() {
        RegistrationGate gate = new RegistrationGate(true);

        assertThat(gate.isWaitlistEnabled()).isTrue();
    }

    @Test
    void requireRegistrationOpenRefusesWithServiceUnavailableWhileOnTheWaitlist() {
        RegistrationGate gate = new RegistrationGate(false);
        gate.setWaitlistEnabled(true);

        assertThatThrownBy(gate::requireRegistrationOpen)
                .isInstanceOf(ResponseStatusException.class)
                .hasFieldOrPropertyWithValue("statusCode", HttpStatus.SERVICE_UNAVAILABLE)
                .hasMessageContaining(RegistrationGate.WAITLIST_MESSAGE);
    }

    @Test
    void theSwitchTogglesBackAndForth() {
        RegistrationGate gate = new RegistrationGate(false);

        gate.setWaitlistEnabled(true);
        assertThat(gate.isWaitlistEnabled()).isTrue();

        gate.setWaitlistEnabled(false);
        assertThat(gate.isWaitlistEnabled()).isFalse();
        assertThatCode(gate::requireRegistrationOpen).doesNotThrowAnyException();
    }
}

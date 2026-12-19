package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.group.AudioCheckStatus;
import org.dariusturcu.backend.model.group.DjMode;
import org.dariusturcu.backend.model.group.PlayMode;
import org.dariusturcu.backend.model.session.GameSession;
import org.dariusturcu.backend.model.session.Player;
import org.dariusturcu.backend.model.session.PlayerStatus;
import org.dariusturcu.backend.model.user.User;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class RemotePlayModePolicyTest {

    private static final long FIXED_DJ_ID = 2L;
    private static final long FIXED_DJ_USER_ID = 12L;

    private final RemotePlayModePolicy policy = new RemotePlayModePolicy();

    @Test
    void aRotatingSessionRequiresEveryActivePlayerWhoCanDj() {
        GameSession session = new GameSession();
        session.setDjMode(DjMode.ROTATING);
        Player ableSharer = player(session, 1L, 0, true, PlayerStatus.ACTIVE);
        Player unableSharer = player(session, 2L, 1, false, PlayerStatus.ACTIVE);
        Player leftSharer = player(session, 3L, 2, true, PlayerStatus.LEFT);

        assertThat(policy.requiresAudioShare(session, ableSharer)).isTrue();
        assertThat(policy.requiresAudioShare(session, unableSharer)).isFalse();
        assertThat(policy.requiresAudioShare(session, leftSharer)).isFalse();
    }

    @Test
    void aFixedSessionRequiresOnlyTheFixedDj() {
        GameSession session = new GameSession();
        session.setDjMode(DjMode.FIXED);
        session.setFixedDjPlayerId(FIXED_DJ_ID);
        Player fixedDj = player(session, FIXED_DJ_ID, 0, true, PlayerStatus.ACTIVE);
        Player otherSharer = player(session, 3L, 1, true, PlayerStatus.ACTIVE);

        assertThat(policy.requiresAudioShare(session, fixedDj)).isTrue();
        assertThat(policy.requiresAudioShare(session, otherSharer)).isFalse();
    }

    @Test
    void aRequiredSharerWithMissingOrUntestedAudioPausesPlay() {
        GameSession session = new GameSession();
        session.setDjMode(DjMode.FIXED);
        session.setFixedDjPlayerId(FIXED_DJ_ID);
        Player fixedDj = player(session, FIXED_DJ_ID, 0, true, PlayerStatus.ACTIVE);
        player(session, 3L, 1, true, PlayerStatus.ACTIVE).setAudioStatus(AudioCheckStatus.TESTING);

        fixedDj.setAudioStatus(AudioCheckStatus.OK);
        assertThat(policy.pausesForAudio(session)).isFalse();

        fixedDj.setAudioStatus(AudioCheckStatus.NOT_SHARED);
        assertThat(policy.pausesForAudio(session)).isTrue();

        fixedDj.setAudioStatus(null);
        assertThat(policy.pausesForAudio(session)).isFalse();
    }

    @Test
    void aRoomSessionRequiresNoAudioSharesAndNeverPauses() {
        GameSession session = new GameSession();
        session.setPlayMode(PlayMode.ROOM);
        session.setDjMode(DjMode.FIXED);
        session.setFixedDjPlayerId(FIXED_DJ_ID);
        Player fixedDj = player(session, FIXED_DJ_ID, 0, true, PlayerStatus.ACTIVE);
        Player otherSharer = player(session, 3L, 1, true, PlayerStatus.ACTIVE);
        fixedDj.setAudioStatus(AudioCheckStatus.NOT_SHARED);
        otherSharer.setAudioStatus(AudioCheckStatus.FAILED);

        assertThat(policy.requiresAudioShare(session, fixedDj)).isFalse();
        assertThat(policy.requiresAudioShare(session, otherSharer)).isFalse();
        assertThat(policy.pausesForAudio(session)).isFalse();
        assertThat(SessionAudioRules.requiredSharers(session)).isEmpty();
        assertThat(SessionAudioRules.blockingSharers(session)).isEmpty();
    }

    private Player player(GameSession session, long id, int turnOrder, boolean canDj, PlayerStatus status) {
        User user = new User();
        user.setId(id + 10L);
        Player player = new Player();
        player.setId(id);
        player.setUser(user);
        player.setTurnOrder(turnOrder);
        player.setCanDj(canDj);
        player.setStatus(status);
        player.setSession(session);
        session.getPlayers().add(player);
        return player;
    }
}

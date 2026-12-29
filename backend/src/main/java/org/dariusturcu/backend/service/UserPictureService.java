package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.exception.ResourceType;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.MemberRepository;
import org.dariusturcu.backend.repository.PlayerRepository;
import org.dariusturcu.backend.repository.PlaylistMembershipRepository;
import org.dariusturcu.backend.repository.UserPictureRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.websocket.SessionEventType;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

/** Stores the uploaded picture of an account and shows it to the people the account plays with. */
@Service
@RequiredArgsConstructor
@Transactional
public class UserPictureService {

    private final UserPictureRepository userPictureRepository;
    private final UserRepository userRepository;
    private final MemberRepository memberRepository;
    private final PlayerRepository playerRepository;
    private final PlaylistMembershipRepository playlistMembershipRepository;
    private final GameSessionStore gameSessionStore;
    private final GroupService groupService;

    public void storePicture(Long userId, byte[] picture) {
        if (userPictureRepository.replaceImage(userId, picture) == 0) {
            throw new ResourceNotFoundException(ResourceType.USER, userId);
        }
        String pictureUrl = userRepository.findById(userId).map(User::getPictureUrl).orElseThrow();
        playlistMembershipRepository.replaceAvatarUrlsOfUser(userId, pictureUrl);
        // A game action locks the session before the group, so the picture change keeps that order.
        List<Long> sessionIds = playerRepository.findSessionIdsByUserId(userId);
        sessionIds.forEach(gameSessionStore::lockAndGetSession);
        playerRepository.replaceAvatarUrlsOfUser(userId, pictureUrl);
        sessionIds.forEach(sessionId -> gameSessionStore.publishSessionEvent(
                SessionEventType.PLAYER_PICTURE_CHANGED, gameSessionStore.getSession(sessionId)));
        groupService.changeMemberPicture(userId, pictureUrl);
    }

    @Transactional(readOnly = true)
    public byte[] readPicture(Long userId) {
        return userPictureRepository.findImage(userId)
                .filter(image -> image.length > 0)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User has no custom avatar"));
    }
}

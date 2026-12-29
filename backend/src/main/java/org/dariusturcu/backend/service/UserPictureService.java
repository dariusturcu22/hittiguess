package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.exception.ResourceType;
import org.dariusturcu.backend.model.user.ChoosePictureRequest;
import org.dariusturcu.backend.model.user.PictureSource;
import org.dariusturcu.backend.model.user.ReadyMadePictures;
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

/** Stores the picture choice of an account and shows it to the people the account plays with. */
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
        userRepository.changePictureSource(userId, PictureSource.UPLOADED);
        showCurrentPicture(userId);
    }

    public void choosePicture(Long userId, ChoosePictureRequest request) {
        switch (request.source()) {
            case READY_MADE -> {
                if (!ReadyMadePictures.isValid(request.readyMadePicture())) {
                    throw new IllegalArgumentException("Pick one of the ready-made pictures");
                }
                userRepository.chooseReadyMadePicture(userId, request.readyMadePicture());
            }
            case UPLOADED -> {
                if (!userPictureRepository.hasImage(userId)) {
                    throw new IllegalArgumentException("Upload a photo first");
                }
                userRepository.changePictureSource(userId, PictureSource.UPLOADED);
            }
            case PROVIDER -> {
                if (findUser(userId).getImageUrl() == null) {
                    throw new IllegalArgumentException("This account has no Google picture");
                }
                userRepository.changePictureSource(userId, PictureSource.PROVIDER);
            }
        }
        showCurrentPicture(userId);
    }

    /** Deletes the uploaded photo. An account that showed it returns to its ready-made picture. */
    public void deletePicture(Long userId) {
        PictureSource currentSource = findUser(userId).getPictureSource();
        userPictureRepository.replaceImage(userId, null);
        if (currentSource == PictureSource.UPLOADED) {
            userRepository.changePictureSource(userId, PictureSource.READY_MADE);
            showCurrentPicture(userId);
        }
    }

    private User findUser(Long userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.USER, userId));
    }

    /** Copies the picture of the account to its playlists, its lobby and its running games, and tells the people there. */
    public void showCurrentPicture(Long userId) {
        String pictureUrl = findUser(userId).getPictureUrl();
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

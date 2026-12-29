package org.dariusturcu.backend.model.mapper;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.model.playlist.PlaylistSummaryDTO;
import org.dariusturcu.backend.model.user.*;
import org.dariusturcu.backend.service.RemotePlayModeAllowlist;

import org.springframework.stereotype.Component;

import java.util.List;

@Component
@RequiredArgsConstructor
public class UserMapper {

    private final RemotePlayModeAllowlist remotePlayModeAllowlist;

    public UserSummaryDTO toSummaryDTO(User user) {
        return new UserSummaryDTO(
                user.getId(),
                user.getUsername()
        );
    }

    public UserDetailDTO toDetailDTO(User user, List<PlaylistSummaryDTO> playlists) {
        return new UserDetailDTO(
                user.getId(),
                user.getUsername(),
                user.getEmail(),
                user.getImageUrl(),
                user.getUploadedPictureUrl(),
                user.getPictureUrl(),
                user.getPictureSource(),
                user.getReadyMadePicture(),
                user.getAuthProvider().name(),
                user.getRole(),
                user.isTwoFactorEnabled(),
                remotePlayModeAllowlist.isAllowed(user),
                user.isChatMuted(),
                !user.isHowToPlaySeen() && user.getAuthProvider() != AuthProvider.GUEST,
                user.getAuthProvider() != AuthProvider.GUEST
                        && !TermsVersion.CURRENT.equals(user.getAcceptedTermsVersion()),
                playlists
        );
    }

    public User toEntity(CreateUserRequest request) {
        return new User(

        );
    }
}

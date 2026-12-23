package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.exception.ResourceType;
import org.dariusturcu.backend.model.moderation.ChatMutedAccountDTO;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.util.SecurityUtils;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/** The admin mute of an account's chat, guests included. A muted account still reads chat and plays. */
@Service
@RequiredArgsConstructor
@Transactional
public class ChatMuteService {

    private static final String OWN_ACCOUNT_MESSAGE = "You cannot mute your own chat";
    private static final String ADMIN_ACCOUNT_MESSAGE = "An admin account's chat cannot be muted";
    private static final String ALREADY_MUTED_MESSAGE = "This account's chat is already muted";
    private static final String NOT_MUTED_MESSAGE = "This account's chat is not muted";

    private final UserRepository userRepository;

    public void mute(Long userId) {
        if (SecurityUtils.getCurrentUser().getId().equals(userId)) {
            throw new ConflictException(OWN_ACCOUNT_MESSAGE);
        }
        User target = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.USER, userId));
        if (target.getRole() == Role.ADMIN) {
            throw new ConflictException(ADMIN_ACCOUNT_MESSAGE);
        }
        if (userRepository.updateChatMuted(userId, true) == 0) {
            throw new ConflictException(ALREADY_MUTED_MESSAGE);
        }
    }

    public void unmute(Long userId) {
        change(userId, false, NOT_MUTED_MESSAGE);
    }

    @Transactional(readOnly = true)
    public List<ChatMutedAccountDTO> mutedAccounts() {
        return userRepository.findByChatMutedTrueOrderByUsernameAscIdAsc().stream()
                .map(user -> new ChatMutedAccountDTO(
                        user.getId(), user.getUsername(), user.getAuthProvider() == AuthProvider.GUEST))
                .toList();
    }

    private void change(Long userId, boolean chatMuted, String unchangedMessage) {
        if (!userRepository.existsById(userId)) {
            throw new ResourceNotFoundException(ResourceType.USER, userId);
        }
        if (userRepository.updateChatMuted(userId, chatMuted) == 0) {
            throw new ConflictException(unchangedMessage);
        }
    }
}

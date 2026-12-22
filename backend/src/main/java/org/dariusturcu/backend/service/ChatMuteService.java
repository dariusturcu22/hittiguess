package org.dariusturcu.backend.service;

import lombok.RequiredArgsConstructor;
import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.exception.ResourceType;
import org.dariusturcu.backend.model.moderation.ChatMutedAccountDTO;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/** The admin mute of an account's chat, guests included. A muted account still reads chat and plays. */
@Service
@RequiredArgsConstructor
@Transactional
public class ChatMuteService {

    private static final String ALREADY_MUTED_MESSAGE = "This account's chat is already muted";
    private static final String NOT_MUTED_MESSAGE = "This account's chat is not muted";

    private final UserRepository userRepository;

    public void mute(Long userId) {
        change(userId, true, ALREADY_MUTED_MESSAGE);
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

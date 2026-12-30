package org.dariusturcu.backend.service;

import org.dariusturcu.backend.exception.RateLimitExceededException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.exception.ResourceType;
import org.dariusturcu.backend.model.group.ChatMessage;
import org.dariusturcu.backend.model.group.ChatMessageDTO;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.ratelimit.RateLimiterRegistry;
import org.dariusturcu.backend.repository.ChatMessageRepository;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.websocket.GroupDestinations;

import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

// Member-only group chat send and history.
// Serializes to JSON directly because the simple STOMP broker lacks a Jackson converter.
@Service
@Transactional
public class ChatService {

    static final int MAX_MESSAGES_PER_WINDOW = 5;
    static final Duration RATE_LIMIT_WINDOW = Duration.ofSeconds(10);
    static final int HISTORY_PAGE_SIZE = 50;
    static final String MUTED_MESSAGE = "An admin muted your chat";

    private final ChatMessageRepository chatMessageRepository;
    private final GroupRepository groupRepository;
    private final SimpMessagingTemplate messagingTemplate;
    private final ObjectMapper objectMapper;
    private final AbuseVisibilityEvents abuseVisibilityEvents;
    private final RateLimiterRegistry rateLimiterRegistry =
            new RateLimiterRegistry(MAX_MESSAGES_PER_WINDOW, RATE_LIMIT_WINDOW);

    public ChatService(ChatMessageRepository chatMessageRepository, GroupRepository groupRepository,
                       SimpMessagingTemplate messagingTemplate, ObjectMapper objectMapper,
                       AbuseVisibilityEvents abuseVisibilityEvents) {
        this.chatMessageRepository = chatMessageRepository;
        this.groupRepository = groupRepository;
        this.messagingTemplate = messagingTemplate;
        this.objectMapper = objectMapper;
        this.abuseVisibilityEvents = abuseVisibilityEvents;
    }

    public ChatMessageDTO sendMessage(Long groupId, Long senderUserId, String content) {
        Group group = findGroup(groupId);
        Member sender = requireMembership(group, senderUserId);
        if (sender.getUser().isChatMuted()) {
            throw new AccessDeniedException(MUTED_MESSAGE);
        }

        validateContentLength(content);
        enforceRateLimit(groupId, senderUserId);

        ChatMessage message = new ChatMessage();
        message.setGroup(group);
        message.setSender(sender.getUser());
        message.setContent(content);
        message.setCreatedAt(Instant.now());
        ChatMessage saved = chatMessageRepository.save(message);

        ChatMessageDTO result = toDTO(saved, sender);
        broadcast(groupId, result);
        return result;
    }

    @Transactional(readOnly = true)
    public List<ChatMessageDTO> getHistory(Long groupId, Long requestingUserId) {
        Group group = findGroup(groupId);
        requireMembership(group, requestingUserId);

        Pageable mostRecentPage = PageRequest.of(0, HISTORY_PAGE_SIZE);
        List<ChatMessage> messages =
                chatMessageRepository.findByGroupIdOrderByCreatedAtDesc(groupId, mostRecentPage);

        return messages.stream()
                .map(message -> toHistoryDTO(message, group))
                .toList();
    }

    private void validateContentLength(String content) {
        if (content == null || content.isBlank()) {
            throw new IllegalArgumentException("A chat message cannot be empty");
        }
        if (content.length() > ChatMessage.MAX_CONTENT_LENGTH) {
            throw new IllegalArgumentException(
                    "A chat message cannot exceed " + ChatMessage.MAX_CONTENT_LENGTH + " characters");
        }
    }

    private void enforceRateLimit(Long groupId, Long senderUserId) {
        String rateLimitKey = groupId + ":" + senderUserId;
        if (!rateLimiterRegistry.tryConsume(rateLimitKey)) {
            abuseVisibilityEvents.recordChatRateLimitExceeded(senderUserId, groupId);
            throw new RateLimitExceededException(
                    "Sending messages too quickly, wait a moment before sending another");
        }
    }

    private void broadcast(Long groupId, ChatMessageDTO message) {
        messagingTemplate.convertAndSend(
                GroupDestinations.chatTopic(groupId), objectMapper.writeValueAsString(message));
    }

    private Group findGroup(Long groupId) {
        return groupRepository.findById(groupId)
                .orElseThrow(() -> new ResourceNotFoundException(ResourceType.GROUP, groupId));
    }

    private Member requireMembership(Group group, Long userId) {
        return findMember(group, userId)
                .orElseThrow(() -> new AccessDeniedException("You are not a member of this group"));
    }

    private Optional<Member> findMember(Group group, Long userId) {
        return group.getMembers().stream()
                .filter(member -> member.getUser().getId().equals(userId))
                .findFirst();
    }

    // Messages outlive the membership of their sender, whose name in the group is then gone.
    private ChatMessageDTO toHistoryDTO(ChatMessage message, Group group) {
        User sender = message.getSender();
        return findMember(group, sender.getId())
                .map(member -> toDTO(message, member))
                .orElseGet(() -> toDTO(message, sender.getUsername(), sender.getPictureUrl()));
    }

    private ChatMessageDTO toDTO(ChatMessage message, Member sender) {
        return toDTO(message, sender.getDisplayName(), sender.getAvatarUrl());
    }

    private ChatMessageDTO toDTO(ChatMessage message, String senderName, String senderAvatarUrl) {
        return new ChatMessageDTO(
                message.getId(),
                message.getGroup().getId(),
                message.getSender().getId(),
                senderName,
                message.getContent(),
                message.getCreatedAt(),
                senderAvatarUrl);
    }
}

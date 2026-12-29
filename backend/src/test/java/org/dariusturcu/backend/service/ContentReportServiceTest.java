package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.group.ChatMessage;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.moderation.AdminContentReportPageDTO;
import org.dariusturcu.backend.model.moderation.ContentReport;
import org.dariusturcu.backend.model.moderation.ContentReportStatus;
import org.dariusturcu.backend.model.moderation.ContentReportTargetType;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.ChatMessageRepository;
import org.dariusturcu.backend.repository.ContentReportRepository;
import org.dariusturcu.backend.repository.MemberRepository;
import org.dariusturcu.backend.repository.PlaylistMembershipRepository;
import org.dariusturcu.backend.repository.ReportedTarget;
import org.dariusturcu.backend.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ContentReportServiceTest {

    private static final long GROUP_ID = 7L;
    private static final long MESSAGE_ID = 11L;
    private static final long USER_ID = 42L;

    @Mock
    private ContentReportRepository contentReportRepository;
    @Mock
    private ChatMessageRepository chatMessageRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private MemberRepository memberRepository;
    @Mock
    private PlaylistMembershipRepository playlistMembershipRepository;
    @Mock
    private SimpMessagingTemplate messagingTemplate;
    @Spy
    private ObjectMapper objectMapper = new ObjectMapper();
    @InjectMocks
    private ContentReportService contentReportService;

    @Test
    void deletingAMessageTellsOpenChatsToDropIt() {
        Group group = new Group();
        group.setId(GROUP_ID);
        ChatMessage message = new ChatMessage();
        message.setId(MESSAGE_ID);
        message.setGroup(group);
        ContentReport report = new ContentReport();
        when(chatMessageRepository.findById(MESSAGE_ID)).thenReturn(Optional.of(message));
        when(contentReportRepository.findByTargetTypeAndTargetIdAndStatus(
                ContentReportTargetType.CHAT_MESSAGE, MESSAGE_ID, ContentReportStatus.OPEN))
                .thenReturn(List.of(report));

        contentReportService.deleteChatMessage(MESSAGE_ID);

        assertThat(report.getStatus()).isEqualTo(ContentReportStatus.UPHELD);
        verify(chatMessageRepository).delete(message);
        verify(messagingTemplate).convertAndSend("/topic/groups/" + GROUP_ID + "/chat",
                "{\"deletedMessageId\":" + MESSAGE_ID + "}");
    }

    @Test
    void expiredChatMessageReportStillIdentifiesSenderFromTargetUserId() {
        User sender = new User();
        sender.setId(USER_ID);
        sender.setUsername("sender-name");
        ContentReport report = new ContentReport();
        report.setTargetType(ContentReportTargetType.CHAT_MESSAGE);
        report.setTargetId(MESSAGE_ID);
        report.setTargetUserId(USER_ID);
        report.setTargetLabel("rude message");
        report.setMessage("abusive");
        report.setCreatedAt(Instant.now());
        ReportedTarget target = new ReportedTarget() {
            @Override
            public ContentReportTargetType getTargetType() {
                return ContentReportTargetType.CHAT_MESSAGE;
            }

            @Override
            public Long getTargetId() {
                return MESSAGE_ID;
            }
        };
        when(contentReportRepository.findReportedTargets(ContentReportStatus.OPEN, PageRequest.of(0, 20)))
                .thenReturn(new PageImpl<>(List.of(target), PageRequest.of(0, 20), 1));
        when(contentReportRepository.findByTargetTypeAndTargetIdAndStatusOrderByCreatedAtAscIdAsc(
                ContentReportTargetType.CHAT_MESSAGE, MESSAGE_ID, ContentReportStatus.OPEN))
                .thenReturn(List.of(report));
        when(chatMessageRepository.findById(MESSAGE_ID)).thenReturn(Optional.empty());
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(sender));

        AdminContentReportPageDTO queue = contentReportService.reviewQueue(0, 20);

        assertThat(queue.items()).hasSize(1);
        assertThat(queue.items().getFirst().accountId()).isEqualTo(USER_ID);
        assertThat(queue.items().getFirst().ownerUsername()).isEqualTo("sender-name");
        assertThat(queue.items().getFirst().targetExists()).isFalse();
    }

    @Test
    void userReportIncludesUploadedPicturePath() {
        User account = new User();
        account.setId(USER_ID);
        account.setUsername("local-user");
        account.setUploadedPictureVersion("picture-version");
        ContentReport report = new ContentReport();
        report.setTargetType(ContentReportTargetType.USER);
        report.setTargetId(USER_ID);
        report.setTargetUserId(USER_ID);
        report.setTargetLabel("local-user");
        report.setMessage("bad avatar");
        report.setCreatedAt(Instant.now());
        ReportedTarget target = new ReportedTarget() {
            @Override
            public ContentReportTargetType getTargetType() {
                return ContentReportTargetType.USER;
            }

            @Override
            public Long getTargetId() {
                return USER_ID;
            }
        };
        when(contentReportRepository.findReportedTargets(ContentReportStatus.OPEN, PageRequest.of(0, 20)))
                .thenReturn(new PageImpl<>(List.of(target), PageRequest.of(0, 20), 1));
        when(contentReportRepository.findByTargetTypeAndTargetIdAndStatusOrderByCreatedAtAscIdAsc(
                ContentReportTargetType.USER, USER_ID, ContentReportStatus.OPEN))
                .thenReturn(List.of(report));
        when(userRepository.findById(USER_ID)).thenReturn(Optional.of(account));
        when(memberRepository.findByUser(account)).thenReturn(Optional.empty());
        when(playlistMembershipRepository.findByUserId(USER_ID)).thenReturn(List.of());

        AdminContentReportPageDTO queue = contentReportService.reviewQueue(0, 20);

        assertThat(queue.items()).hasSize(1);
        assertThat(queue.items().getFirst().pictureUrls()).containsExactly("/api/users/" + USER_ID + "/avatar?version=picture-version");
    }
}

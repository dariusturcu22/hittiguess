package org.dariusturcu.backend.service;

import org.dariusturcu.backend.model.group.ChatMessage;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.moderation.ContentReport;
import org.dariusturcu.backend.model.moderation.ContentReportStatus;
import org.dariusturcu.backend.model.moderation.ContentReportTargetType;
import org.dariusturcu.backend.repository.ChatMessageRepository;
import org.dariusturcu.backend.repository.ContentReportRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import tools.jackson.databind.ObjectMapper;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ContentReportServiceTest {

    private static final long GROUP_ID = 7L;
    private static final long MESSAGE_ID = 11L;

    @Mock
    private ContentReportRepository contentReportRepository;
    @Mock
    private ChatMessageRepository chatMessageRepository;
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
}

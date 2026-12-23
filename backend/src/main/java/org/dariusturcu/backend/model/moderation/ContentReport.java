package org.dariusturcu.backend.model.moderation;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;
import org.dariusturcu.backend.model.user.User;

import java.time.Instant;

/**
 * A report that a playlist, an account, or a chat message is abusive. The label and detail copy
 * the reported text at report time, so a later rename or deletion does not hide what was reported.
 * A reporter holds at most one open report per target. A report stays after the reported account is
 * deleted, until the retention limit for closed reports removes it.
 */
@Entity
@Getter
@Setter
@Table(name = "content_reports")
public class ContentReport {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    // Null once the reporting account is deleted.
    @ManyToOne
    @JoinColumn(name = "reporter_id")
    private User reporter;

    @Enumerated(EnumType.STRING)
    @Column(name = "target_type", nullable = false, length = 32)
    private ContentReportTargetType targetType;

    @Column(name = "target_id", nullable = false)
    private Long targetId;

    // The account the content belongs to; null for a playlist, whose ownership can move, and once
    // that account is deleted.
    @Column(name = "target_user_id")
    private Long targetUserId;

    @Column(name = "target_label", nullable = false, columnDefinition = "TEXT")
    private String targetLabel;

    @Column(name = "target_detail", columnDefinition = "TEXT")
    private String targetDetail;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String message;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private ContentReportStatus status = ContentReportStatus.OPEN;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    // Null while the report is open.
    @Column(name = "resolved_at")
    private Instant resolvedAt;

    public void close(ContentReportStatus outcome, Instant closedAt) {
        status = outcome;
        resolvedAt = closedAt;
    }
}

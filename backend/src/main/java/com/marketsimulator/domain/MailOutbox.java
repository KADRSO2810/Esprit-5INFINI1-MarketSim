package com.marketsimulator.domain;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDateTime;

@Entity
@Table(name = "mail_outbox")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MailOutbox {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "recipient_email", nullable = false, length = 255)
    private String recipientEmail;

    @Column(name = "recipient_user_id")
    private Long recipientUserId;

    @Column(name = "mail_type", nullable = false, length = 48)
    private String mailType; // REGISTER_CONFIRMATION, CERTIFICATION_EARNED, CERTIFICATION_REWARD, PASSWORD_RESET, PASSWORD_CHANGED

    @Column(nullable = false, length = 240)
    private String subject;

    @Column(name = "html_body", nullable = false, columnDefinition = "LONGTEXT")
    private String htmlBody;

    @Column(name = "plain_preview", columnDefinition = "TEXT")
    private String plainPreview;

    @Column(name = "delivery_status", nullable = false, length = 24)
    @Builder.Default
    private String deliveryStatus = "LOCAL_INBOX"; // SENT, LOCAL_INBOX, FAILED

    @Column(name = "error_message", columnDefinition = "TEXT")
    private String errorMessage;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;
}

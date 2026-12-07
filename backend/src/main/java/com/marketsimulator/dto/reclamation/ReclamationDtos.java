package com.marketsimulator.dto.reclamation;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.List;

public final class ReclamationDtos {

    private ReclamationDtos() {}

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ReclamationMessageDto {
        private Long id;
        private Long reclamationId;
        private Long senderId;
        private String senderPseudo;
        private String senderRole; // USER or ADMIN
        private String content;
        private LocalDateTime createdAt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ReclamationDto {
        private Long id;
        private Long userId;
        private String userPseudo;
        private String userEmail;
        private String category;
        private String subject;
        private String description;
        private String priority;
        private String status;
        private String adminResponse;
        private String handledByEmail;
        private boolean adminUnread;
        private boolean traderUnreadReply;
        private LocalDateTime lastMessageAt;
        private LocalDateTime createdAt;
        private LocalDateTime updatedAt;
        private LocalDateTime resolvedAt;
        private List<ReclamationMessageDto> messages;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CreateReclamationRequest {
        private String category;
        private String subject;
        private String description;
        private String priority;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ReplyReclamationRequest {
        private String content;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RespondReclamationRequest {
        private String status; // IN_PROGRESS, RESOLVED, REJECTED
        private String adminResponse;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class AdminReclamationsDashboardDto {
        private int totalCount;
        private int openCount;
        private int inProgressCount;
        private int resolvedCount;
        private int rejectedCount;
        private int unreadCount;
        private List<ReclamationDto> reclamations;
    }
}

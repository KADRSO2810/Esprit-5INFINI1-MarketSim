package com.marketsimulator.dto.admin;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PlatformOverviewDto {
    private long totalUsers;
    private long bannedUsers;
    private long totalPortfolios;
    private long totalTrades;
    private long totalStressRuns;
    private long totalQuizAttempts;
    private long totalAiModels;
    private Map<String, Boolean> serviceHealth;
    private List<UserSummaryDto> recentUsers;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class UserSummaryDto {
        private Long id;
        private String email;
        private String pseudo;
        private String role;
        private String authProvider;
        private boolean banned;
        private LocalDateTime bannedAt;
        private LocalDateTime bannedUntil;
        private String banReason;
        private LocalDateTime lastKickedAt;
        private String lastKickReason;
        private int tokenVersion;
        private LocalDateTime createdAt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class UserKickRequest {
        private String reason;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class UserBanRequest {
        private String reason;
        /** Durée en heures (null ou <= 0 = bannissement permanent). */
        private Integer durationHours;
    }
}

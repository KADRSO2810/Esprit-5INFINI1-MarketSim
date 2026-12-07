package com.marketsimulator.dto.learning;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/**
 * DTOs for Admin certification supervision and real-effect certification rewards.
 */
public final class CertificationRewardDtos {

    private CertificationRewardDtos() {}

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CertificationRewardDto {
        private Long id;
        private Long userId;
        private String userEmail;
        private String badgeCode;
        private String certificateTitle;
        private String rewardType;
        private String rewardTitle;
        private BigDecimal cashBonusAmount;
        private Integer xpBonusPoints;
        private String honorsTitle;
        private String vipPrivilegeLabel;
        private String adminNote;
        private String grantedByEmail;
        private LocalDateTime grantedAt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RewardPresetDto {
        private String badgeCode;
        private String certificateTitle;
        private String rewardType;
        private String rewardTitle;
        private BigDecimal cashBonusAmount;
        private Integer xpBonusPoints;
        private String honorsTitle;
        private String vipPrivilegeLabel;
        private String description;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class AdminUserCertificationDto {
        private Long badgeId;
        private Long userId;
        private String userEmail;
        private String userName;
        private String badgeCode;
        private String certificateTitle;
        private String category;
        private String certificateId;
        private BigDecimal quizScorePct;
        private LocalDateTime unlockedAt;
        private BigDecimal currentPortfolioCash;
        private BigDecimal currentPortfolioEquity;
        private boolean rewarded;
        private CertificationRewardDto reward;
        private RewardPresetDto recommendedPreset;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class AdminCertificationsDashboardDto {
        private int totalCertifications;
        private int pendingRewardsCount;
        private int rewardedCount;
        private BigDecimal totalCashBonusDistributed;
        private int totalXpBonusDistributed;
        private List<AdminUserCertificationDto> certifications;
        private List<RewardPresetDto> rewardPresets;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class GrantCertificationRewardRequest {
        private Long userId;
        private String badgeCode;
        private String rewardType; // PACK_COMPLET, CAPITAL_BONUS, LEADERBOARD_XP_BOOST, DISTINCTION_TITLE, VIP_DESK_PRIVILEGE
        private String rewardTitle;
        private BigDecimal cashBonusAmount;
        private Integer xpBonusPoints;
        private String honorsTitle;
        private String vipPrivilegeLabel;
        private String adminNote;
    }
}

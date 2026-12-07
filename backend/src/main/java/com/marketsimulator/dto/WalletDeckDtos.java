package com.marketsimulator.dto;

import com.marketsimulator.domain.AssetClass;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public class WalletDeckDtos {

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class WalletAssetCardDto {
        private Long id;
        private AssetClass assetClass;
        private String assetClassLabel;
        private String cardLabel;
        private String cardTheme;
        private String last4;
        private BigDecimal allocatedCash;
        private BigDecimal investedValue;
        private BigDecimal totalClassExposure;
        private BigDecimal exposurePct;
        private BigDecimal riskMaxPct;
        private BigDecimal riskMaxAmount;
        private BigDecimal structurerTargetPct;
        private BigDecimal structurerTargetAmount;
        private BigDecimal maxFundableNow;
        private int positionsCount;
        private List<String> symbolsPreview;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class WalletDeckResponse {
        private BigDecimal totalCash;
        private BigDecimal freeLiquidityCash;
        private BigDecimal allocatedCardsTotal;
        private BigDecimal portfolioEquity;
        private BigDecimal cashShieldPct;
        private BigDecimal cashShieldAmount;
        private BigDecimal maxPortfolioExposurePct;
        private BigDecimal remainingPortfolioExposureAmount;
        private Instant lastStructurerSyncAt;
        private RiskLimitsDto riskLimits;
        private List<WalletAssetCardDto> cards;
        private List<String> availableAssetClasses;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class CreateWalletCardRequest {
        @NotNull(message = "Le type d'actif est requis")
        private AssetClass assetClass;
        private String cardLabel;
        private String cardTheme;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class FundWalletCardRequest {
        @NotNull(message = "Le montant du transfert est requis")
        @DecimalMin(value = "0.01", message = "Le montant minimum de transfert est de $0.01")
        @DecimalMax(value = "10000000.00", message = "Montant trop élevé")
        private BigDecimal amount;

        @Builder.Default
        private String direction = "FROM_LIQUIDITY"; // FROM_LIQUIDITY or TO_LIQUIDITY
    }
}

package com.marketsimulator.dto.arena;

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
public class ArenaRoomStateDto {
    private Long id;
    private String roomCode;
    private String title;
    private String presetId;
    private String nextPresetId;
    private Integer sessionIndex;
    private Long hostUserId;
    private String hostName;
    private String status;
    private String startDate;
    private String endDate;
    private String activeTimeframe;
    private Integer currentStep;
    private Integer totalSteps;
    private Long currentEpochSec;
    private String currentDateLabel;
    private Double initialCapital;
    private Integer maxLeverage;
    private Integer playbackSpeed;
    private Boolean autoPlay;
    private Boolean futuresEnabled;
    private Boolean ordersFrozen;
    private Boolean includeAiBots;
    private String dataSourceSummary;
    private List<ArenaAssetMetaDto> assets;
    private Map<String, ArenaAssetQuoteDto> assetQuotes;
    private List<ParticipantDto> participants;
    private List<FutureCallDto> futuresCalls;
    private List<RoomEventDto> eventsLog;
    private LocalDateTime createdAt;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SpotPositionDto {
        private String symbol;
        private Double quantity;
        private Double avgEntryPrice;
        private Double marketPrice;
        private Double marketValue;
        private Double unrealizedPnl;
        private Double returnPct;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class FutureContractDto {
        private String id;
        private String symbol;
        private String contractType; // LONG_FUTURE, SHORT_FUTURE, SCHEDULED_BUY, SCHEDULED_SELL
        private String status; // SCHEDULED, OPEN, SETTLED, LIQUIDATED, CANCELLED
        private Double margin;
        private Integer leverage;
        private Double notional;
        private Double entryPrice;
        private Double markPrice;
        private Double exitPrice;
        private Double unrealizedPnl;
        private Double realizedPnl;
        private Integer createdStep;
        private Integer executeAtStep;
        private Integer expiryStep;
        private Long createdEpochSec;
        private String note;
        private Boolean launchedByGm;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class TradeRecordDto {
        private String id;
        private String symbol;
        private String side;
        private Double quantity;
        private Double price;
        private Double notional;
        private Double realizedPnl;
        private Integer step;
        private String historicalDate;
        private String note;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class EquityPointDto {
        private Integer step;
        private Long epochSec;
        private String dateLabel;
        private Double equity;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ParticipantDto {
        private String participantKey;
        private Long userId;
        private String displayName;
        private Boolean isAiBot;
        private String botStyle;
        private Boolean isGameMaster;
        private Double cashBalance;
        private Double equity;
        private Double returnPct;
        private Double realizedPnl;
        private Double unrealizedPnl;
        private Double maxDrawdownPct;
        private Integer actionsCount;
        private Integer futuresCount;
        private Integer score;
        private String rankGrade;
        private List<SpotPositionDto> positions;
        private List<FutureContractDto> futures;
        private List<TradeRecordDto> trades;
        private List<EquityPointDto> equityCurve;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class FutureCallDto {
        private String id;
        private String symbol;
        private String direction; // LONG, SHORT
        private String executionMode; // OPEN_CALL, COLLECTIVE_EXECUTE
        private Integer leverage;
        private Integer createdStep;
        private Integer executeAtStep;
        private Integer expiryStep;
        private Double suggestedAllocationPct;
        private Double referencePrice;
        private String launchedBy;
        private String note;
        private String status; // ACTIVE, EXECUTED, EXPIRED
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RoomEventDto {
        private String id;
        private Integer step;
        private String historicalDate;
        private String type; // GM_MOMENT, GM_FUTURE, GM_SESSION, GM_NEWS, LIQUIDATION, SETTLEMENT
        private String severity; // INFO, WARNING, CRITICAL, FUTURES
        private String title;
        private String detail;
        private String actor;
    }
}

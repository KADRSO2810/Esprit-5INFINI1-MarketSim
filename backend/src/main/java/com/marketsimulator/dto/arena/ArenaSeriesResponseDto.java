package com.marketsimulator.dto.arena;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ArenaSeriesResponseDto {
    private String symbol;
    private String assetName;
    private String category;
    private String timeframe;
    private String sourceType; // YAHOO_REAL | BINANCE_REAL | DAILY_UNPACKED_INTRADAY | HISTORICAL_ANCHOR
    private String sourceLabel;
    private Double currentPrice;
    private Double changePct;
    private Double periodHigh;
    private Double periodLow;
    private Long currentEpochSec;
    private String currentDateLabel;
    private List<ArenaCandleDto> candles;
}

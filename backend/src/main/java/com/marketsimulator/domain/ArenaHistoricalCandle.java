package com.marketsimulator.domain;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;

@Entity
@Table(name = "arena_historical_candles",
        uniqueConstraints = @UniqueConstraint(name = "uq_arena_hist_candle", columnNames = {"symbol", "resolution", "epoch_sec"}),
        indexes = @Index(name = "idx_arena_hist_lookup", columnList = "symbol, resolution, epoch_sec"))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ArenaHistoricalCandle {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 32)
    private String symbol;

    @Column(nullable = false, length = 8)
    private String resolution;

    @Column(name = "epoch_sec", nullable = false)
    private Long epochSec;

    @Column(name = "open_price", nullable = false, precision = 18, scale = 6)
    private BigDecimal openPrice;

    @Column(name = "high_price", nullable = false, precision = 18, scale = 6)
    private BigDecimal highPrice;

    @Column(name = "low_price", nullable = false, precision = 18, scale = 6)
    private BigDecimal lowPrice;

    @Column(name = "close_price", nullable = false, precision = 18, scale = 6)
    private BigDecimal closePrice;

    @Column(name = "volume", nullable = false, precision = 22, scale = 4)
    private BigDecimal volume;

    @Column(nullable = false, length = 32)
    @Builder.Default
    private String source = "YAHOO_REAL";
}

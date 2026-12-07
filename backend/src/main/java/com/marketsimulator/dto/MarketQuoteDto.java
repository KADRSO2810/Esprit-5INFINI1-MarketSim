package com.marketsimulator.dto;

import com.fasterxml.jackson.annotation.JsonFormat;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.Instant;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class MarketQuoteDto {

    private String symbol;

    private BigDecimal price;

    private BigDecimal change24hPct;

    private BigDecimal previousClose;

    @JsonFormat(shape = JsonFormat.Shape.STRING)
    private Instant ts;

    @Builder.Default
    private String source = "FINNHUB";
}

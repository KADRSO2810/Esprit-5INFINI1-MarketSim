package com.marketsimulator.dto.arena;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ArenaAssetQuoteDto {
    private String symbol;
    private String name;
    private String category;
    private String color;
    private Double price;
    private Double prevPrice;
    private Double changePct;
    private Double dayHigh;
    private Double dayLow;
    private String sourceType;
}

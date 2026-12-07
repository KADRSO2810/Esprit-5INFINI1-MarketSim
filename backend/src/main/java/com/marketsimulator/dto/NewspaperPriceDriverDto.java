package com.marketsimulator.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class NewspaperPriceDriverDto {
    private String symbol;
    private String assetClass;
    private BigDecimal price;
    private BigDecimal changePct;
    private String direction; // UP, DOWN, FLAT
    private String causalExplanation;
    private String catalystCategory; // STOCKS, CRYPTO, FOREX, BONDS, COMMODITIES, POLITICS
}

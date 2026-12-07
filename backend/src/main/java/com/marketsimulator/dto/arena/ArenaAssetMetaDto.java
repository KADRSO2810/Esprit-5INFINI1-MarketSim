package com.marketsimulator.dto.arena;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ArenaAssetMetaDto {
    private String symbol;
    private String name;
    private String category; // INDICE, ACTION, MATIERE_PREMIERE, FOREX, CRYPTO
    private String sector;
    private Integer firstYear;
    private Integer lastYear;
    private String color;
    private String binanceSymbol; // nullable, only for crypto intraday real klines
    private Double fallbackStartPrice;
    private String description;
}

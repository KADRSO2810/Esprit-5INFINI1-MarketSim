package com.marketsimulator.dto.arena;

import jakarta.validation.constraints.NotBlank;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ArenaSpotOrderRequest {
    @NotBlank(message = "Le symbole de l'actif est requis")
    private String symbol;

    @NotBlank(message = "Le sens (BUY, SELL, CLOSE) est requis")
    private String side; // BUY, SELL, CLOSE

    private Double quantity;
    private Double notionalUsd;
}

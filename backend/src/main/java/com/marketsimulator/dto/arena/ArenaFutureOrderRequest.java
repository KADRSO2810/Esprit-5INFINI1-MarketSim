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
public class ArenaFutureOrderRequest {
    private String symbol;

    @NotBlank(message = "Le type d'ordre futur est requis")
    private String side; // LONG_FUTURE, SHORT_FUTURE, SCHEDULED_BUY, SCHEDULED_SELL, CLOSE

    private Integer leverage;
    private Double marginAmount;
    private Integer expirySteps; // e.g. 5, 10, 20 steps after execution
    private Integer scheduledDelaySteps; // > 0 triggers future buy/sell at currentStep + delay
    private String closeContractId;
    private String directiveId;
}

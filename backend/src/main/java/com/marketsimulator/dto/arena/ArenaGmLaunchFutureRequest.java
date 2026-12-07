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
public class ArenaGmLaunchFutureRequest {
    @NotBlank(message = "Le mode d'opération Futures est requis")
    private String mode; // TOGGLE_FUTURES, OPEN_CALL, COLLECTIVE_EXECUTE, SETTLE_MATURED

    private Boolean enabled;
    private String symbol;
    private String direction; // LONG, SHORT
    private Integer leverage;
    private Integer maturitySteps; // e.g. 5, 10, 20 steps ahead
    private Integer executeDelaySteps; // 0 = immediate future contract, >0 = scheduled future buy at T + delay
    private Double allocationPct; // % of trader's cash for collective execution or suggested call
    private Double marginAmount;
    private String note;
}

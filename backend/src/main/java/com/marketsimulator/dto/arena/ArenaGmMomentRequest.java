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
public class ArenaGmMomentRequest {
    @NotBlank(message = "L'action du Meneur de Jeu est requise")
    private String action; // START, PAUSE, RESUME, FREEZE_ORDERS, UNFREEZE_ORDERS, STEP, TOGGLE_AUTO_PLAY, SET_SPEED, SET_TIMEFRAME, INJECT_EVENT, SETTLE, TRANSFER_GM

    private Integer steps;
    private Integer playbackSpeed;
    private Boolean autoPlay;
    private String timeframe;
    private String headline;
    private String severity; // INFO, WARNING, CRITICAL, FUTURES
    private String assetSymbol;
    private Double shockPct;
    private Long transferToUserId;
}

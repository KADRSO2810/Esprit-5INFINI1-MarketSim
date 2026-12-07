package com.marketsimulator.dto.arena;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ArenaRoomSummaryDto {
    private Long id;
    private String roomCode;
    private String title;
    private String presetId;
    private Integer sessionIndex;
    private String status;
    private String startDate;
    private String endDate;
    private String activeTimeframe;
    private Integer currentStep;
    private Integer totalSteps;
    private Double initialCapital;
    private Integer participantCount;
    private Boolean futuresEnabled;
    private Boolean ordersFrozen;
    private Long hostUserId;
    private String gameMasterName;
    private List<String> assets;
    private LocalDateTime createdAt;
}

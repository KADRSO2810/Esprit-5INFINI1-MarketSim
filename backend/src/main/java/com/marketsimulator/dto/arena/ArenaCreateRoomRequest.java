package com.marketsimulator.dto.arena;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ArenaCreateRoomRequest {
    private String title;
    private String presetId;
    private List<String> assets;
    private String startDate;
    private String endDate;
    private String activeTimeframe;

    @Min(1000)
    @Max(10000000)
    private Double initialCapital;

    @Min(1)
    @Max(20)
    private Integer maxLeverage;

    private Boolean includeAiBots;
    private Boolean futuresEnabled;
}

package com.marketsimulator.dto.arena;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ArenaPresetSessionDto {
    private String id;
    private String name;
    private String subtitle;
    private String eraLabel;
    private String difficulty;
    private String themeColor;
    private String startDate;
    private String endDate;
    private String recommendedTimeframe;
    private String nextPresetId;
    private Double historicalMaxDrawdown;
    private Double vixPeak;
    private List<String> assets;
    private String lore;
    private String gmBriefing;
    private List<ArenaCrisisEventDto> historicalEvents;
}

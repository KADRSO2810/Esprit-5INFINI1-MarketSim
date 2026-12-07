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
public class ArenaGmPassSessionRequest {
    private String nextPresetId;
    private String customTitle;
    private String customStartDate;
    private String customEndDate;
    private List<String> customAssets;
    private String customTimeframe;
    private Boolean carryOverCapital;
}

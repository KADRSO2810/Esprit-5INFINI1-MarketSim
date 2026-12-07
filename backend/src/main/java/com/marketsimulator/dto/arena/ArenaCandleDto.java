package com.marketsimulator.dto.arena;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ArenaCandleDto {
    private Long epochSec;
    private String dateLabel;
    private Double open;
    private Double high;
    private Double low;
    private Double close;
    private Double volume;
}

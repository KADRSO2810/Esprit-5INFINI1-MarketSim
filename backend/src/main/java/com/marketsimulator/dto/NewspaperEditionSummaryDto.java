package com.marketsimulator.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class NewspaperEditionSummaryDto {
    private LocalDate editionDate;
    private LocalDate coverageDate;
    private Integer editionNumber;
    private String frontHeadline;
    private String marketClimate;
    private LocalDateTime generatedAt;
}

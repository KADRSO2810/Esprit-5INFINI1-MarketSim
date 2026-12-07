package com.marketsimulator.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class NewspaperEditionDto {
    private Long id;
    private LocalDate editionDate;
    private LocalDate coverageDate;
    private Integer editionNumber;
    private String mastheadTitle;
    private String bannerKicker;
    private String frontHeadline;
    private String frontSubheadline;
    private String frontLeadStory;
    private String marketClimate;
    private String language;
    private Integer totalPages;
    private LocalDateTime generatedAt;
    private List<NewspaperPriceDriverDto> priceDrivers;
    private List<NewspaperArticleDto> articles;
}

package com.marketsimulator.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class NewspaperArticleDto {
    private Long id;
    private Integer pageNumber;
    private String columnSlot;
    private String category;
    private String headline;
    private String kicker;
    private String summary;
    private String body;
    private String whyPriceMoved;
    private String politicalImpact;
    private String politicalActor;
    private String sentimentLabel;
    private BigDecimal sentimentScore;
    private String sourceName;
    private String sourceType;
    private String twitterHandle;
    private String originalTweetExcerpt;
    private List<String> relatedSymbols;
    private List<String> affectedAssetClasses;
    private BigDecimal priceMovePct;
    private String imageUrl;
    private String externalUrl;
    private LocalDateTime publishedAt;
}

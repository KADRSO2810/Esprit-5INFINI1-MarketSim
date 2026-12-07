package com.marketsimulator.domain;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "newspaper_articles")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class NewspaperArticle {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "edition_id", nullable = false)
    private DailyNewspaperEdition edition;

    @Column(name = "page_number", nullable = false)
    private Integer pageNumber;

    @Column(name = "column_slot", nullable = false, length = 32)
    private String columnSlot;

    @Column(name = "category", nullable = false, length = 32)
    private String category;

    @Column(name = "headline", nullable = false, length = 255)
    private String headline;

    @Column(name = "kicker", length = 160)
    private String kicker;

    @Column(name = "summary", nullable = false, columnDefinition = "TEXT")
    private String summary;

    @Column(name = "body", nullable = false, columnDefinition = "MEDIUMTEXT")
    private String body;

    @Column(name = "why_price_moved", columnDefinition = "TEXT")
    private String whyPriceMoved;

    @Column(name = "political_impact", nullable = false, length = 24)
    @Builder.Default
    private String politicalImpact = "NEUTRAL";

    @Column(name = "political_actor", length = 128)
    private String politicalActor;

    @Column(name = "sentiment_label", nullable = false, length = 16)
    @Builder.Default
    private String sentimentLabel = "NEUTRAL";

    @Column(name = "sentiment_score", nullable = false, precision = 8, scale = 4)
    @Builder.Default
    private BigDecimal sentimentScore = new BigDecimal("0.5000");

    @Column(name = "source_name", nullable = false, length = 128)
    private String sourceName;

    @Column(name = "source_type", nullable = false, length = 32)
    @Builder.Default
    private String sourceType = "NEWS";

    @Column(name = "twitter_handle", length = 64)
    private String twitterHandle;

    @Column(name = "original_tweet_excerpt", length = 512)
    private String originalTweetExcerpt;

    @Column(name = "related_symbols", length = 255)
    private String relatedSymbols;

    @Column(name = "affected_asset_classes", length = 255)
    private String affectedAssetClasses;

    @Column(name = "price_move_pct", precision = 8, scale = 2)
    private BigDecimal priceMovePct;

    @Column(name = "image_url", length = 512)
    private String imageUrl;

    @Column(name = "external_url", length = 1024)
    private String externalUrl;

    @Column(name = "published_at", nullable = false)
    private LocalDateTime publishedAt;

    @Column(name = "sort_order", nullable = false)
    @Builder.Default
    private Integer sortOrder = 0;
}

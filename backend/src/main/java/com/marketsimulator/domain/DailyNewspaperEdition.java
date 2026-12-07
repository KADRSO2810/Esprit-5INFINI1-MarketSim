package com.marketsimulator.domain;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "daily_newspaper_editions")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class DailyNewspaperEdition {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "edition_date", nullable = false, unique = true)
    private LocalDate editionDate;

    @Column(name = "coverage_date")
    private LocalDate coverageDate;

    @Column(name = "edition_number", nullable = false)
    private Integer editionNumber;

    @Column(name = "masthead_title", nullable = false, length = 120)
    @Builder.Default
    private String mastheadTitle = "LA GAZETTE DES MARCHÉS";

    @Column(name = "banner_kicker", nullable = false, length = 255)
    private String bannerKicker;

    @Column(name = "front_headline", nullable = false, length = 255)
    private String frontHeadline;

    @Column(name = "front_subheadline", nullable = false, length = 512)
    private String frontSubheadline;

    @Column(name = "front_lead_story", nullable = false, columnDefinition = "TEXT")
    private String frontLeadStory;

    @Column(name = "market_climate", nullable = false, length = 32)
    @Builder.Default
    private String marketClimate = "MIXED";

    @Column(name = "price_drivers_json", columnDefinition = "MEDIUMTEXT")
    private String priceDriversJson;

    @Column(name = "translations_json", columnDefinition = "MEDIUMTEXT")
    private String translationsJson;

    @Column(name = "generated_at", nullable = false)
    private LocalDateTime generatedAt;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @OneToMany(mappedBy = "edition", cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.LAZY)
    @OrderBy("pageNumber ASC, sortOrder ASC, id ASC")
    @Builder.Default
    private List<NewspaperArticle> articles = new ArrayList<>();
}

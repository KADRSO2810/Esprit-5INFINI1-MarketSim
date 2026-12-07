package com.marketsimulator.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.domain.DailyNewspaperEdition;
import com.marketsimulator.domain.MarketQuote;
import com.marketsimulator.domain.NewspaperArticle;
import com.marketsimulator.dto.FinnhubNewsItemDto;
import com.marketsimulator.dto.MarketQuoteDto;
import com.marketsimulator.dto.NewspaperArticleDto;
import com.marketsimulator.dto.NewspaperEditionDto;
import com.marketsimulator.repository.DailyNewspaperEditionRepository;
import com.marketsimulator.repository.MarketQuoteRepository;
import com.marketsimulator.repository.NewsArticleRepository;
import com.marketsimulator.service.market.MarketDataIngestionService;
import com.marketsimulator.service.multiasset.MultiAssetMarketService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class DailyNewspaperServiceTest {

    @Mock private DailyNewspaperEditionRepository editionRepository;
    @Mock private MarketQuoteRepository marketQuoteRepository;
    @Mock private NewsArticleRepository newsArticleRepository;
    @Mock private FinnhubNewsClient finnhubNewsClient;
    @Mock private MarketDataIngestionService ingestionService;
    @Mock private MultiAssetMarketService multiAssetMarketService;
    @Mock private AiServiceClient aiServiceClient;
    @Mock private ArticlePhotoExtractorService photoExtractorService;
    @Mock private NewspaperTranslationService translationService;

    private DailyNewspaperService dailyNewspaperService;

    @BeforeEach
    void setUp() {
        lenient().when(translationService.translateAll(any(), anyString())).thenAnswer(inv -> {
            Collection<String> inputs = inv.getArgument(0);
            String lang = inv.getArgument(1);
            Map<String, String> map = new LinkedHashMap<>();
            if (inputs != null) {
                for (String s : inputs) {
                    if (s == null) continue;
                    if ("ar".equals(lang) && s.startsWith("FED SIGNALS")) {
                        map.put(s, "الاحتياطي الفيدرالي يحذر من التضخم مع ارتفاع عوائد السندات");
                    } else if ("en".equals(lang) && s.startsWith("FED SIGNALS")) {
                        map.put(s, "FED SIGNALS RATE PATH AS 10-YEAR TREASURY YIELD SURGES");
                    } else {
                        map.put(s, s);
                    }
                }
            }
            return map;
        });

        dailyNewspaperService = new DailyNewspaperService(
                editionRepository,
                marketQuoteRepository,
                newsArticleRepository,
                finnhubNewsClient,
                ingestionService,
                multiAssetMarketService,
                aiServiceClient,
                photoExtractorService,
                translationService,
                new ObjectMapper()
        );
    }

    @Test
    @DisplayName("Nettoie le HTML, lie le titre du jour au catalyseur N°1, garde les vraies photos d'articles sans images générées et supporte FR/EN/AR")
    void getEdition_sanitizesHtml_selectsMarketMovingHeadline_preservesRealPhotosOnly_andSupportsLanguages() {
        LocalDate editionDateDay1 = LocalDate.of(2026, 12, 3);
        LocalDate expectedYesterday = LocalDate.of(2026, 12, 2);
        long yestNoonEpoch = expectedYesterday.atTime(14, 0).toEpochSecond(ZoneOffset.UTC);

        when(editionRepository.findWithArticlesByEditionDate(any())).thenReturn(Optional.empty());
        when(aiServiceClient.isAvailable()).thenReturn(false);
        when(newsArticleRepository.findByPublishedAtBetweenOrderByPublishedAtDesc(any(), any()))
                .thenReturn(Collections.emptyList());
        when(marketQuoteRepository.findBySymbolAndTsBetweenOrderByTsAsc(anyString(), any(), any()))
                .thenReturn(Collections.emptyList());

        when(marketQuoteRepository.findBySymbolAndTsBetweenOrderByTsAsc(
                eq("NVDA"), any(Instant.class), any(Instant.class)))
                .thenReturn(List.of(
                        MarketQuote.builder().symbol("NVDA").price(new BigDecimal("100.00")).ts(expectedYesterday.atTime(9, 30).toInstant(ZoneOffset.UTC)).build(),
                        MarketQuote.builder().symbol("NVDA").price(new BigDecimal("110.00")).ts(expectedYesterday.atTime(20, 0).toInstant(ZoneOffset.UTC)).build()
                ));

        when(ingestionService.getLastQuotes()).thenReturn(List.of(
                MarketQuoteDto.builder().symbol("BINANCE:BTCUSDT").price(new BigDecimal("96420.00")).change24hPct(new BigDecimal("1.90")).ts(Instant.now()).build(),
                MarketQuoteDto.builder().symbol("EUR/USD").price(new BigDecimal("1.0520")).change24hPct(new BigDecimal("-0.35")).ts(Instant.now()).build()
        ));
        when(multiAssetMarketService.resolveExecutionPrice(anyString(), anyString())).thenReturn(new BigDecimal("100.00"));

        when(finnhubNewsClient.fetchMarketNews("general")).thenReturn(List.of(
                FinnhubNewsItemDto.builder()
                        .headline("4 Dividend Stocks to Buy Before December")
                        .summary("Long list of dividend picks.")
                        .source("Fool")
                        .datetime(yestNoonEpoch)
                        .image("https://s.yimg.com/rz/stage/p/yahoo_finance_en-US_h_p_financev2.png")
                        .url("https://example.com/spam")
                        .build(),
                FinnhubNewsItemDto.builder()
                        .headline("Fed signals rate path as 10-year Treasury yield surges above 5%")
                        .summary("<p dir=\"ltr\">Treasury yields pushed Wall Street &amp; tech multiples lower&nbsp;yesterday.</p>")
                        .source("CNBC")
                        .datetime(yestNoonEpoch)
                        .image("https://image.cnbcfm.com/api/v1/image/108562529-market-photo.jpeg?w=1920&h=1080")
                        .url("https://www.cnbc.com/2026/12/02/fed-treasury-yields.html")
                        .build()
        ));
        when(finnhubNewsClient.fetchMarketNews("forex")).thenReturn(List.of(
                FinnhubNewsItemDto.builder()
                        .headline("US weekly initial jobless claims 181K vs 195K expected")
                        .summary("<ul><li>Prior was 189K</li><li>Four-week moving average vs 196K prior</li></ul><p>For background, jobs beat consensus.</p>")
                        .source("Forexlive")
                        .datetime(yestNoonEpoch)
                        .image("https://investinglive.com/cms/media/jobless-claims-photo.jpg")
                        .url("https://investinglive.com/news/jobless-claims")
                        .build()
        ));
        when(finnhubNewsClient.fetchMarketNews("crypto")).thenReturn(List.of(
                FinnhubNewsItemDto.builder()
                        .headline("Bitcoin dips as US 10-year yield climbs across exchanges")
                        .summary("Institutional BTC and ETH wallet liquidity thinned.")
                        .source("Cointelegraph")
                        .datetime(yestNoonEpoch)
                        .image("https://static2.finnhub.io/file/publicdatany/hmpimage/cointelegraph.webp")
                        .url("https://example.com/crypto/1")
                        .build()
        ));
        when(finnhubNewsClient.fetchMarketNews("merger")).thenReturn(Collections.emptyList());
        when(finnhubNewsClient.fetchCompanyNews(anyString(), any(), any())).thenReturn(Collections.emptyList());
        doNothing().when(photoExtractorService).resolvePhotosInParallel(any(), anyInt());
        when(editionRepository.save(any(DailyNewspaperEdition.class))).thenAnswer(inv -> inv.getArgument(0));

        NewspaperEditionDto arEdition = dailyNewspaperService.getEdition(editionDateDay1, false, "ar");

        assertThat(arEdition.getLanguage()).isEqualTo("ar");
        assertThat(arEdition.getMastheadTitle()).isEqualTo("صحيفة الأسواق المالية");
        assertThat(arEdition.getEditionDate()).isEqualTo(editionDateDay1);
        assertThat(arEdition.getCoverageDate()).isEqualTo(expectedYesterday);

        // Front headline must be tied to the real macro catalyst (NOT clickbait "4 Dividend Stocks")
        assertThat(arEdition.getFrontHeadline()).contains("الاحتياطي الفيدرالي");
        assertThat(arEdition.getFrontHeadline().toUpperCase()).doesNotContain("DIVIDEND STOCKS");

        // HTML tags & entities must never survive, and AI-generated /newspaper/ URLs must NEVER be used
        List<NewspaperArticleDto> articles = arEdition.getArticles();
        assertThat(articles).isNotEmpty();
        assertThat(articles).allSatisfy(a -> {
            assertThat(a.getHeadline()).doesNotContain("<ul", "<li", "<p", "&nbsp;", "&amp;");
            assertThat(a.getSummary()).doesNotContain("<ul", "<li", "<p", "&nbsp;", "&amp;");
            assertThat(a.getBody()).doesNotContain("<ul", "<li", "<p", "&nbsp;", "&amp;");
            if (a.getImageUrl() != null) {
                assertThat(a.getImageUrl()).doesNotContain("/newspaper/", "yimg.com", "cointelegraph.webp", "logo");
            }
        });

        // Authentic CNBC & InvestingLive photos are preserved verbatim
        assertThat(articles)
                .extracting(NewspaperArticleDto::getImageUrl)
                .contains(
                        "https://image.cnbcfm.com/api/v1/image/108562529-market-photo.jpeg?w=1920&h=1080",
                        "https://investinglive.com/cms/media/jobless-claims-photo.jpg"
                );
    }

    @Test
    @DisplayName("Retourne l'édition déjà persistée sans HTML ni images générées lorsque coverageDate est à jour")
    void getEdition_returnsPersistedEditionWhenCleanAndCached() {
        LocalDate date = LocalDate.of(2026, 12, 3);
        DailyNewspaperEdition cached = DailyNewspaperEdition.builder()
                .id(77L)
                .editionDate(date)
                .coverageDate(date.minusDays(1))
                .editionNumber(1700)
                .mastheadTitle("LA GAZETTE DES MARCHÉS")
                .bannerKicker("EDITION TEST")
                .frontHeadline("HEADLINE TEST")
                .frontSubheadline("SUB")
                .frontLeadStory("LEAD")
                .marketClimate("BULLISH")
                .priceDriversJson("[]")
                .generatedAt(LocalDateTime.now())
                .build();

        NewspaperArticle art = NewspaperArticle.builder()
                .id(1L)
                .edition(cached)
                .pageNumber(1)
                .columnSlot("HERO")
                .category("STOCKS")
                .headline("Clean Cached Headline")
                .summary("Clean summary without tags")
                .body("Clean body text.")
                .sourceName("CNBC")
                .imageUrl("https://image.cnbcfm.com/api/v1/image/valid-photo.jpeg")
                .publishedAt(date.minusDays(1).atTime(20, 0))
                .build();
        cached.getArticles().add(art);

        when(editionRepository.findWithArticlesByEditionDate(date)).thenReturn(Optional.of(cached));
        when(editionRepository.save(any(DailyNewspaperEdition.class))).thenAnswer(inv -> inv.getArgument(0));

        NewspaperEditionDto res = dailyNewspaperService.getEdition(date, false, "en");

        assertThat(res.getId()).isEqualTo(77L);
        assertThat(res.getLanguage()).isEqualTo("en");
        assertThat(res.getMastheadTitle()).isEqualTo("THE MARKET GAZETTE");
        assertThat(res.getCoverageDate()).isEqualTo(date.minusDays(1));
        assertThat(res.getArticles()).hasSize(1);
        verifyNoInteractions(finnhubNewsClient);
    }

    @Test
    @DisplayName("Régénère automatiquement une édition en cache contenant d'anciennes balises HTML ou images /newspaper/")
    void getEdition_autoUpgradesLegacyCachedEditionWithHtmlOrGeneratedImage() {
        LocalDate date = LocalDate.of(2026, 12, 3);
        DailyNewspaperEdition legacy = DailyNewspaperEdition.builder()
                .id(5L)
                .editionDate(date)
                .coverageDate(date.minusDays(1))
                .editionNumber(1700)
                .mastheadTitle("LA GAZETTE DES MARCHÉS")
                .bannerKicker("LEGACY")
                .frontHeadline("OLD HEADLINE")
                .frontSubheadline("OLD SUB")
                .frontLeadStory("OLD LEAD")
                .marketClimate("MIXED")
                .priceDriversJson("[]")
                .generatedAt(LocalDateTime.now())
                .build();

        NewspaperArticle brokenHtmlArticle = NewspaperArticle.builder()
                .id(10L)
                .edition(legacy)
                .pageNumber(3)
                .columnSlot("LEAD")
                .category("FOREX")
                .headline("JOBLESS CLAIMS")
                .summary("<ul><li>Prior was 189K</li></ul>")
                .body("Body")
                .sourceName("Forexlive")
                .imageUrl("/newspaper/wall-street-floor.jpg")
                .publishedAt(date.minusDays(1).atTime(14, 0))
                .build();
        legacy.getArticles().add(brokenHtmlArticle);

        when(editionRepository.findWithArticlesByEditionDate(date)).thenReturn(Optional.of(legacy));
        when(aiServiceClient.isAvailable()).thenReturn(false);
        when(newsArticleRepository.findByPublishedAtBetweenOrderByPublishedAtDesc(any(), any())).thenReturn(Collections.emptyList());
        when(marketQuoteRepository.findBySymbolAndTsBetweenOrderByTsAsc(anyString(), any(), any())).thenReturn(Collections.emptyList());
        when(ingestionService.getLastQuotes()).thenReturn(Collections.emptyList());
        when(multiAssetMarketService.resolveExecutionPrice(anyString(), anyString())).thenReturn(new BigDecimal("100.00"));
        when(finnhubNewsClient.fetchMarketNews(anyString())).thenReturn(Collections.emptyList());
        when(finnhubNewsClient.fetchCompanyNews(anyString(), any(), any())).thenReturn(Collections.emptyList());
        when(editionRepository.save(any(DailyNewspaperEdition.class))).thenAnswer(inv -> inv.getArgument(0));

        NewspaperEditionDto upgraded = dailyNewspaperService.getEdition(date, false, "fr");

        verify(finnhubNewsClient, atLeastOnce()).fetchMarketNews("general");
        assertThat(upgraded.getArticles()).allSatisfy(a -> {
            assertThat(a.getSummary()).doesNotContain("<ul", "<li");
            if (a.getImageUrl() != null) {
                assertThat(a.getImageUrl()).doesNotContain("/newspaper/");
            }
        });
    }
}

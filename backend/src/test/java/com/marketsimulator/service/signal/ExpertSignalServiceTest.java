package com.marketsimulator.service.signal;

import com.marketsimulator.domain.MarketCandle;
import com.marketsimulator.dto.MarketQuoteDto;
import com.marketsimulator.dto.multiasset.BondInstrumentDto;
import com.marketsimulator.dto.multiasset.CommodityInstrumentDto;
import com.marketsimulator.dto.multiasset.ForexQuoteDto;
import com.marketsimulator.dto.signal.DailyTopPickDto;
import com.marketsimulator.dto.signal.ExpertSignalDto;
import com.marketsimulator.dto.signal.ScanSignalsRequest;
import com.marketsimulator.repository.MarketCandleRepository;
import com.marketsimulator.repository.MarketQuoteRepository;
import com.marketsimulator.repository.PortfolioRepository;
import com.marketsimulator.repository.PositionRepository;
import com.marketsimulator.repository.UserRepository;
import com.marketsimulator.service.FinnhubCandleService;
import com.marketsimulator.service.OrderService;
import com.marketsimulator.service.StopLossTakeProfitService;
import com.marketsimulator.service.market.MarketDataIngestionService;
import com.marketsimulator.service.multiasset.BondMarketService;
import com.marketsimulator.service.multiasset.CommodityMarketService;
import com.marketsimulator.service.multiasset.ForexMarketService;
import com.marketsimulator.service.multiasset.MultiAssetMarketService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Pageable;
import org.springframework.messaging.simp.SimpMessagingTemplate;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.lenient;

@ExtendWith(MockitoExtension.class)
class ExpertSignalServiceTest {

    @Mock private CommodityMarketService commodityService;
    @Mock private ForexMarketService forexService;
    @Mock private BondMarketService bondService;
    @Mock private MarketDataIngestionService ingestionService;
    @Mock private MarketCandleRepository candleRepository;
    @Mock private StopLossTakeProfitService slTpService;
    @Mock private PositionRepository positionRepository;
    @Mock private PortfolioRepository portfolioRepository;
    @Mock private OrderService orderService;
    @Mock private UserRepository userRepository;
    @Mock private SimpMessagingTemplate messagingTemplate;
    @Mock private MarketQuoteRepository quoteRepository;
    @Mock private MultiAssetMarketService multiAssetService;
    @Mock private FinnhubCandleService finnhubCandleService;

    private ExpertSignalService service;

    @BeforeEach
    void setUp() {
        service = new ExpertSignalService(
                commodityService, forexService, bondService, ingestionService,
                candleRepository, slTpService, positionRepository, portfolioRepository,
                orderService, userRepository, messagingTemplate, quoteRepository,
                multiAssetService, finnhubCandleService
        );

        // Give AAPL & GLD & TLT & EUR/USD genuinely strong bullish setups with frequent TP hits
        // while TSLA & AMD have bearish declining sessions (AMD -8.10% must NEVER become #1!)
        lenient().when(ingestionService.getLatestQuote(anyString())).thenAnswer(inv -> {
            String sym = inv.getArgument(0);
            if ("AMD".equals(sym)) {
                return MarketQuoteDto.builder()
                        .symbol("AMD")
                        .price(new BigDecimal("450.42"))
                        .previousClose(new BigDecimal("490.12"))
                        .change24hPct(new BigDecimal("-8.10"))
                        .ts(Instant.now())
                        .build();
            }
            if ("AAPL".equals(sym)) {
                return MarketQuoteDto.builder()
                        .symbol("AAPL")
                        .price(new BigDecimal("236.00"))
                        .previousClose(new BigDecimal("232.80"))
                        .change24hPct(new BigDecimal("1.37"))
                        .ts(Instant.now())
                        .build();
            }
            double price = switch (sym) {
                case "TSLA" -> 218.0;
                case "NVDA" -> 137.0;
                case "BINANCE:BTCUSDT", "BTCUSDT" -> 70200.0;
                default -> 105.0;
            };
            return MarketQuoteDto.builder().symbol(sym).price(BigDecimal.valueOf(price)).ts(Instant.now()).build();
        });

        lenient().when(commodityService.getCommodityInstrument(anyString())).thenAnswer(inv -> {
            String sym = inv.getArgument(0);
            double p = "GLD".equals(sym) ? 330.0 : 74.0;
            double chg = "GLD".equals(sym) ? 1.35 : -0.4;
            return CommodityInstrumentDto.builder()
                    .symbol(sym).displayName(sym)
                    .currentPrice(BigDecimal.valueOf(p)).ask(BigDecimal.valueOf(p)).bid(BigDecimal.valueOf(p - 0.1))
                    .change24hPct(BigDecimal.valueOf(chg))
                    .high24h(BigDecimal.valueOf(p * 1.015)).low24h(BigDecimal.valueOf(p * 0.992))
                    .build();
        });

        lenient().when(bondService.getBondInstrument(anyString())).thenAnswer(inv -> {
            String sym = inv.getArgument(0);
            double p = "TLT".equals(sym) ? 90.5 : 85.0;
            double chg = "TLT".equals(sym) ? 0.65 : 0.10;
            return BondInstrumentDto.builder()
                    .symbol(sym).displayName(sym).cleanPrice(BigDecimal.valueOf(p))
                    .change24hPct(BigDecimal.valueOf(chg))
                    .high24h(BigDecimal.valueOf(p * 1.008)).low24h(BigDecimal.valueOf(p * 0.996))
                    .build();
        });

        lenient().when(forexService.getQuote(anyString())).thenAnswer(inv -> {
            String sym = inv.getArgument(0);
            double p = sym.contains("EUR/USD") ? 1.0620 : 1.2650;
            double chg = sym.contains("EUR/USD") ? 0.48 : -0.15;
            return ForexQuoteDto.builder()
                    .symbol(sym).displayName(sym)
                    .ask(BigDecimal.valueOf(p)).bid(BigDecimal.valueOf(p - 0.0002)).midPrice(BigDecimal.valueOf(p - 0.0001))
                    .change24hPct(BigDecimal.valueOf(chg))
                    .high24h(BigDecimal.valueOf(p * 1.006)).low24h(BigDecimal.valueOf(p * 0.997))
                    .build();
        });

        lenient().when(candleRepository.findBySymbolAndResolutionOrderByTsDesc(anyString(), eq("D"), any(Pageable.class)))
                .thenAnswer(inv -> {
                    String sym = inv.getArgument(0);
                    if ("AAPL".equals(sym) || "GLD".equals(sym) || "TLT".equals(sym)) {
                        return buildCandles(sym, 220.0, 236.0, true);
                    }
                    if ("TSLA".equals(sym)) {
                        return buildCandles(sym, 260.0, 218.0, false);
                    }
                    return List.of();
                });
    }

    @Test
    void weekdayScanGuaranteesAtLeast4DiversifiedAssetClassesAndNotHardcodedTsla() {
        org.springframework.test.util.ReflectionTestUtils.setField(
                service,
                "nyClock",
                java.time.Clock.fixed(Instant.parse("2026-11-25T15:00:00Z"), com.marketsimulator.util.UsMarketCalendar.NY_ZONE));
        service.refreshQuantitativeSignals(false, false);

        List<DailyTopPickDto> topPicks = service.getDailyTopPredictions();
        assertTrue(topPicks.size() >= 4, "Must recommend at least 4 diversified assets per day");

        Set<String> distinctClasses = topPicks.stream()
                .map(DailyTopPickDto::getAssetClass)
                .collect(Collectors.toSet());
        assertEquals(Set.of("EQUITY", "COMMODITY", "BOND", "FOREX", "CRYPTO"), distinctClasses,
                "Weekday daily picks must include one top champion from each asset class");

        DailyTopPickDto equityPick = topPicks.stream()
                .filter(p -> "EQUITY".equals(p.getAssetClass()))
                .findFirst().orElseThrow();
        assertEquals("AAPL", equityPick.getSymbol(),
                "Bullish AAPL with high empirical TP hit-rate must beat falling TSLA and crashing AMD (-8.10%)");
        assertNotEquals("AMD", topPicks.get(0).getSymbol(),
                "Crashing AMD (-8.10%) must NEVER be crowned #1 Best Signal of the Day");

        assertTrue(topPicks.stream().filter(p -> Boolean.TRUE.equals(p.getIsBestSignalOfDay())).count() == 1);

        // Every daily pick must provide transparent multi-factor justification (6 factors, sum weight = 100%)
        for (DailyTopPickDto pick : topPicks) {
            assertNotNull(pick.getFactors(), "Factors must be populated for " + pick.getSymbol());
            assertEquals(6, pick.getFactors().size(), "Expected 6 quantitative factors for " + pick.getSymbol());
            assertEquals(100, pick.getFactors().stream().mapToInt(f -> f.getWeightPct()).sum());
            assertNotNull(pick.getSetupType());
            assertNotNull(pick.getPeriodAdvice());
            assertFalse(pick.getPeriodAdvice().isBlank());
        }

        // Verify Forex, Bond, Commodity, Equity, Crypto signal filters & strict SL < Entry < TP1
        for (String filter : List.of("ALL", "STOCKS", "COMMODITIES", "BONDS", "FOREX", "CRYPTO")) {
            List<ExpertSignalDto> res = service.scanSignals(ScanSignalsRequest.builder().assetFilter(filter).build());
            assertFalse(res.isEmpty(), "Filter " + filter + " must return signals");
            for (ExpertSignalDto sig : res) {
                assertEquals("BUY", sig.getSide());
                assertTrue(sig.getStopLoss().compareTo(sig.getEntryPrice()) < 0,
                        "SL must be strictly below Entry for " + sig.getSymbol());
                assertTrue(sig.getTakeProfit1().compareTo(sig.getEntryPrice()) > 0,
                        "TP1 must be strictly above Entry for " + sig.getSymbol());
            }
        }
    }

    @Test
    void weekendScanReturnsAtLeast4RankedCryptos() {
        org.springframework.test.util.ReflectionTestUtils.setField(
                service,
                "nyClock",
                java.time.Clock.fixed(Instant.parse("2026-11-28T15:00:00Z"), com.marketsimulator.util.UsMarketCalendar.NY_ZONE));
        service.refreshQuantitativeSignals(false, true);
        List<DailyTopPickDto> weekendPicks = service.getDailyTopPredictions();
        assertTrue(weekendPicks.size() >= 4, "Weekend must return at least 4 cryptos");
        assertTrue(weekendPicks.stream().allMatch(p -> "CRYPTO".equals(p.getAssetClass())));
    }

    @Test
    void usMarketCalendarDetectsThanksgivingHolidayAsClosed() {
        java.time.LocalDate thanksgiving2026 = java.time.LocalDate.of(2026, 11, 26);
        assertEquals(Optional.of("Thanksgiving"),
                com.marketsimulator.util.UsMarketCalendar.getHolidayName(thanksgiving2026));
        assertFalse(com.marketsimulator.util.UsMarketCalendar.isTradingDay(thanksgiving2026));
        assertFalse(com.marketsimulator.util.UsMarketCalendar.isRegularSessionOpen(
                java.time.ZonedDateTime.of(2026, 11, 26, 12, 0, 0, 0,
                        com.marketsimulator.util.UsMarketCalendar.NY_ZONE).toInstant()));
    }

    private List<MarketCandle> buildCandles(String symbol, double startPrice, double endPrice, boolean bullish) {
        List<MarketCandle> desc = new ArrayList<>();
        int n = 25;
        Instant now = Instant.now();
        for (int i = n - 1; i >= 0; i--) {
            double t = (double) i / (n - 1);
            double open = startPrice + (endPrice - startPrice) * t;
            double close = bullish ? open * 1.008 : open * 0.985;
            double high = bullish ? close * 1.016 : open * 1.002;
            double low = bullish ? open * 0.996 : close * 0.980;
            desc.add(MarketCandle.builder()
                    .symbol(symbol)
                    .resolution("D")
                    .ts(now.minus(n - i, ChronoUnit.DAYS))
                    .open(BigDecimal.valueOf(open))
                    .high(BigDecimal.valueOf(high))
                    .low(BigDecimal.valueOf(low))
                    .close(BigDecimal.valueOf(close))
                    .volume(BigDecimal.valueOf(5_000_000))
                    .build());
        }
        return desc;
    }
}

package com.marketsimulator.service.arena;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.dto.arena.ArenaAssetMetaDto;
import com.marketsimulator.dto.arena.ArenaCandleDto;
import com.marketsimulator.dto.arena.ArenaPresetSessionDto;
import com.marketsimulator.dto.arena.ArenaSeriesResponseDto;
import com.marketsimulator.repository.ArenaHistoricalCandleRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

@ExtendWith(MockitoExtension.class)
class HistoricalArenaDataServiceTest {

    @Mock
    private ArenaHistoricalCandleRepository candleRepository;

    private HistoricalArenaDataService service;

    @BeforeEach
    void setUp() {
        service = new HistoricalArenaDataService(candleRepository, new ObjectMapper(), false);
    }

    @Test
    void presetCatalogCovers1973Through2023AndChainsCleanly() {
        List<ArenaPresetSessionDto> presets = service.getPresetSessions();
        assertEquals(6, presets.size());
        ArenaPresetSessionDto first = presets.get(0);
        assertEquals("STAGFLATION_1973", first.getId());
        assertEquals("BLACK_MONDAY_1987", first.getNextPresetId());
        assertEquals("1973-01-02", first.getStartDate());

        List<ArenaAssetMetaDto> assets = service.getAssetCatalog();
        assertTrue(assets.size() >= 50, "Le catalogue doit proposer un large choix multi-classes");
        assertTrue(assets.stream().anyMatch(a -> "^GSPC".equals(a.getSymbol()) && a.getFirstYear() == 1970));
        assertTrue(assets.stream().anyMatch(a -> "IBM".equals(a.getSymbol()) && a.getFirstYear() == 1970));
        assertTrue(assets.stream().anyMatch(a -> "BTC-USD".equals(a.getSymbol()) && "BTCUSDT".equals(a.getBinanceSymbol())));
        assertTrue(assets.stream().anyMatch(a -> "FOREX".equals(a.getCategory()) && a.getFirstYear() <= 1971));
        assertTrue(assets.stream().anyMatch(a -> "MATIERE_PREMIERE".equals(a.getCategory()) && a.getFirstYear() == 1970));
        assertTrue(assets.stream().anyMatch(a -> "OBLIGATION".equals(a.getCategory()) && a.getFirstYear() == 1970));
        assertTrue(assets.stream().anyMatch(a -> "CRYPTO".equals(a.getCategory()) && "SOL-USD".equals(a.getSymbol())));
    }

    @Test
    void parsesRealYahooJsonAndFiltersPost2023Timestamps() {
        String sampleJson = """
                {
                  "chart": {
                    "result": [{
                      "meta": {"symbol": "^GSPC"},
                      "timestamp": [94694400, 1703808000, 1790000000],
                      "indicators": {
                        "quote": [{
                          "open": [118.0, 4760.0, 7100.0],
                          "high": [119.5, 4790.0, 7200.0],
                          "low":  [117.2, 4740.0, 7000.0],
                          "close":[119.1, 4769.8, 7150.0],
                          "volume":[1200000, 3400000000, 900000]
                        }]
                      }
                    }]
                  }
                }
                """;
        List<HistoricalArenaDataService.RawBar> bars = service.parseYahooChartJson(sampleJson);
        assertEquals(2, bars.size(), "2026+ bars beyond 2023-12-31 must be excluded");
        assertEquals(119.1, bars.get(0).close, 0.001);
        assertEquals(4769.8, bars.get(1).close, 0.001);
    }

    @Test
    void unpackDailyIntoIntradayRespectsDailyHighLowAndClose() {
        long dayEpoch = Instant.parse("1987-10-19T00:00:00Z").getEpochSecond();
        HistoricalArenaDataService.RawBar blackMonday = new HistoricalArenaDataService.RawBar(
                dayEpoch, 282.7, 282.7, 224.8, 224.84, 604000000.0
        );
        for (String tf : List.of("1m", "3m", "5m", "15m", "30m", "1h")) {
            List<HistoricalArenaDataService.RawBar> sub = service.unpackDailyBarsIntoIntraday(
                    "^GSPC", List.of(blackMonday), tf, dayEpoch + 60000L
            );
            assertFalse(sub.isEmpty());
            double maxH = sub.stream().mapToDouble(b -> b.high).max().orElse(0);
            double minL = sub.stream().mapToDouble(b -> b.low).min().orElse(0);
            assertTrue(maxH <= blackMonday.high + 0.0001);
            assertTrue(minL >= blackMonday.low - 0.0001);
            assertEquals(blackMonday.close, sub.get(sub.size() - 1).close, 0.001);
        }
    }

    @Test
    void normalizeTimeframeDistinguishesOneMinuteFromOneMonth() {
        assertEquals("1m", service.normalizeTimeframe("1m"));
        assertEquals("1M", service.normalizeTimeframe("1M"));
        assertEquals("1W", service.normalizeTimeframe("1w"));
        assertEquals("1D", service.normalizeTimeframe("1d"));

        List<HistoricalArenaDataService.RawBar> weekly = List.of(
                new HistoricalArenaDataService.RawBar(Instant.parse("1973-01-05T00:00:00Z").getEpochSecond(), 118, 121, 117, 119, 100),
                new HistoricalArenaDataService.RawBar(Instant.parse("1973-01-19T00:00:00Z").getEpochSecond(), 119, 125, 116, 122, 150)
        );
        List<HistoricalArenaDataService.RawBar> monthly = service.resampleBarsMonthly(weekly);
        assertEquals(1, monthly.size());
        assertEquals(118.0, monthly.get(0).open, 0.001);
        assertEquals(125.0, monthly.get(0).high, 0.001);
        assertEquals(116.0, monthly.get(0).low, 0.001);
        assertEquals(122.0, monthly.get(0).close, 0.001);
    }

    @Test
    void chartSeriesNeverLeaksFutureCandlesBeyondCursorEpoch() {
        long cutoff = Instant.parse("1974-06-14T20:00:00Z").getEpochSecond();
        for (String tf : HistoricalArenaDataService.SUPPORTED_TIMEFRAMES) {
            ArenaSeriesResponseDto series = service.getVisibleSeriesForChart(
                    "IBM", "1973-01-02", "1975-03-31", tf, cutoff, 21.45
            );
            assertNotNull(series);
            assertFalse(series.getCandles().isEmpty(), "Missing candles for " + tf);
            for (ArenaCandleDto c : series.getCandles()) {
                assertTrue(c.getEpochSec() <= cutoff, "Lookahead leak on timeframe " + tf);
                assertTrue(c.getHigh() >= Math.max(c.getOpen(), c.getClose()));
                assertTrue(c.getLow() <= Math.min(c.getOpen(), c.getClose()));
            }
            assertEquals(21.45, series.getCurrentPrice(), 0.01);
        }
    }
}

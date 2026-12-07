package com.marketsimulator.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.domain.BacktestEquityPoint;
import com.marketsimulator.domain.BacktestRun;
import com.marketsimulator.domain.BacktestTrade;
import com.marketsimulator.domain.MarketCandle;
import com.marketsimulator.domain.User;
import com.marketsimulator.dto.BacktestRequest;
import com.marketsimulator.dto.BacktestRunResponse;
import com.marketsimulator.repository.BacktestEquityPointRepository;
import com.marketsimulator.repository.BacktestRunRepository;
import com.marketsimulator.repository.BacktestTradeRepository;
import com.marketsimulator.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class BacktestServiceTest {

    @Mock private BacktestRunRepository runRepository;
    @Mock private BacktestTradeRepository tradeRepository;
    @Mock private BacktestEquityPointRepository equityPointRepository;
    @Mock private UserRepository userRepository;
    @Mock private FinnhubCandleService candleService;
    @Spy private ObjectMapper objectMapper = new ObjectMapper();

    @InjectMocks
    private BacktestService backtestService;

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(backtestService, "feeBps", 0.0);
        ReflectionTestUtils.setField(backtestService, "maxWindowDays", 60L);
    }

    private MarketCandle createCandle(String symbol, Instant ts, double close) {
        BigDecimal p = BigDecimal.valueOf(close);
        return MarketCandle.builder()
                .symbol(symbol)
                .resolution("1")
                .ts(ts)
                .open(p)
                .high(p)
                .low(p)
                .close(p)
                .volume(BigDecimal.valueOf(1000))
                .build();
    }

    @Test
    @DisplayName("Simulate SMA Crossover: BUY triggers on bullish cross and SELL on bearish cross, equity points generated")
    void simulateSmaCrossover_shouldTriggerTradesAndGenerateEquityPoints() {
        User user = User.builder().id(1L).email("test@example.com").build();
        BacktestRun run = BacktestRun.builder()
                .id(100L)
                .user(user)
                .symbol("AAPL")
                .resolution("1")
                .initialCash(BigDecimal.valueOf(10000))
                .build();

        // Création d'une séquence de 15 bougies générant un croisement haussier puis baissier
        // fast = 2, slow = 4
        // Bougies: prix stables puis forte hausse (croisement haussier) puis forte baisse (croisement baissier)
        double[] prices = { 100, 100, 100, 100, 100, 110, 120, 130, 125, 110, 90, 80, 80, 80, 80 };
        List<MarketCandle> candles = new ArrayList<>();
        Instant baseTime = Instant.now().minusSeconds(15 * 60);

        for (int i = 0; i < prices.length; i++) {
            candles.add(createCandle("AAPL", baseTime.plusSeconds(i * 60), prices[i]));
        }

        backtestService.simulateSmaCrossover(run, candles, 2, 4);

        // Vérification des trades exécutés
        ArgumentCaptor<List<BacktestTrade>> tradesCaptor = ArgumentCaptor.forClass(List.class);
        verify(tradeRepository, atLeastOnce()).saveAll(tradesCaptor.capture());
        List<BacktestTrade> capturedTrades = tradesCaptor.getValue();

        assertThat(capturedTrades).isNotEmpty();
        assertThat(capturedTrades.get(0).getSide()).isEqualTo("BUY");
        assertThat(capturedTrades.stream().anyMatch(t -> "SELL".equals(t.getSide()))).isTrue();

        // Vérification des points d'equity générés (1 par bougie)
        ArgumentCaptor<List<BacktestEquityPoint>> equityCaptor = ArgumentCaptor.forClass(List.class);
        verify(equityPointRepository, atLeastOnce()).saveAll(equityCaptor.capture());
        List<BacktestEquityPoint> capturedPoints = equityCaptor.getValue();

        assertThat(capturedPoints).hasSize(candles.size());

        // Vérification des métriques calculées
        assertThat(run.getTotalReturn()).isNotNull();
        assertThat(run.getMaxDrawdown()).isNotNull();
        assertThat(run.getTradesCount()).isEqualTo(capturedTrades.size());
    }

    @Test
    @DisplayName("Simulate RSI Mean Reversion: BUY on oversold dip and SELL on overbought rally")
    void simulateRsiMeanReversion_shouldTriggerBuyOversoldAndSellOverbought() {
        User user = User.builder().id(1L).email("test@example.com").build();
        BacktestRun run = BacktestRun.builder()
                .id(101L)
                .user(user)
                .symbol("NVDA")
                .resolution("15")
                .initialCash(BigDecimal.valueOf(10000))
                .build();

        // Séquence : baisse soutenue (RSI < 30 -> BUY) puis fort rebond (RSI > 70 -> SELL)
        double[] prices = { 120, 118, 115, 110, 102, 94, 88, 92, 99, 108, 118, 128, 136 };
        List<MarketCandle> candles = new ArrayList<>();
        Instant baseTime = Instant.now().minusSeconds(prices.length * 900L);
        for (int i = 0; i < prices.length; i++) {
            candles.add(createCandle("NVDA", baseTime.plusSeconds(i * 900L), prices[i]));
        }

        backtestService.simulateRsiMeanReversion(run, candles, 4, 30.0, 70.0);

        ArgumentCaptor<List<BacktestTrade>> tradesCaptor = ArgumentCaptor.forClass(List.class);
        verify(tradeRepository, atLeastOnce()).saveAll(tradesCaptor.capture());
        List<BacktestTrade> capturedTrades = tradesCaptor.getValue();

        assertThat(capturedTrades).hasSizeGreaterThanOrEqualTo(2);
        assertThat(capturedTrades.get(0).getSide()).isEqualTo("BUY");
        assertThat(capturedTrades.stream().anyMatch(t -> "SELL".equals(t.getSide()))).isTrue();
        assertThat(run.getTotalReturn().doubleValue()).isGreaterThan(0.0);
        assertThat(run.getWinRate().doubleValue()).isEqualTo(100.0);
    }

    @Test
    @DisplayName("Simulate Bollinger Bands: BUY below lower band and SELL above upper band")
    void simulateBollingerBands_shouldTriggerBuyOnLowerBandAndSellOnUpperBand() {
        User user = User.builder().id(1L).email("test@example.com").build();
        BacktestRun run = BacktestRun.builder()
                .id(102L)
                .user(user)
                .symbol("AAPL")
                .resolution("15")
                .initialCash(BigDecimal.valueOf(10000))
                .build();

        // Période=6, stdDev=1.5 : stabilité à 100, plongeon à 85 (< borne inf), rebond fort à 118 (> borne sup)
        double[] prices = { 100, 101, 99, 100, 100, 101, 85, 95, 102, 105, 118, 112 };
        List<MarketCandle> candles = new ArrayList<>();
        Instant baseTime = Instant.now().minusSeconds(prices.length * 900L);
        for (int i = 0; i < prices.length; i++) {
            candles.add(createCandle("AAPL", baseTime.plusSeconds(i * 900L), prices[i]));
        }

        backtestService.simulateBollingerBands(run, candles, 6, 1.5);

        ArgumentCaptor<List<BacktestTrade>> tradesCaptor = ArgumentCaptor.forClass(List.class);
        verify(tradeRepository, atLeastOnce()).saveAll(tradesCaptor.capture());
        List<BacktestTrade> capturedTrades = tradesCaptor.getValue();

        assertThat(capturedTrades).hasSizeGreaterThanOrEqualTo(2);
        assertThat(capturedTrades.get(0).getSide()).isEqualTo("BUY");
        assertThat(capturedTrades.stream().anyMatch(t -> "SELL".equals(t.getSide()))).isTrue();
        assertThat(run.getTotalReturn().doubleValue()).isGreaterThan(0.0);
        assertThat(run.getTradesCount()).isEqualTo(capturedTrades.size());
    }

    @Test
    @DisplayName("Create and execute run dispatches RSI & Bollinger and rejects invalid strategy params")
    void createAndQueueRun_shouldValidateAndExecuteMultiStrategies() {
        User user = User.builder().id(1L).email("test@example.com").build();
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));
        when(runRepository.save(any(BacktestRun.class))).thenAnswer(inv -> {
            BacktestRun r = inv.getArgument(0);
            if (r.getId() == null) r.setId(500L);
            return r;
        });

        long now = Instant.now().getEpochSecond();
        BacktestRequest badRsiThresholds = BacktestRequest.builder()
                .symbol("NVDA")
                .resolution("15")
                .fromEpochSec(now - 86400)
                .toEpochSec(now)
                .strategy("RSI_MEAN_REVERSION")
                .params(Map.of("period", 14, "oversold", 65, "overbought", 40))
                .initialCash(BigDecimal.valueOf(10000))
                .build();

        assertThatThrownBy(() -> backtestService.createAndQueueRun(1L, badRsiThresholds))
                .isInstanceOf(IllegalArgumentException.class);

        // Test unknown strategy fails
        BacktestRequest unknownStrategy = BacktestRequest.builder()
                .symbol("NVDA")
                .resolution("15")
                .fromEpochSec(now - 86400)
                .toEpochSec(now)
                .strategy("UNKNOWN_ALGO")
                .params(Map.of())
                .initialCash(BigDecimal.valueOf(10000))
                .build();

        assertThatThrownBy(() -> backtestService.createAndQueueRun(1L, unknownStrategy))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Stratégie de backtesting non supportée");

        // Test valid Bollinger Bands dispatch end-to-end
        double[] prices = { 100, 100, 101, 99, 100, 86, 98, 105, 118 };
        List<MarketCandle> candles = new ArrayList<>();
        for (int i = 0; i < prices.length; i++) {
            candles.add(createCandle("NVDA", Instant.ofEpochSecond(now - (prices.length - i) * 900L), prices[i]));
        }
        BacktestRun savedRun = BacktestRun.builder()
                .id(500L)
                .user(user)
                .symbol("NVDA")
                .resolution("15")
                .fromTs(Instant.ofEpochSecond(now - 86400))
                .toTs(Instant.ofEpochSecond(now))
                .strategy("BOLLINGER_BANDS")
                .paramsJson("{\"period\":5,\"stdDev\":1.5}")
                .initialCash(BigDecimal.valueOf(10000))
                .status("QUEUED")
                .build();
        when(runRepository.findById(500L)).thenReturn(Optional.of(savedRun));
        when(candleService.ensureCandles(any(), any(), any(), any(), anyBoolean())).thenReturn(candles);

        BacktestRunResponse res = backtestService.createAndQueueRun(1L, BacktestRequest.builder()
                .symbol("NVDA")
                .resolution("15")
                .fromEpochSec(now - 86400)
                .toEpochSec(now)
                .strategy("BOLLINGER_BANDS")
                .params(Map.of("period", 5, "stdDev", 1.5))
                .initialCash(BigDecimal.valueOf(10000))
                .build());

        assertThat(res.getStrategy()).isEqualTo("BOLLINGER_BANDS");
        assertThat(savedRun.getStatus()).isEqualTo("DONE");
        assertThat(savedRun.getTradesCount()).isGreaterThanOrEqualTo(2);
    }
}

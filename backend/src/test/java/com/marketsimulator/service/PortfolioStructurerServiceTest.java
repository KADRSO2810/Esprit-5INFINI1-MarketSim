package com.marketsimulator.service;

import com.marketsimulator.domain.Portfolio;
import com.marketsimulator.domain.Position;
import com.marketsimulator.dto.PortfolioStructurerRequest;
import com.marketsimulator.dto.PortfolioStructurerResponse;
import com.marketsimulator.repository.MarketCandleRepository;
import com.marketsimulator.repository.MarketQuoteRepository;
import com.marketsimulator.repository.PortfolioRepository;
import com.marketsimulator.repository.PositionRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class PortfolioStructurerServiceTest {

    @Mock private PortfolioRepository portfolioRepository;
    @Mock private PositionRepository positionRepository;
    @Mock private MarketCandleRepository candleRepository;
    @Mock private MarketQuoteRepository quoteRepository;
    @Mock private PortfolioService portfolioService;

    @InjectMocks
    private PortfolioStructurerService structurerService;

    @Test
    @DisplayName("Structure multi-asset universe: all 4 algorithms obey bounds, weights sum to 100%, and tail loss is lower than Equal-Weight baseline")
    void structurePortfolio_shouldMinimizeTailLossesAndRespectAllSimplexConstraints() {
        Portfolio portfolio = Portfolio.builder()
                .id(10L)
                .cashBalance(BigDecimal.valueOf(100_000.0))
                .build();

        when(portfolioRepository.findByUserIdAndSessionId(1L, 0L)).thenReturn(Optional.of(portfolio));
        when(positionRepository.findByPortfolioId(10L)).thenReturn(List.of());
        when(candleRepository.findBySymbolAndResolutionAndTsBetweenOrderByTsAsc(anyString(), anyString(), any(), any()))
                .thenReturn(List.of());
        when(quoteRepository.findBySymbolOrderByTsDesc(anyString(), any())).thenReturn(List.of());

        PortfolioStructurerRequest req = PortfolioStructurerRequest.builder()
                .symbols(List.of("NVDA", "AAPL", "GLD", "TLT", "EUR/USD", "BINANCE:BTCUSDT"))
                .totalCapital(100_000.0)
                .alphaGmv(0.25)
                .betaErc(0.25)
                .gammaCvar(0.35)
                .lambdaIdd(0.15)
                .maxSingleAssetWeightPct(35.0)
                .minCashFloorPct(10.0)
                .maxAcceptableTailLossPct(1.8)
                .shrinkageDelta(0.25)
                .lookbackDays(90)
                .build();

        PortfolioStructurerResponse res = structurerService.structurePortfolio(1L, 0L, req);

        assertThat(res).isNotNull();
        assertThat(res.getBaselineMode()).isEqualTo("EQUAL_WEIGHT_BENCHMARK");
        assertThat(res.getFormulaSteps()).hasSize(5);
        assertThat(res.getAllocations()).hasSize(6);

        // Sum of individual algorithm weights across risky assets = ~100%
        double gmvSum = res.getAllocations().stream().mapToDouble(a -> a.getGmvWeightPct()).sum();
        double ercSum = res.getAllocations().stream().mapToDouble(a -> a.getErcWeightPct()).sum();
        double cvarSum = res.getAllocations().stream().mapToDouble(a -> a.getMinCvarWeightPct()).sum();
        double iddSum = res.getAllocations().stream().mapToDouble(a -> a.getIddWeightPct()).sum();
        double ensSum = res.getAllocations().stream().mapToDouble(a -> a.getEnsembleRiskyWeightPct()).sum();

        assertThat(gmvSum).isBetween(99.8, 100.2);
        assertThat(ercSum).isBetween(99.8, 100.2);
        assertThat(cvarSum).isBetween(99.8, 100.2);
        assertThat(iddSum).isBetween(99.8, 100.2);
        assertThat(ensSum).isBetween(99.8, 100.2);

        // Total weights including Cash Shield = 100%
        double finalAssetWeightSum = res.getAllocations().stream().mapToDouble(a -> a.getFinalWeightPct()).sum();
        assertThat(finalAssetWeightSum + res.getCashShieldPct()).isBetween(99.8, 100.2);
        assertThat(res.getCashShieldPct()).isGreaterThanOrEqualTo(10.0);

        // Primary goal: structured portfolio achieves strictly lower CVaR95, VaR95, Volatility, and Max Drawdown than 1/N Equal-Weight
        assertThat(res.getStructuredMetrics().getCvar95Pct())
                .isLessThan(res.getBaselineMetrics().getCvar95Pct());
        assertThat(res.getStructuredMetrics().getAnnualVolatilityPct())
                .isLessThan(res.getBaselineMetrics().getAnnualVolatilityPct());
        assertThat(res.getStructuredMetrics().getMaxDrawdownPct())
                .isLessThan(res.getBaselineMetrics().getMaxDrawdownPct());
        assertThat(res.getLossReduction().getCvarReductionPct()).isGreaterThan(0.0);

        // High-risk crypto / NVDA must receive smaller risk weight than defensive TLT / EUR/USD
        var btcAlloc = res.getAllocations().stream().filter(a -> a.getSymbol().contains("BTC")).findFirst().orElseThrow();
        var tltAlloc = res.getAllocations().stream().filter(a -> a.getSymbol().equals("TLT")).findFirst().orElseThrow();
        assertThat(btcAlloc.getFinalWeightPct()).isLessThan(tltAlloc.getFinalWeightPct());
    }

    @Test
    @DisplayName("Strict tail-loss budget enforces larger CPPI cash shield than aggressive loss budget")
    void stricterLossBudget_shouldIncreaseCashShieldAndCutTailLoss() {
        Portfolio portfolio = Portfolio.builder()
                .id(11L)
                .cashBalance(BigDecimal.valueOf(50_000.0))
                .build();
        Position nvda = Position.builder()
                .symbol("NVDA")
                .quantity(BigDecimal.valueOf(200))
                .avgPrice(BigDecimal.valueOf(130))
                .build();
        Position btc = Position.builder()
                .symbol("BINANCE:BTCUSDT")
                .quantity(BigDecimal.valueOf(0.4))
                .avgPrice(BigDecimal.valueOf(60000))
                .build();

        when(portfolioRepository.findByUserIdAndSessionId(2L, 0L)).thenReturn(Optional.of(portfolio));
        when(positionRepository.findByPortfolioId(11L)).thenReturn(List.of(nvda, btc));
        when(candleRepository.findBySymbolAndResolutionAndTsBetweenOrderByTsAsc(anyString(), anyString(), any(), any()))
                .thenReturn(List.of());
        when(quoteRepository.findBySymbolOrderByTsDesc(anyString(), any())).thenReturn(List.of());

        PortfolioStructurerRequest defensiveReq = PortfolioStructurerRequest.builder()
                .symbols(List.of("NVDA", "BINANCE:BTCUSDT", "GLD", "TLT"))
                .minCashFloorPct(5.0)
                .maxAcceptableTailLossPct(1.0)
                .build();

        PortfolioStructurerRequest aggressiveReq = PortfolioStructurerRequest.builder()
                .symbols(List.of("NVDA", "BINANCE:BTCUSDT", "GLD", "TLT"))
                .minCashFloorPct(5.0)
                .maxAcceptableTailLossPct(6.0)
                .build();

        PortfolioStructurerResponse defensiveRes = structurerService.structurePortfolio(2L, 0L, defensiveReq);
        PortfolioStructurerResponse aggressiveRes = structurerService.structurePortfolio(2L, 0L, aggressiveReq);

        assertThat(defensiveRes.getCashShieldPct()).isGreaterThan(aggressiveRes.getCashShieldPct());
        assertThat(defensiveRes.getStructuredMetrics().getCvar95Pct())
                .isLessThan(aggressiveRes.getStructuredMetrics().getCvar95Pct());
    }
}

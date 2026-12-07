package com.marketsimulator.service;

import com.marketsimulator.domain.Portfolio;
import com.marketsimulator.dto.PortfolioSummaryDto;
import com.marketsimulator.repository.PortfolioRepository;
import com.marketsimulator.repository.PositionRepository;
import com.marketsimulator.repository.TradeRepository;
import com.marketsimulator.repository.UserRepository;
import com.marketsimulator.service.market.MarketDataIngestionService;
import com.marketsimulator.service.multiasset.MultiAssetMarketService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PortfolioServiceTest {

    @Mock private PortfolioRepository portfolioRepository;
    @Mock private PositionRepository positionRepository;
    @Mock private TradeRepository tradeRepository;
    @Mock private UserRepository userRepository;
    @Mock private MarketDataIngestionService ingestionService;
    @Mock private MultiAssetMarketService multiAssetMarketService;

    @InjectMocks
    private PortfolioService portfolioService;

    private Portfolio portfolio;

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(portfolioService, "initialCash", new BigDecimal("100000.00"));
        portfolio = Portfolio.builder()
                .id(10L)
                .sessionId(0L)
                .cashBalance(new BigDecimal("10000.00"))
                .build();

        when(portfolioRepository.findByUserIdAndSessionId(1L, 0L)).thenReturn(Optional.of(portfolio));
        when(positionRepository.findByPortfolioId(10L)).thenReturn(List.of());
        when(tradeRepository.sumRealizedPnlByPortfolioId(10L)).thenReturn(BigDecimal.ZERO);
    }

    @Test
    @DisplayName("ensurePortfolio and getSummary compute total cash and equity cleanly")
    void ensurePortfolioAndGetSummary_computesEquity() {
        Portfolio ensured = portfolioService.ensurePortfolio(1L, 0L);
        assertThat(ensured.getCashBalance()).isEqualByComparingTo("10000.00");

        PortfolioSummaryDto summary = portfolioService.getSummary(1L, 0L);
        assertThat(summary.getCash()).isEqualByComparingTo("10000.00");
        assertThat(summary.getEquity()).isEqualByComparingTo("10000.00");
    }
}

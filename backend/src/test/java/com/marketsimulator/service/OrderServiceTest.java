package com.marketsimulator.service;

import com.marketsimulator.domain.AssetClass;
import com.marketsimulator.domain.Portfolio;
import com.marketsimulator.domain.Position;
import com.marketsimulator.domain.WalletAssetCard;
import com.marketsimulator.dto.MarketOrderRequest;
import com.marketsimulator.dto.MarketQuoteDto;
import com.marketsimulator.dto.OrderFillDto;
import com.marketsimulator.exception.InsufficientFundsException;
import com.marketsimulator.exception.InsufficientPositionException;
import com.marketsimulator.exception.NoRecentPriceException;
import com.marketsimulator.repository.PortfolioRepository;
import com.marketsimulator.repository.PositionRepository;
import com.marketsimulator.repository.TradeRepository;
import com.marketsimulator.repository.WalletAssetCardRepository;
import com.marketsimulator.service.market.MarketDataIngestionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Optional;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class OrderServiceTest {

    @Mock private PortfolioRepository portfolioRepository;
    @Mock private PositionRepository positionRepository;
    @Mock private TradeRepository tradeRepository;
    @Mock private WalletAssetCardRepository walletAssetCardRepository;
    @Mock private MarketDataIngestionService ingestionService;
    @Mock private PortfolioService portfolioService;
    @Mock private PreTradeRiskService preTradeRiskService;

    @InjectMocks
    private OrderService orderService;

    private Portfolio portfolio;
    private WalletAssetCard equityCard;

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(orderService, "maxQuoteAgeSec", 30L);

        portfolio = Portfolio.builder()
                .id(1L)
                .cashBalance(new BigDecimal("100000.00"))
                .build();

        equityCard = WalletAssetCard.builder()
                .id(10L)
                .userId(1L)
                .sessionId(0L)
                .assetClass(AssetClass.EQUITY)
                .cardLabel("Carte Actions & ETFs")
                .cardTheme("sapphire")
                .last4("4010")
                .allocatedCash(new BigDecimal("50000.00"))
                .build();

        when(portfolioService.ensurePortfolio(anyLong())).thenReturn(portfolio);
        when(portfolioRepository.findByUserIdWithLock(anyLong())).thenReturn(Optional.of(portfolio));
        when(walletAssetCardRepository.findByUserIdAndSessionIdAndAssetClassWithLock(anyLong(), anyLong(), eq(AssetClass.EQUITY)))
                .thenReturn(Optional.of(equityCard));
        when(walletAssetCardRepository.findByUserIdAndSessionIdAndAssetClassWithLock(anyLong(), anyLong(), eq(AssetClass.CRYPTO)))
                .thenReturn(Optional.empty());
        when(walletAssetCardRepository.findByUserIdAndSessionIdOrderByIdAsc(anyLong(), anyLong()))
                .thenAnswer(i -> java.util.List.of(equityCard));
        when(walletAssetCardRepository.save(any(WalletAssetCard.class))).thenAnswer(i -> i.getArgument(0));
    }

    // ── Fresh quote helper ────────────────────────────────────────────────────

    private MarketQuoteDto freshQuote(String symbol, double price) {
        return MarketQuoteDto.builder()
                .symbol(symbol)
                .price(new BigDecimal(price))
                .ts(Instant.now())
                .source("FINNHUB")
                .build();
    }

    private MarketOrderRequest orderRequest(String symbol, String side, double qty) {
        MarketOrderRequest req = new MarketOrderRequest();
        req.setSymbol(symbol);
        req.setSide(side);
        req.setQuantity(new BigDecimal(qty));
        return req;
    }

    // ── Tests ─────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("BUY - should fill when sufficient cash")
    void buy_sufficientCash_shouldFill() {
        when(ingestionService.getLatestQuote("AAPL")).thenReturn(freshQuote("AAPL", 190.0));
        when(positionRepository.findByPortfolioIdAndSymbol(any(), eq("AAPL"))).thenReturn(Optional.empty());
        when(portfolioRepository.save(any())).thenReturn(portfolio);
        when(positionRepository.save(any())).thenAnswer(i -> i.getArgument(0));
        when(tradeRepository.save(any())).thenAnswer(i -> i.getArgument(0));

        OrderFillDto fill = orderService.placeMarketOrder(1L, orderRequest("AAPL", "BUY", 10));

        assertThat(fill.getStatus()).isEqualTo("FILLED");
        assertThat(fill.getSide()).isEqualTo("BUY");
        assertThat(fill.getCashAfter()).isEqualByComparingTo(new BigDecimal("98100.00"));
    }

    @Test
    @DisplayName("BUY - should reject when insufficient cash")
    void buy_insufficientCash_shouldThrow() {
        portfolio.setCashBalance(new BigDecimal("100.00"));
        equityCard.setAllocatedCash(new BigDecimal("100.00"));
        when(ingestionService.getLatestQuote("AAPL")).thenReturn(freshQuote("AAPL", 190.0));

        assertThatThrownBy(() -> orderService.placeMarketOrder(1L, orderRequest("AAPL", "BUY", 10)))
                .isInstanceOf(InsufficientFundsException.class)
                .hasMessageContaining("Solde insuffisant sur la carte");
    }

    @Test
    @DisplayName("SELL - should reject when selling more than position")
    void sell_moreThanPosition_shouldThrow() {
        when(ingestionService.getLatestQuote("AAPL")).thenReturn(freshQuote("AAPL", 190.0));
        Position pos = Position.builder().portfolio(portfolio).symbol("AAPL")
                .quantity(new BigDecimal("5")).avgPrice(new BigDecimal("180")).build();
        when(positionRepository.findByPortfolioIdAndSymbolWithLock(any(), eq("AAPL"))).thenReturn(Optional.of(pos));
        when(positionRepository.findByPortfolioIdAndSymbol(any(), eq("AAPL"))).thenReturn(Optional.of(pos));

        assertThatThrownBy(() -> orderService.placeMarketOrder(1L, orderRequest("AAPL", "SELL", 10)))
                .isInstanceOf(InsufficientPositionException.class);
    }

    @Test
    @DisplayName("BUY then SELL - cash and position should update correctly")
    void buyThenSell_cashAndPositionUpdated() {
        // BUY 10 @ 190
        when(ingestionService.getLatestQuote("AAPL")).thenReturn(freshQuote("AAPL", 190.0));
        when(positionRepository.findByPortfolioIdAndSymbol(any(), eq("AAPL"))).thenReturn(Optional.empty());
        when(portfolioRepository.save(any())).thenReturn(portfolio);
        when(positionRepository.save(any())).thenAnswer(i -> i.getArgument(0));
        when(tradeRepository.save(any())).thenAnswer(i -> i.getArgument(0));

        orderService.placeMarketOrder(1L, orderRequest("AAPL", "BUY", 10));
        assertThat(portfolio.getCashBalance()).isEqualByComparingTo(new BigDecimal("98100.00"));

        // SELL 5 @ 200 (profit)
        Position pos = Position.builder().portfolio(portfolio).symbol("AAPL")
                .quantity(new BigDecimal("10")).avgPrice(new BigDecimal("190")).build();
        when(ingestionService.getLatestQuote("AAPL")).thenReturn(freshQuote("AAPL", 200.0));
        when(positionRepository.findByPortfolioIdAndSymbolWithLock(any(), eq("AAPL"))).thenReturn(Optional.of(pos));
        when(positionRepository.findByPortfolioIdAndSymbol(any(), eq("AAPL"))).thenReturn(Optional.of(pos));

        OrderFillDto sellFill = orderService.placeMarketOrder(1L, orderRequest("AAPL", "SELL", 5));

        assertThat(sellFill.getRealizedPnl()).isEqualByComparingTo(new BigDecimal("50.000000")); // (200-190)*5
        // cash should have increased by 5*200 = 1000
        assertThat(portfolio.getCashBalance()).isEqualByComparingTo(new BigDecimal("99100.00"));
    }

    @Test
    @DisplayName("Order should reject when no recent price available")
    void order_noRecentPrice_shouldThrow() {
        when(ingestionService.getLatestQuote("UNKNOWN")).thenReturn(null);

        assertThatThrownBy(() -> orderService.placeMarketOrder(1L, orderRequest("UNKNOWN", "BUY", 1)))
                .isInstanceOf(NoRecentPriceException.class);
    }

    @Test
    @DisplayName("Order should reject when quote is stale")
    void order_stalePrice_shouldThrow() {
        MarketQuoteDto stale = MarketQuoteDto.builder()
                .symbol("AAPL")
                .price(new BigDecimal("190"))
                .ts(Instant.now().minusSeconds(60)) // 60s old, max is 30s
                .source("FINNHUB")
                .build();
        when(ingestionService.getLatestQuote("AAPL")).thenReturn(stale);

        assertThatThrownBy(() -> orderService.placeMarketOrder(1L, orderRequest("AAPL", "BUY", 1)))
                .isInstanceOf(NoRecentPriceException.class)
                .hasMessageContaining("stale");
    }

    @Test
    @DisplayName("BUY with Stop-Loss & Take-Profit should store levels on position")
    void buy_withSlTp_shouldStoreOnPosition() {
        when(ingestionService.getLatestQuote("AAPL")).thenReturn(freshQuote("AAPL", 150.0));
        when(positionRepository.findByPortfolioIdAndSymbol(any(), eq("AAPL"))).thenReturn(Optional.empty());
        when(portfolioRepository.save(any())).thenReturn(portfolio);
        when(positionRepository.save(any())).thenAnswer(i -> i.getArgument(0));
        when(tradeRepository.save(any())).thenAnswer(i -> i.getArgument(0));

        MarketOrderRequest req = orderRequest("AAPL", "BUY", 10);
        req.setStopLoss(new BigDecimal("140.00"));
        req.setTakeProfit(new BigDecimal("170.00"));

        OrderFillDto fill = orderService.placeMarketOrder(1L, req);

        assertThat(fill.getStatus()).isEqualTo("FILLED");
        assertThat(fill.getStopLoss()).isEqualByComparingTo(new BigDecimal("140.00"));
        assertThat(fill.getTakeProfit()).isEqualByComparingTo(new BigDecimal("170.00"));
        assertThat(fill.getTradeReason()).isEqualTo("MANUAL");
    }

    @Test
    @DisplayName("BUY with invalid Stop-Loss above execution price should throw")
    void buy_invalidSl_shouldThrow() {
        when(ingestionService.getLatestQuote("AAPL")).thenReturn(freshQuote("AAPL", 150.0));

        MarketOrderRequest req = orderRequest("AAPL", "BUY", 10);
        req.setStopLoss(new BigDecimal("160.00")); // above execution price 150

        assertThatThrownBy(() -> orderService.placeMarketOrder(1L, req))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Stop-Loss");
    }

    @Test
    @DisplayName("executeSlTpOrder should execute simulated closure and record trade")
    void executeSlTpOrder_shouldClosePosition() {
        Position pos = Position.builder()
                .id(20L)
                .portfolio(portfolio)
                .symbol("AAPL")
                .quantity(new BigDecimal("10.000000"))
                .avgPrice(new BigDecimal("150.000000"))
                .stopLoss(new BigDecimal("140.000000"))
                .build();

        when(positionRepository.findByPortfolioIdAndSymbolWithLock(1L, "AAPL")).thenReturn(Optional.of(pos));
        when(portfolioRepository.save(any())).thenReturn(portfolio);
        when(tradeRepository.save(any())).thenAnswer(i -> i.getArgument(0));

        OrderFillDto fill = orderService.executeSlTpOrder(
                1L, "AAPL", new BigDecimal("10.000000"), new BigDecimal("139.500000"), "STOP_LOSS", 0L
        );

        assertThat(fill.getStatus()).isEqualTo("FILLED");
        assertThat(fill.getSide()).isEqualTo("SELL");
        assertThat(fill.getTradeReason()).isEqualTo("STOP_LOSS");
        assertThat(fill.getRealizedPnl()).isEqualByComparingTo(new BigDecimal("-105.000000")); // (139.50 - 150) * 10
        verify(positionRepository).delete(pos);
    }

    @Test
    @DisplayName("placeMarketOrder should call preTradeRiskService and reject if risk limit breached")
    void placeMarketOrder_riskLimitBreached_throwsException() {
        when(ingestionService.getLatestQuote("AAPL")).thenReturn(MarketQuoteDto.builder()
                .symbol("AAPL")
                .price(new BigDecimal("150.00"))
                .ts(Instant.now())
                .build());

        MarketOrderRequest request = MarketOrderRequest.builder()
                .symbol("AAPL")
                .side("BUY")
                .quantity(new BigDecimal("10"))
                .build();

        doThrow(new com.marketsimulator.exception.RiskLimitBreachedException("Dépassement de la limite"))
                .when(preTradeRiskService).validateOrderOrThrow(eq(1L), eq(request), eq(0L), any());

        assertThatThrownBy(() -> orderService.placeMarketOrder(1L, request))
                .isInstanceOf(com.marketsimulator.exception.RiskLimitBreachedException.class)
                .hasMessageContaining("Dépassement de la limite");

        verify(tradeRepository, never()).save(any());
    }

    @Test
    @DisplayName("BUY - accepts official MARKET_CLOSE quote on holidays/off-hours without 409 conflict")
    void buy_marketCloseQuote_shouldFillWithoutStale409() {
        MarketQuoteDto closeQuote = MarketQuoteDto.builder()
                .symbol("AAPL")
                .price(new BigDecimal("355.62"))
                .ts(Instant.now().minusSeconds(72000)) // 20h old previous session close
                .source("MARKET_CLOSE")
                .build();
        when(ingestionService.getLatestQuote("AAPL")).thenReturn(closeQuote);
        when(positionRepository.findByPortfolioIdAndSymbol(any(), eq("AAPL"))).thenReturn(Optional.empty());
        when(portfolioRepository.save(any())).thenReturn(portfolio);
        when(positionRepository.save(any())).thenAnswer(i -> i.getArgument(0));
        when(tradeRepository.save(any())).thenAnswer(i -> i.getArgument(0));

        OrderFillDto fill = orderService.placeMarketOrder(1L, orderRequest("AAPL", "BUY", 2));

        assertThat(fill.getStatus()).isEqualTo("FILLED");
        assertThat(fill.getPrice()).isEqualByComparingTo(new BigDecimal("355.62"));
    }

    @Test
    @DisplayName("BUY - refreshes stale YAHOO_LIVE quote directly before throwing")
    void buy_staleYahooQuote_refreshesLiveBeforeFill() {
        MarketQuoteDto staleYahoo = MarketQuoteDto.builder()
                .symbol("AMZN")
                .price(new BigDecimal("246.77"))
                .ts(Instant.now().minusSeconds(3600))
                .source("YAHOO_LIVE")
                .build();
        when(ingestionService.getLatestQuote("AMZN")).thenReturn(staleYahoo);
        FinnhubCandleService mockCandleService = mock(FinnhubCandleService.class);
        when(mockCandleService.fetchRealtimeYahooQuote("AMZN")).thenReturn(
                new FinnhubCandleService.YahooQuoteSnapshot(
                        "AMZN",
                        new BigDecimal("244.43"),
                        new BigDecimal("252.29"),
                        new BigDecimal("-3.11"),
                        new BigDecimal("246.00"),
                        new BigDecimal("243.50"),
                        Instant.now().minusSeconds(3600)
                )
        );
        ReflectionTestUtils.setField(orderService, "finnhubCandleService", mockCandleService);

        when(positionRepository.findByPortfolioIdAndSymbol(any(), eq("AMZN"))).thenReturn(Optional.empty());
        when(portfolioRepository.save(any())).thenReturn(portfolio);
        when(positionRepository.save(any())).thenAnswer(i -> i.getArgument(0));
        when(tradeRepository.save(any())).thenAnswer(i -> i.getArgument(0));

        OrderFillDto fill = orderService.placeMarketOrder(1L, orderRequest("AMZN", "BUY", 1));

        assertThat(fill.getStatus()).isEqualTo("FILLED");
        assertThat(fill.getPrice()).isEqualByComparingTo(new BigDecimal("244.43"));
    }

    @Test
    @DisplayName("BUY - rejette si la carte Actions est vide même avec $100,000 sur Carte Liquidité")
    void buy_whenLiquidityHighButAssetCardEmpty_shouldReject() {
        portfolio.setCashBalance(new BigDecimal("100000.00"));
        equityCard.setAllocatedCash(BigDecimal.ZERO);
        when(ingestionService.getLatestQuote("META")).thenReturn(freshQuote("META", 610.0));

        assertThatThrownBy(() -> orderService.placeMarketOrder(1L, orderRequest("META", "BUY", 1)))
                .isInstanceOf(InsufficientFundsException.class)
                .hasMessageContaining("Solde insuffisant sur la carte");

        verify(tradeRepository, never()).save(any());
    }

    @Test
    @DisplayName("BUY - rejette si aucune carte n'existe pour cette classe d'actif")
    void buy_whenAssetCardMissing_shouldReject() {
        portfolio.setCashBalance(new BigDecimal("100000.00"));
        when(ingestionService.getLatestQuote("BINANCE:BTCUSDT")).thenReturn(freshQuote("BINANCE:BTCUSDT", 60000.0));

        assertThatThrownBy(() -> orderService.placeMarketOrder(1L, orderRequest("BINANCE:BTCUSDT", "BUY", 0.1)))
                .isInstanceOf(InsufficientFundsException.class)
                .hasMessageContaining("Aucune carte");
    }

    @Test
    @DisplayName("BUY débite la carte d'actif et SELL crédite directement Carte Liquidité sans récréditer la carte d'actif")
    void buyAndSell_routesBuyFromCardAndSellDirectlyToLiquidity() {
        // Initial : Total cash $100k = $50k Carte Actions + $50k Carte Liquidité
        equityCard.setAllocatedCash(new BigDecimal("50000.00"));
        when(ingestionService.getLatestQuote("NVDA")).thenReturn(freshQuote("NVDA", 200.0));
        when(positionRepository.findByPortfolioIdAndSymbol(any(), eq("NVDA"))).thenReturn(Optional.empty());
        when(portfolioRepository.save(any())).thenReturn(portfolio);
        when(positionRepository.save(any())).thenAnswer(i -> i.getArgument(0));
        when(tradeRepository.save(any())).thenAnswer(i -> i.getArgument(0));

        // BUY 10 NVDA @ $200 = $2,000 -> Carte Actions passe à $48,000, Liquidité reste $50,000
        orderService.placeMarketOrder(1L, orderRequest("NVDA", "BUY", 10));
        assertThat(equityCard.getAllocatedCash()).isEqualByComparingTo("48000.00");
        assertThat(portfolio.getCashBalance()).isEqualByComparingTo("98000.00");
        BigDecimal freeLiquidityAfterBuy = portfolio.getCashBalance().subtract(equityCard.getAllocatedCash());
        assertThat(freeLiquidityAfterBuy).isEqualByComparingTo("50000.00");

        // SELL 10 NVDA @ $250 = $2,500 -> Crédité sur Carte Liquidité ($52,500), Carte Actions reste $48,000 !
        Position pos = Position.builder().portfolio(portfolio).symbol("NVDA")
                .quantity(new BigDecimal("10")).avgPrice(new BigDecimal("200")).build();
        when(ingestionService.getLatestQuote("NVDA")).thenReturn(freshQuote("NVDA", 250.0));
        when(positionRepository.findByPortfolioIdAndSymbolWithLock(any(), eq("NVDA"))).thenReturn(Optional.of(pos));
        when(positionRepository.findByPortfolioIdAndSymbol(any(), eq("NVDA"))).thenReturn(Optional.of(pos));

        orderService.placeMarketOrder(1L, orderRequest("NVDA", "SELL", 10));

        assertThat(equityCard.getAllocatedCash()).isEqualByComparingTo("48000.00");
        assertThat(portfolio.getCashBalance()).isEqualByComparingTo("100500.00");
        BigDecimal freeLiquidityAfterSell = portfolio.getCashBalance().subtract(equityCard.getAllocatedCash());
        assertThat(freeLiquidityAfterSell).isEqualByComparingTo("52500.00");
    }
}

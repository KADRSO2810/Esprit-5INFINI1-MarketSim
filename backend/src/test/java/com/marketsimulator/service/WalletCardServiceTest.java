package com.marketsimulator.service;

import com.marketsimulator.domain.*;
import com.marketsimulator.dto.PortfolioStructurerRequest;
import com.marketsimulator.dto.PortfolioStructurerResponse;
import com.marketsimulator.dto.RiskLimitsDto;
import com.marketsimulator.dto.WalletDeckDtos.*;
import com.marketsimulator.repository.PositionRepository;
import com.marketsimulator.repository.WalletAssetCardRepository;
import com.marketsimulator.repository.WalletCardProfileRepository;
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

import java.math.BigDecimal;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class WalletCardServiceTest {

    @Mock private WalletAssetCardRepository cardRepository;
    @Mock private WalletCardProfileRepository profileRepository;
    @Mock private PortfolioService portfolioService;
    @Mock private PositionRepository positionRepository;
    @Mock private PreTradeRiskService preTradeRiskService;
    @Mock private PortfolioStructurerService structurerService;
    @Mock private MarketDataIngestionService ingestionService;

    @InjectMocks
    private WalletCardService walletCardService;

    private Portfolio portfolio;
    private List<WalletAssetCard> store;
    private long seq = 1L;

    @BeforeEach
    void setUp() {
        portfolio = Portfolio.builder()
                .id(10L)
                .sessionId(0L)
                .cashBalance(new BigDecimal("100000.00"))
                .build();

        store = new ArrayList<>();

        when(portfolioService.ensurePortfolio(1L, 0L)).thenReturn(portfolio);
        when(positionRepository.findByPortfolioId(10L)).thenReturn(List.of());
        when(profileRepository.findByUserIdAndSessionId(1L, 0L))
                .thenReturn(Optional.of(WalletCardProfile.builder().userId(1L).sessionId(0L).cardsInitialized(true).build()));

        when(preTradeRiskService.getRiskLimits(1L)).thenReturn(RiskLimitsDto.builder()
                .maxRiskPerTradePct(new BigDecimal("2.00"))
                .maxAssetExposurePct(new BigDecimal("20.00"))
                .maxSectorExposurePct(new BigDecimal("40.00"))
                .maxPortfolioExposurePct(new BigDecimal("100.00"))
                .maxEquityPct(new BigDecimal("50.00"))
                .maxCryptoPct(new BigDecimal("20.00"))
                .maxForexPct(new BigDecimal("25.00"))
                .maxCommodityPct(new BigDecimal("25.00"))
                .maxBondPct(new BigDecimal("30.00"))
                .build());

        when(cardRepository.findByUserIdAndSessionIdOrderByIdAsc(1L, 0L)).thenAnswer(i -> new ArrayList<>(store));
        when(cardRepository.save(any(WalletAssetCard.class))).thenAnswer(inv -> {
            WalletAssetCard c = inv.getArgument(0);
            if (c.getId() == null) {
                c.setId(seq++);
                store.add(c);
            }
            return c;
        });
        when(cardRepository.findByIdAndUserIdAndSessionId(anyLong(), eq(1L), eq(0L))).thenAnswer(inv -> {
            Long id = inv.getArgument(0);
            return store.stream().filter(c -> id.equals(c.getId())).findFirst();
        });
        doAnswer(inv -> {
            WalletAssetCard c = inv.getArgument(0);
            store.removeIf(item -> Objects.equals(item.getId(), c.getId()));
            return null;
        }).when(cardRepository).delete(any(WalletAssetCard.class));

        when(structurerService.structurePortfolio(eq(1L), eq(0L), any(PortfolioStructurerRequest.class)))
                .thenReturn(PortfolioStructurerResponse.builder()
                        .cashShieldPct(15.0)
                        .allocations(List.of(
                                PortfolioStructurerResponse.StructuredAssetAllocationDto.builder()
                                        .symbol("NVDA").assetClass("EQUITY").finalWeightPct(35.0).build(),
                                PortfolioStructurerResponse.StructuredAssetAllocationDto.builder()
                                        .symbol("BINANCE:BTCUSDT").assetClass("CRYPTO").finalWeightPct(15.0).build(),
                                PortfolioStructurerResponse.StructuredAssetAllocationDto.builder()
                                        .symbol("GLD").assetClass("COMMODITY").finalWeightPct(20.0).build(),
                                PortfolioStructurerResponse.StructuredAssetAllocationDto.builder()
                                        .symbol("TLT").assetClass("BOND").finalWeightPct(15.0).build()
                        ))
                        .build());
    }

    @Test
    @DisplayName("Enforces Gestion de Risque ceiling when funding Crypto Card from Liquidity Card")
    void fundCard_enforcesRiskMaxCap() {
        WalletAssetCard crypto = WalletAssetCard.builder()
                .id(1L).userId(1L).sessionId(0L).assetClass(AssetClass.CRYPTO)
                .cardLabel("Carte Crypto 24/7").cardTheme("obsidian").last4("8821")
                .allocatedCash(BigDecimal.ZERO)
                .build();
        store.add(crypto);
        when(cardRepository.findByUserIdAndSessionIdAndAssetClass(1L, 0L, AssetClass.CRYPTO))
                .thenReturn(Optional.of(crypto));

        // 20% of $100,000 = $20,000 allowed -> $18,000 succeeds
        WalletDeckResponse okDeck = walletCardService.fundCard(
                1L, 0L, 1L, new FundWalletCardRequest(new BigDecimal("18000.00"), "FROM_LIQUIDITY"));
        assertThat(okDeck.getFreeLiquidityCash()).isEqualByComparingTo("82000.00");
        assertThat(okDeck.getCards().get(0).getAllocatedCash()).isEqualByComparingTo("18000.00");

        // Trying +$5,000 -> total $23,000 > 20% ($20,000) -> rejected!
        assertThatThrownBy(() -> walletCardService.fundCard(
                1L, 0L, 1L, new FundWalletCardRequest(new BigDecimal("5000.00"), "FROM_LIQUIDITY")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Plafond Gestion de Risque dépassé");
    }

    @Test
    @DisplayName("Deleting an asset card frees allocated cash back to Liquidity Card")
    void deleteCard_freesAllocatedCashToLiquidity() {
        WalletAssetCard bond = WalletAssetCard.builder()
                .id(2L).userId(1L).sessionId(0L).assetClass(AssetClass.BOND)
                .cardLabel("Carte Obligations").cardTheme("crimson").last4("1010")
                .allocatedCash(new BigDecimal("12000.00"))
                .build();
        store.add(bond);

        WalletDeckResponse afterDelete = walletCardService.deleteCard(1L, 0L, 2L);

        assertThat(afterDelete.getCards()).isEmpty();
        assertThat(afterDelete.getAllocatedCardsTotal()).isEqualByComparingTo("0.00");
        assertThat(afterDelete.getFreeLiquidityCash()).isEqualByComparingTo("100000.00");
    }

    @Test
    @DisplayName("applyStructurerToWallet distributes HDSF target allocations bounded by Risk Limits and Cash Shield")
    void applyStructurerToWallet_allocatesUnderRiskAndShield() {
        WalletDeckResponse deck = walletCardService.applyStructurerToWallet(1L, 0L, null);

        // Should reserve 15% Cash Shield ($15,000) and distribute $85,000 across EQUITY (35k), CRYPTO (15k), COMMODITY (20k), BOND (15k)
        assertThat(deck.getCashShieldPct()).isEqualByComparingTo("15.00");
        assertThat(deck.getAllocatedCardsTotal()).isEqualByComparingTo("85000.00");
        assertThat(deck.getFreeLiquidityCash()).isEqualByComparingTo("15000.00");
        assertThat(deck.getCards().stream()
                .filter(c -> c.getAssetClass() == AssetClass.CRYPTO)
                .findFirst().orElseThrow()
                .getAllocatedCash()).isEqualByComparingTo("15000.00");
    }

    @Test
    @DisplayName("withdrawAllToLiquidity empties the card completely and credits 100% back to Liquidity Card")
    void withdrawAllToLiquidity_transfersEntireCardBalanceToLiquidity() {
        WalletAssetCard equityCard = WalletAssetCard.builder()
                .id(3L).userId(1L).sessionId(0L).assetClass(AssetClass.EQUITY)
                .cardLabel("Carte Actions & ETFs").cardTheme("sapphire").last4("4010")
                .allocatedCash(new BigDecimal("18432.57"))
                .build();
        store.add(equityCard);

        WalletDeckResponse res = walletCardService.withdrawAllToLiquidity(1L, 0L, 3L);

        assertThat(res.getCards().get(0).getAllocatedCash()).isEqualByComparingTo("0.00");
        assertThat(res.getAllocatedCardsTotal()).isEqualByComparingTo("0.00");
        assertThat(res.getFreeLiquidityCash()).isEqualByComparingTo("100000.00");
    }
}

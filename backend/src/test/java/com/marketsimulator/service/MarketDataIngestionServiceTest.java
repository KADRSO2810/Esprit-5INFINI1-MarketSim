package com.marketsimulator.service;

import com.marketsimulator.domain.AssetClass;
import com.marketsimulator.domain.MarketAsset;
import com.marketsimulator.dto.MarketQuoteDto;
import com.marketsimulator.repository.MarketAssetRepository;
import com.marketsimulator.repository.MarketQuoteRepository;
import com.marketsimulator.service.market.MarketDataIngestionService;
import com.marketsimulator.service.market.MarketDataProvider;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.messaging.simp.SimpMessagingTemplate;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class MarketDataIngestionServiceTest {

    @Mock private MarketAssetRepository assetRepository;
    @Mock private MarketQuoteRepository quoteRepository;
    @Mock private SimpMessagingTemplate messagingTemplate;
    @Mock private StopLossTakeProfitService slTpService;
    @Mock private MarketDataProvider provider;

    @Test
    @DisplayName("updateWatchlist enregistre BINANCE:AVAXUSDT avec AssetClass.CRYPTO et jamais EQUITY")
    void updateWatchlist_persistsCryptoAssetClassForCryptoSymbols() {
        MarketDataIngestionService service = new MarketDataIngestionService(
                List.of(provider),
                assetRepository,
                quoteRepository,
                messagingTemplate,
                slTpService
        );

        when(assetRepository.existsBySymbol("BINANCE:AVAXUSDT")).thenReturn(false);

        service.updateWatchlist(List.of("BINANCE:AVAXUSDT"));

        ArgumentCaptor<MarketAsset> captor = ArgumentCaptor.forClass(MarketAsset.class);
        verify(assetRepository).save(captor.capture());

        MarketAsset saved = captor.getValue();
        assertThat(saved.getSymbol()).isEqualTo("BINANCE:AVAXUSDT");
        assertThat(saved.getAssetClass()).isEqualTo(AssetClass.CRYPTO);
        assertThat(saved.getExchange()).isEqualTo("BINANCE");
        assertThat(saved.getQuoteCurrency()).isEqualTo("USDT");
        assertThat(saved.getPricePrecision()).isEqualTo(4);
        assertThat(saved.getDataSource()).isEqualTo("BINANCE");
    }

    @Test
    @DisplayName("handleIncomingQuote régule les rafales STOMP sub-seconde tout en conservant le dernier prix frais")
    void handleIncomingQuote_throttlesSubSecondBurstAndRejectsOutOfOrderTicks() {
        MarketDataIngestionService service = new MarketDataIngestionService(
                List.of(provider),
                assetRepository,
                quoteRepository,
                messagingTemplate,
                slTpService
        );
        try {
            Instant t0 = Instant.now();
            service.handleIncomingQuote(MarketQuoteDto.builder()
                    .symbol("BINANCE:BTCUSDT")
                    .price(new BigDecimal("47000.00"))
                    .ts(t0)
                    .source("BINANCE")
                    .build());
            // Micro-variation immédiate (< 0.5%, < 1.5s) : ne doit pas flooder STOMP mais met à jour le cache mémoire
            service.handleIncomingQuote(MarketQuoteDto.builder()
                    .symbol("BINANCE:BTCUSDT")
                    .price(new BigDecimal("47005.00"))
                    .ts(t0.plusMillis(200))
                    .source("BINANCE")
                    .build());
            // Tick périmé hors-ordre (70s plus vieux) : doit être ignoré
            service.handleIncomingQuote(MarketQuoteDto.builder()
                    .symbol("BINANCE:BTCUSDT")
                    .price(new BigDecimal("46100.00"))
                    .ts(t0.minusSeconds(70))
                    .source("BINANCE")
                    .build());

            verify(messagingTemplate, times(1)).convertAndSend(eq("/topic/quotes"), any(MarketQuoteDto.class));
            MarketQuoteDto latest = service.getLatestQuote("BINANCE:BTCUSDT");
            assertThat(latest).isNotNull();
            assertThat(latest.getPrice()).isEqualByComparingTo(new BigDecimal("47005.00"));
            assertThat(latest.getTs()).isEqualTo(t0.plusMillis(200));
        } finally {
            service.shutdownWorkers();
        }
    }
}

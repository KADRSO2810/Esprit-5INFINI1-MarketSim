package com.marketsimulator.service;

import com.marketsimulator.domain.AssetClass;
import com.marketsimulator.domain.MarketAsset;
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

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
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
}

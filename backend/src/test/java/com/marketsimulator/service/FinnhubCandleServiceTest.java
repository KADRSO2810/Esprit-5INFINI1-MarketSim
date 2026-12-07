package com.marketsimulator.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.domain.MarketCandle;
import com.marketsimulator.repository.MarketCandleRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.client.RestTemplate;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class FinnhubCandleServiceTest {

    private final MarketCandleRepository candleRepository = mock(MarketCandleRepository.class);
    private final RestTemplate restTemplate = mock(RestTemplate.class);
    private final FinnhubCandleService service = new FinnhubCandleService(
            candleRepository,
            restTemplate,
            new ObjectMapper()
    );

    @Test
    @DisplayName("Maps Forex, Commodities, Bonds and Crypto symbols to real market feed tickers")
    void mapSymbolToFeedTicker_handlesAllAssetClasses() {
        assertThat(service.mapSymbolToFeedTicker("EUR/USD")).isEqualTo("EURUSD=X");
        assertThat(service.mapSymbolToFeedTicker("USD/JPY")).isEqualTo("USDJPY=X");
        assertThat(service.mapSymbolToFeedTicker("EUR/GBP")).isEqualTo("EURGBP=X");
        assertThat(service.mapSymbolToFeedTicker("XAU/USD")).isEqualTo("GC=F");
        assertThat(service.mapSymbolToFeedTicker("BRENT")).isEqualTo("BZ=F");
        assertThat(service.mapSymbolToFeedTicker("OAT-10Y")).isEqualTo("IEGA.AS");
        assertThat(service.mapSymbolToFeedTicker("BUND-10Y")).isEqualTo("EUNH.DE");
        assertThat(service.mapSymbolToFeedTicker("GLD")).isEqualTo("GLD");
        assertThat(service.mapSymbolToFeedTicker("TLT")).isEqualTo("TLT");
        assertThat(service.mapSymbolToFeedTicker("BINANCE:BTCUSDT")).isEqualTo("BTC-USD");
        assertThat(service.mapSymbolToFeedTicker("BINANCE:BTCUSDT")).isNotEqualTo(service.mapSymbolToFeedTicker("BINANCE:ETHUSDT"));
    }

    @Test
    @DisplayName("Maps deprecated BINANCE:MATICUSDT cleanly to live POLUSDT on Binance")
    void ensureCandles_mapsMaticToPolOnBinance() {
        String binanceJson = "["
                + "[1795680900000,\"0.07607\",\"0.07616\",\"0.07599\",\"0.07606\",\"129195.6\"]"
                + "]";
        when(restTemplate.exchange(
                contains("api.binance.com/api/v3/klines?symbol=POLUSDT"),
                eq(HttpMethod.GET),
                any(HttpEntity.class),
                eq(String.class)))
                .thenReturn(new ResponseEntity<>(binanceJson, HttpStatus.OK));

        List<MarketCandle> candles = service.ensureCandles(
                "BINANCE:MATICUSDT",
                "15",
                Instant.now().minusSeconds(86400),
                Instant.now(),
                true
        );

        assertThat(candles).hasSize(1);
        assertThat(candles.get(0).getSymbol()).isEqualTo("BINANCE:MATICUSDT");
        assertThat(candles.get(0).getClose().doubleValue()).isEqualTo(0.07606);
    }

    @Test
    @DisplayName("Fetches distinct authentic crypto OHLCV klines from Binance REST API")
    void ensureCandles_fetchesBinanceKlinesForCrypto() {
        String binanceJson = "["
                + "[1700000000000,\"64200.10\",\"64550.00\",\"64100.00\",\"64420.50\",\"125.4\"],"
                + "[1700000900000,\"64420.50\",\"64800.00\",\"64380.00\",\"64710.25\",\"210.8\"]"
                + "]";
        when(restTemplate.exchange(
                contains("api.binance.com/api/v3/klines"),
                eq(HttpMethod.GET),
                any(HttpEntity.class),
                eq(String.class)))
                .thenReturn(new ResponseEntity<>(binanceJson, HttpStatus.OK));

        List<MarketCandle> candles = service.ensureCandles(
                "BINANCE:BTCUSDT",
                "15",
                Instant.now().minusSeconds(86400),
                Instant.now(),
                true
        );

        assertThat(candles).hasSize(2);
        assertThat(candles.get(0).getSymbol()).isEqualTo("BINANCE:BTCUSDT");
        assertThat(candles.get(0).getClose().doubleValue()).isEqualTo(64420.50);
        assertThat(candles.get(1).getClose().doubleValue()).isEqualTo(64710.25);
    }

    @Test
    @DisplayName("Fetches stock OHLCV candles from Yahoo range endpoint safely even with shifted system clock")
    void ensureCandles_fetchesYahooRangeCandlesForStocks() {
        String yahooJson = "{"
                + "\"chart\":{\"result\":[{"
                + "\"timestamp\":[1700000000,1700000900],"
                + "\"indicators\":{\"quote\":[{"
                + "\"open\":[141.10,141.55],"
                + "\"high\":[142.00,142.40],"
                + "\"low\":[140.90,141.40],"
                + "\"close\":[141.55,142.10],"
                + "\"volume\":[12000,15400]"
                + "}]}"
                + "}]}}";
        when(restTemplate.exchange(
                contains("query1.finance.yahoo.com/v8/finance/chart/NVDA"),
                eq(HttpMethod.GET),
                any(HttpEntity.class),
                eq(String.class)))
                .thenReturn(new ResponseEntity<>(yahooJson, HttpStatus.OK));
        when(restTemplate.getForObject(anyString(), any())).thenReturn(null);

        List<MarketCandle> candles = service.ensureCandles(
                "NVDA",
                "15",
                Instant.now().minusSeconds(86400),
                Instant.now(),
                true
        );

        assertThat(candles).hasSize(2);
        assertThat(candles.get(0).getClose().doubleValue()).isEqualTo(141.55);
        assertThat(candles.get(1).getClose().doubleValue()).isEqualTo(142.10);
    }

    @Test
    @DisplayName("Preserves official regularMarketPrice over zero-volume after-hours bar on closed/holiday sessions")
    void fetchRealtimeYahooQuote_ignoresZeroVolumeAfterHoursOverride() {
        String yahooJson = "{"
                + "\"chart\":{\"result\":[{"
                + "\"meta\":{\"regularMarketPrice\":244.43,\"regularMarketTime\":1795640400,\"chartPreviousClose\":252.29},"
                + "\"timestamp\":[1795640400,1795654740],"
                + "\"indicators\":{\"quote\":[{"
                + "\"close\":[244.43,246.77],"
                + "\"volume\":[510000,0]"
                + "}]}"
                + "}]}}";
        when(restTemplate.exchange(
                contains("query1.finance.yahoo.com/v8/finance/chart/AMZN"),
                eq(HttpMethod.GET),
                any(HttpEntity.class),
                eq(String.class)))
                .thenReturn(new ResponseEntity<>(yahooJson, HttpStatus.OK));

        FinnhubCandleService.YahooQuoteSnapshot snap = service.fetchRealtimeYahooQuote("AMZN");

        assertThat(snap).isNotNull();
        assertThat(snap.price().doubleValue()).isEqualTo(244.43);
        assertThat(snap.previousClose().doubleValue()).isEqualTo(252.29);
        assertThat(snap.changePct().doubleValue()).isLessThan(0.0);
    }
}

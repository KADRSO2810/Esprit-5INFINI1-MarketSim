package com.marketsimulator.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.domain.MarketCandle;
import com.marketsimulator.dto.CandleDto;
import com.marketsimulator.dto.FinnhubCandleResponse;
import com.marketsimulator.repository.MarketCandleRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Collectors;
import org.springframework.data.domain.PageRequest;

@Slf4j
@Service
@RequiredArgsConstructor
public class FinnhubCandleService {

    private final MarketCandleRepository candleRepository;
    private final RestTemplate restTemplate;
    private final ObjectMapper objectMapper;

    @Value("${app.finnhub.api-key:}")
    private String apiKey;

    private static final String FINNHUB_BASE_URL = "https://finnhub.io/api/v1";

    /**
     * S'assure que les bougies réelles existent et retourne la série OHLCV authentique la plus récente.
     * Pour les cryptomonnaies, interroge en priorité l'API publique officielle Binance Klines 24/7.
     * Pour les actions, forex, obligations et matières premières, utilise Finnhub puis Yahoo Finance (range relatif).
     */
    @Transactional
    public List<MarketCandle> ensureCandles(String rawSymbol, String resolution, Instant from, Instant to, boolean forceRefresh) {
        String symbol = rawSymbol.trim().toUpperCase();

        if (!forceRefresh) {
            List<MarketCandle> existing = candleRepository.findBySymbolAndResolutionOrderByTsDesc(
                    symbol, resolution, PageRequest.of(0, 120));
            if (existing != null && existing.size() >= 15) {
                List<MarketCandle> asc = new ArrayList<>(existing);
                Collections.reverse(asc);
                MarketCandle latest = asc.get(asc.size() - 1);
                long maxStaleSec = switch (resolution.toUpperCase()) {
                    case "1" -> 180;
                    case "2", "3" -> 360;
                    case "5" -> 600;
                    case "15" -> 1800;
                    case "30" -> 3600;
                    case "60" -> 7200;
                    default -> 86400 * 2;
                };

                boolean isStale = latest.getTs().isBefore(Instant.now().minus(maxStaleSec, java.time.temporal.ChronoUnit.SECONDS));
                if (!isStale) {
                    return asc;
                }
            }
        }

        // 1. Cryptomonnaies : Binance Klines REST officiel 24/7 (indépendant de l'horloge locale)
        if (isCryptoSymbol(symbol)) {
            List<MarketCandle> binanceCandles = fetchFromBinanceKlines(symbol, resolution);
            if (!binanceCandles.isEmpty()) {
                return binanceCandles;
            }
        }

        // 2. Flux de marché réel direct via Yahoo Finance (actions + pré/post-marché, Forex, futures matières premières, obligations)
        log.debug("[CANDLE FEED] Récupération des bougies OHLCV réelles via Yahoo Finance pour {} (res={})", symbol, resolution);
        List<MarketCandle> yahooCandles = fetchFromRealMarketFeed(symbol, resolution);
        if (!yahooCandles.isEmpty()) {
            return yahooCandles;
        }

        // 3. Secours via Finnhub REST si Yahoo indisponible
        log.info("[CANDLE FETCH] Repli Finnhub REST pour {} (res={}, from={}, to={})",
                symbol, resolution, from, to);
        List<MarketCandle> finnhubCandles = fetchAndStoreFinnhubCandles(symbol, resolution, from, to);
        if (!finnhubCandles.isEmpty()) {
            return finnhubCandles;
        }

        // 4. Repli ultime sur les dernières bougies persistées en DB (en filtrant les artefacts 0-volume et > 90 jours)
        List<MarketCandle> cachedLatest = candleRepository.findBySymbolAndResolutionOrderByTsDesc(
                symbol, resolution, PageRequest.of(0, 140));
        if (cachedLatest != null && !cachedLatest.isEmpty()) {
            Instant staleCutoff = Instant.now().minus(180, java.time.temporal.ChronoUnit.DAYS);
            List<MarketCandle> filtered = cachedLatest.stream()
                    .filter(c -> c.getTs() != null && c.getTs().isAfter(staleCutoff))
                    .filter(c -> !(c.getOpen().compareTo(c.getClose()) == 0
                            && c.getHigh().compareTo(c.getLow()) == 0
                            && c.getVolume() != null && c.getVolume().doubleValue() == 0.0))
                    .collect(Collectors.toCollection(ArrayList::new));
            if (filtered.isEmpty()) {
                filtered = new ArrayList<>(cachedLatest);
            }
            Collections.reverse(filtered);
            return filtered;
        }

        return candleRepository.findBySymbolAndResolutionAndTsBetweenOrderByTsAsc(symbol, resolution, from, to);
    }

    /**
     * Récupère les bougies au format CandleDto pour l'API REST.
     */
    @Transactional
    public List<CandleDto> getCandleDtos(String symbol, String resolution, Instant from, Instant to, boolean forceRefresh) {
        List<MarketCandle> entities = ensureCandles(symbol, resolution, from, to, forceRefresh);
        return entities.stream().map(c -> CandleDto.builder()
                .symbol(c.getSymbol())
                .resolution(c.getResolution())
                .ts(c.getTs())
                .open(c.getOpen())
                .high(c.getHigh())
                .low(c.getLow())
                .close(c.getClose())
                .volume(c.getVolume())
                .build()
        ).collect(Collectors.toList());
    }

    private List<MarketCandle> fetchAndStoreFinnhubCandles(String symbol, String resolution, Instant from, Instant to) {
        if (apiKey == null || apiKey.isBlank()) {
            return List.of();
        }

        boolean isCrypto = isCryptoSymbol(symbol);
        boolean isForex = isForexPair(symbol);
        if (isForex) {
            log.debug("[CANDLE] Paire Forex {} routée vers le flux de bougies multi-actifs", symbol);
            return List.of();
        }
        String path = isCrypto ? "/crypto/candle" : "/stock/candle";
        String finnhubResolution = "3".equals(resolution) ? "1" : resolution;

        String url = UriComponentsBuilder.fromHttpUrl(FINNHUB_BASE_URL + path)
                .queryParam("symbol", symbol)
                .queryParam("resolution", finnhubResolution)
                .queryParam("from", from.getEpochSecond())
                .queryParam("to", to.getEpochSecond())
                .queryParam("token", apiKey)
                .toUriString();

        try {
            FinnhubCandleResponse response = restTemplate.getForObject(url, FinnhubCandleResponse.class);

            if (response == null || !"ok".equalsIgnoreCase(response.getStatus()) || response.getTimestamps() == null || response.getTimestamps().isEmpty()) {
                log.warn("[CANDLE] Réponse Finnhub non disponible pour {}", symbol);
                return List.of();
            }

            int count = response.getTimestamps().size();
            List<MarketCandle> allParsed = new ArrayList<>(count);
            List<MarketCandle> candlesToSave = new ArrayList<>(count);

            for (int i = 0; i < count; i++) {
                Instant ts = Instant.ofEpochSecond(response.getTimestamps().get(i));
                BigDecimal open = BigDecimal.valueOf(response.getOpen().get(i));
                BigDecimal high = BigDecimal.valueOf(response.getHigh().get(i));
                BigDecimal low = BigDecimal.valueOf(response.getLow().get(i));
                BigDecimal close = BigDecimal.valueOf(response.getClose().get(i));
                if (close.doubleValue() <= 0) continue;

                BigDecimal volume = response.getVolume() != null && response.getVolume().size() > i
                        ? BigDecimal.valueOf(response.getVolume().get(i))
                        : BigDecimal.ZERO;

                MarketCandle candle = MarketCandle.builder()
                        .symbol(symbol)
                        .resolution(resolution)
                        .ts(ts)
                        .open(open)
                        .high(high)
                        .low(low)
                        .close(close)
                        .volume(volume)
                        .build();
                allParsed.add(candle);

                if (!candleRepository.existsBySymbolAndResolutionAndTs(symbol, resolution, ts)) {
                    candlesToSave.add(candle);
                }
            }

            persistCandlesSafely(candlesToSave, symbol, "Finnhub");
            allParsed.sort(Comparator.comparing(MarketCandle::getTs));
            return allParsed;

        } catch (Exception ex) {
            log.warn("[CANDLE FINNHUB] Finnhub non disponible pour {} (code/message: {})", symbol, ex.getMessage());
        }

        return List.of();
    }

    /**
     * Source officielle 24/7 pour toutes les cryptomonnaies via Binance Public Klines API.
     */
    private List<MarketCandle> fetchFromBinanceKlines(String symbol, String resolution) {
        String pair = extractBinancePair(symbol);
        String interval = mapResolutionToBinanceInterval(resolution);
        String primaryUrl = String.format("https://api.binance.com/api/v3/klines?symbol=%s&interval=%s&limit=120", pair, interval);
        String fallbackUrl = String.format("https://data-api.binance.vision/api/v3/klines?symbol=%s&interval=%s&limit=120", pair, interval);

        try {
            HttpHeaders headers = new HttpHeaders();
            headers.set("User-Agent", "MarketSimulator/1.0");
            HttpEntity<Void> entity = new HttpEntity<>(headers);
            ResponseEntity<String> response = null;
            try {
                response = restTemplate.exchange(primaryUrl, HttpMethod.GET, entity, String.class);
            } catch (Exception primaryEx) {
                log.debug("[CANDLE BINANCE] api.binance.com indisponible pour {}, bascule sur data-api.binance.vision: {}", pair, primaryEx.getMessage());
            }
            if (response == null || !response.getStatusCode().is2xxSuccessful() || response.getBody() == null) {
                response = restTemplate.exchange(fallbackUrl, HttpMethod.GET, entity, String.class);
            }
            if (response == null || !response.getStatusCode().is2xxSuccessful() || response.getBody() == null) {
                return List.of();
            }

            JsonNode root = objectMapper.readTree(response.getBody());
            if (!root.isArray() || root.isEmpty()) {
                return List.of();
            }

            List<MarketCandle> allParsed = new ArrayList<>(root.size());
            List<MarketCandle> toSave = new ArrayList<>(root.size());

            for (int i = 0; i < root.size(); i++) {
                JsonNode bar = root.get(i);
                if (!bar.isArray() || bar.size() < 6) continue;
                Instant ts = Instant.ofEpochMilli(bar.get(0).asLong());
                double o = Double.parseDouble(bar.get(1).asText("0"));
                double h = Double.parseDouble(bar.get(2).asText("0"));
                double l = Double.parseDouble(bar.get(3).asText("0"));
                double c = Double.parseDouble(bar.get(4).asText("0"));
                double v = Double.parseDouble(bar.get(5).asText("0"));
                if (c <= 0.0) continue;

                MarketCandle candle = MarketCandle.builder()
                        .symbol(symbol)
                        .resolution(resolution)
                        .ts(ts)
                        .open(BigDecimal.valueOf(o))
                        .high(BigDecimal.valueOf(h))
                        .low(BigDecimal.valueOf(l))
                        .close(BigDecimal.valueOf(c))
                        .volume(BigDecimal.valueOf(v))
                        .build();
                allParsed.add(candle);

                boolean isRecentBar = i >= root.size() - 2;
                var existingOpt = candleRepository.findBySymbolAndResolutionAndTs(symbol, resolution, ts);
                if (existingOpt.isEmpty()) {
                    toSave.add(candle);
                } else if (isRecentBar) {
                    MarketCandle ex = existingOpt.get();
                    ex.setOpen(candle.getOpen());
                    ex.setHigh(candle.getHigh());
                    ex.setLow(candle.getLow());
                    ex.setClose(candle.getClose());
                    ex.setVolume(candle.getVolume());
                    toSave.add(ex);
                }
            }

            persistCandlesSafely(toSave, symbol, "Binance");
            allParsed.sort(Comparator.comparing(MarketCandle::getTs));
            return allParsed;
        } catch (Exception ex) {
            log.warn("[CANDLE BINANCE] Klines indisponibles pour {} ({}): {}", symbol, pair, ex.getMessage());
            return List.of();
        }
    }

    /**
     * Source alternative de cotations réelles directes de marché via plage relative (?range=...&interval=...),
     * résiliente aux décalages d'horloge locale et aux séances NYSE fermées.
     */
    private List<MarketCandle> fetchFromRealMarketFeed(String symbol, String resolution) {
        String ticker = mapSymbolToFeedTicker(symbol);
        String interval = mapResolutionToInterval(resolution);
        String range = mapResolutionToYahooRange(resolution);
        boolean isEquityLike = !ticker.endsWith("=X") && !ticker.endsWith("=F") && !ticker.endsWith("-USD")
                && !ticker.startsWith("^") && !ticker.contains(".");
        boolean includePrePost = isEquityLike && com.marketsimulator.util.UsMarketCalendar.isExtendedOnlySession(Instant.now());
        String querySuffix = includePrePost ? "&includePrePost=true" : "";

        String urlQ1 = String.format("https://query1.finance.yahoo.com/v8/finance/chart/%s?range=%s&interval=%s%s",
                ticker, range, interval, querySuffix);
        String urlQ2 = String.format("https://query2.finance.yahoo.com/v8/finance/chart/%s?range=%s&interval=%s%s",
                ticker, range, interval, querySuffix);

        try {
            HttpHeaders headers = new HttpHeaders();
            headers.set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) MarketSimulator/1.0");
            HttpEntity<Void> requestEntity = new HttpEntity<>(headers);

            ResponseEntity<String> response = null;
            try {
                response = restTemplate.exchange(urlQ1, HttpMethod.GET, requestEntity, String.class);
            } catch (Exception q1Ex) {
                log.debug("[CANDLE FEED] query1 échoué pour {}, bascule sur query2: {}", ticker, q1Ex.getMessage());
            }
            if (response == null || !response.getStatusCode().is2xxSuccessful() || response.getBody() == null) {
                response = restTemplate.exchange(urlQ2, HttpMethod.GET, requestEntity, String.class);
            }
            if (response == null || !response.getStatusCode().is2xxSuccessful() || response.getBody() == null) {
                log.warn("[CANDLE FEED] Erreur HTTP lors de la récupération des bougies pour {}", ticker);
                return List.of();
            }

            JsonNode root = objectMapper.readTree(response.getBody());
            JsonNode resultNode = root.path("chart").path("result");
            if (!resultNode.isArray() || resultNode.isEmpty()) {
                log.warn("[CANDLE FEED] Pas de résultats pour {}", ticker);
                return List.of();
            }

            JsonNode firstResult = resultNode.get(0);
            JsonNode timestampNode = firstResult.path("timestamp");
            JsonNode quoteNode = firstResult.path("indicators").path("quote");

            if (!timestampNode.isArray() || !quoteNode.isArray() || quoteNode.isEmpty()) {
                return List.of();
            }

            JsonNode quotes = quoteNode.get(0);
            JsonNode opens = quotes.path("open");
            JsonNode highs = quotes.path("high");
            JsonNode lows = quotes.path("low");
            JsonNode closes = quotes.path("close");
            JsonNode volumes = quotes.path("volume");

            int count = timestampNode.size();
            List<MarketCandle> allParsed = new ArrayList<>(count);
            List<MarketCandle> candlesToSave = new ArrayList<>(count);
            long intervalSecExpected = mapResolutionToSeconds(resolution);

            for (int i = 0; i < count; i++) {
                JsonNode closeNode = closes.path(i);
                if (closeNode.isMissingNode() || closeNode.isNull()) {
                    continue;
                }

                double c = closeNode.asDouble();
                if (c <= 0.0) {
                    continue;
                }
                long tsSec = timestampNode.get(i).asLong();
                Instant ts = Instant.ofEpochSecond(tsSec);
                double o = !opens.path(i).isNull() ? opens.path(i).asDouble(c) : c;
                double h = !highs.path(i).isNull() ? highs.path(i).asDouble(Math.max(o, c)) : Math.max(o, c);
                double l = !lows.path(i).isNull() ? lows.path(i).asDouble(Math.min(o, c)) : Math.min(o, c);
                double v = !volumes.path(i).isNull() ? volumes.path(i).asDouble(0.0) : 0.0;

                // Filtrer les barres fantômes 0-volume et corps nul (extended hours vides ou prints hors grille)
                boolean isZeroBodyZeroVol = Math.abs(h - l) < 1e-12 && Math.abs(o - c) < 1e-12 && v == 0.0;
                if (isZeroBodyZeroVol && !"D".equalsIgnoreCase(resolution) && !"W".equalsIgnoreCase(resolution) && !"M".equalsIgnoreCase(resolution)) {
                    if (isEquityLike) {
                        continue;
                    }
                    if (i == count - 1 && !allParsed.isEmpty()) {
                        MarketCandle prev = allParsed.get(allParsed.size() - 1);
                        long dt = tsSec - prev.getTs().getEpochSecond();
                        if (dt < Math.max(30, intervalSecExpected / 4)) {
                            continue;
                        }
                    }
                }

                MarketCandle candle = MarketCandle.builder()
                        .symbol(symbol)
                        .resolution(resolution)
                        .ts(ts)
                        .open(BigDecimal.valueOf(o))
                        .high(BigDecimal.valueOf(h))
                        .low(BigDecimal.valueOf(l))
                        .close(BigDecimal.valueOf(c))
                        .volume(BigDecimal.valueOf(v))
                        .build();
                allParsed.add(candle);

                boolean isRecentBar = i >= count - 3;
                var existingOpt = candleRepository.findBySymbolAndResolutionAndTs(symbol, resolution, ts);
                if (existingOpt.isEmpty()) {
                    candlesToSave.add(candle);
                } else if (isRecentBar) {
                    MarketCandle ex = existingOpt.get();
                    ex.setOpen(candle.getOpen());
                    ex.setHigh(candle.getHigh());
                    ex.setLow(candle.getLow());
                    ex.setClose(candle.getClose());
                    ex.setVolume(candle.getVolume());
                    candlesToSave.add(ex);
                }
            }

            persistCandlesSafely(candlesToSave, symbol, "Yahoo");
            allParsed.sort(Comparator.comparing(MarketCandle::getTs));
            if (allParsed.size() > 140) {
                return new ArrayList<>(allParsed.subList(allParsed.size() - 140, allParsed.size()));
            }
            return allParsed;

        } catch (Exception e) {
            log.error("[CANDLE FEED ERROR] Échec de la récupération des cours réels pour {} : {}",
                    symbol, e.getMessage());
        }
        return List.of();
    }

    /**
     * Récupère le dernier prix de marché authentique (pré-marché, séance, post-marché ou clôture)
     * directement depuis Yahoo Finance v8 Chart afin de synchroniser les quotes en temps réel.
     */
    public YahooQuoteSnapshot fetchRealtimeYahooQuote(String symbol) {
        String ticker = mapSymbolToFeedTicker(symbol);
        boolean isEquityLike = !ticker.endsWith("=X") && !ticker.endsWith("=F") && !ticker.endsWith("-USD")
                && !ticker.startsWith("^") && !ticker.contains(".");
        boolean extendedLiveNow = isEquityLike && com.marketsimulator.util.UsMarketCalendar.isExtendedOnlySession(Instant.now());
        String url = String.format("https://query1.finance.yahoo.com/v8/finance/chart/%s?range=1d&interval=5m%s",
                ticker, extendedLiveNow ? "&includePrePost=true" : "");

        try {
            HttpHeaders headers = new HttpHeaders();
            headers.set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) MarketSimulator/1.0");
            ResponseEntity<String> response = restTemplate.exchange(url, HttpMethod.GET, new HttpEntity<>(headers), String.class);
            if (!response.getStatusCode().is2xxSuccessful() || response.getBody() == null) {
                return null;
            }
            JsonNode resultNode = objectMapper.readTree(response.getBody()).path("chart").path("result");
            if (!resultNode.isArray() || resultNode.isEmpty()) return null;

            JsonNode res0 = resultNode.get(0);
            JsonNode meta = res0.path("meta");
            double regPrice = meta.path("regularMarketPrice").asDouble(0.0);
            long regTime = meta.path("regularMarketTime").asLong(0L);
            double prevClose = meta.path("chartPreviousClose").asDouble(meta.path("previousClose").asDouble(0.0));
            double dayHigh = meta.path("regularMarketDayHigh").asDouble(regPrice);
            double dayLow = meta.path("regularMarketDayLow").asDouble(regPrice);

            double bestPrice = regPrice;
            long bestTs = regTime;

            JsonNode timestamps = res0.path("timestamp");
            JsonNode closes = res0.path("indicators").path("quote").path(0).path("close");
            JsonNode volumes = res0.path("indicators").path("quote").path(0).path("volume");
            if (timestamps.isArray() && closes.isArray()) {
                for (int i = timestamps.size() - 1; i >= 0; i--) {
                    JsonNode cNode = closes.path(i);
                    if (!cNode.isMissingNode() && !cNode.isNull() && cNode.asDouble(0.0) > 0.0) {
                        long barTs = timestamps.get(i).asLong(0L);
                        double barClose = cNode.asDouble();
                        double barVol = volumes.path(i).asDouble(0.0);
                        // Conserver la clôture officielle NYSE hors séance / jour férié ; en pré/post-marché actif,
                        // n'accepter une bougie étendue que si elle porte un volume réel.
                        boolean allowBarOverride = (!isEquityLike || extendedLiveNow) && (barVol > 0.0 || regPrice <= 0.0);
                        if (bestPrice <= 0.0 || (allowBarOverride && barTs > bestTs)) {
                            bestPrice = barClose;
                            bestTs = barTs;
                        }
                        break;
                    }
                }
            }

            if (bestPrice <= 0.0) return null;
            if (prevClose <= 0.0) prevClose = bestPrice;
            double changePct = prevClose > 0.0 ? ((bestPrice - prevClose) / prevClose) * 100.0 : 0.0;
            Instant ts = bestTs > 0 ? Instant.ofEpochSecond(bestTs) : Instant.now();

            return new YahooQuoteSnapshot(
                    symbol.trim().toUpperCase(),
                    BigDecimal.valueOf(bestPrice),
                    BigDecimal.valueOf(prevClose),
                    BigDecimal.valueOf(changePct),
                    BigDecimal.valueOf(dayHigh > 0 ? dayHigh : bestPrice),
                    BigDecimal.valueOf(dayLow > 0 ? dayLow : bestPrice),
                    ts
            );
        } catch (Exception ex) {
            log.debug("[YAHOO QUOTE] Cotation indisponible pour {}: {}", symbol, ex.getMessage());
            return null;
        }
    }

    public record YahooQuoteSnapshot(
            String symbol,
            BigDecimal price,
            BigDecimal previousClose,
            BigDecimal changePct,
            BigDecimal high,
            BigDecimal low,
            Instant timestamp
    ) {}

    private void persistCandlesSafely(List<MarketCandle> candles, String symbol, String source) {
        if (candles == null || candles.isEmpty()) return;
        try {
            candleRepository.saveAll(candles);
            log.info("[CANDLE {}] {} chandeliers réels sauvegardés pour {}", source, candles.size(), symbol);
        } catch (Exception ex) {
            log.debug("[CANDLE {}] Insertion partielle ignorée pour {} : {}", source, symbol, ex.getMessage());
        }
    }

    private boolean isCryptoSymbol(String symbol) {
        if (symbol == null) return false;
        String clean = symbol.trim().toUpperCase();
        return clean.startsWith("BINANCE:") || clean.startsWith("COINBASE:")
                || clean.endsWith("USDT") || clean.endsWith("BUSD")
                || clean.equals("BTC") || clean.equals("ETH") || clean.equals("SOL")
                || clean.equals("ADA") || clean.equals("AVAX") || clean.equals("DOGE")
                || clean.equals("XRP") || clean.equals("BNB") || clean.equals("DOT")
                || clean.equals("MATIC") || clean.equals("LINK") || clean.equals("LTC");
    }

    private String extractBinancePair(String symbol) {
        String clean = symbol.trim().toUpperCase().replace("BINANCE:", "").replace("COINBASE:", "");
        if (!clean.endsWith("USDT") && !clean.endsWith("BUSD") && !clean.endsWith("USDC")) {
            clean = clean + "USDT";
        }
        if ("MATICUSDT".equals(clean) || "MATICBUSD".equals(clean)) {
            return "POLUSDT";
        }
        return clean;
    }

    private long mapResolutionToSeconds(String resolution) {
        return switch (resolution.toUpperCase()) {
            case "1" -> 60L;
            case "2" -> 120L;
            case "3" -> 180L;
            case "5" -> 300L;
            case "15" -> 900L;
            case "30" -> 1800L;
            case "60" -> 3600L;
            case "D" -> 86400L;
            case "W" -> 604800L;
            case "M" -> 2592000L;
            default -> 900L;
        };
    }

    private String mapResolutionToBinanceInterval(String resolution) {
        return switch (resolution.toUpperCase()) {
            case "1" -> "1m";
            case "3" -> "3m";
            case "5" -> "5m";
            case "15" -> "15m";
            case "30" -> "30m";
            case "60" -> "1h";
            case "D" -> "1d";
            case "W" -> "1w";
            case "M" -> "1M";
            default -> "15m";
        };
    }

    private String mapResolutionToYahooRange(String resolution) {
        return switch (resolution.toUpperCase()) {
            case "1", "2", "3" -> "1d";
            case "5" -> "5d";
            case "15" -> "5d";
            case "30", "60" -> "1mo";
            case "D" -> "6mo";
            case "W" -> "2y";
            case "M" -> "5y";
            default -> "5d";
        };
    }

    String mapSymbolToFeedTicker(String symbol) {
        String clean = symbol.trim().toUpperCase();
        if (clean.startsWith("BINANCE:")) {
            String pair = clean.substring("BINANCE:".length());
            if (pair.endsWith("USDT") || pair.endsWith("BUSD")) {
                return pair.substring(0, pair.length() - 4) + "-USD";
            }
            return pair + "-USD";
        }
        if ("XAU/USD".equals(clean) || "XAUUSD".equals(clean)) {
            return "GC=F";
        }
        if ("XAG/USD".equals(clean) || "XAGUSD".equals(clean)) {
            return "SI=F";
        }
        if ("WTI".equals(clean)) {
            return "CL=F";
        }
        if ("BRENT".equals(clean)) {
            return "BZ=F";
        }
        if ("OAT-10Y".equals(clean)) {
            return "IEGA.AS";
        }
        if ("BUND-10Y".equals(clean)) {
            return "EUNH.DE";
        }
        if ("US-10Y".equals(clean)) {
            return "ZN=F";
        }
        if (isForexPair(clean)) {
            return clean.replace("/", "") + "=X";
        }
        return clean;
    }

    private boolean isForexPair(String symbol) {
        if (symbol == null) return false;
        String clean = symbol.trim().toUpperCase();
        return clean.matches("^[A-Z]{3}/[A-Z]{3}$") && !"XAU/USD".equals(clean);
    }

    private String mapResolutionToInterval(String resolution) {
        if ("1".equals(resolution)) return "1m";
        if ("2".equals(resolution)) return "2m";
        if ("3".equals(resolution)) return "2m";
        if ("5".equals(resolution)) return "5m";
        if ("15".equals(resolution)) return "15m";
        if ("30".equals(resolution)) return "30m";
        if ("60".equals(resolution)) return "60m";
        if ("D".equalsIgnoreCase(resolution)) return "1d";
        if ("W".equalsIgnoreCase(resolution)) return "1wk";
        if ("M".equalsIgnoreCase(resolution)) return "1mo";
        return "15m";
    }
}

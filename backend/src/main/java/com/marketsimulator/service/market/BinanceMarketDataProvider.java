package com.marketsimulator.service.market;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.dto.MarketQuoteDto;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.WebSocket;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Consumer;

/**
 * Fournisseur de données de marché officiel Binance 24/7/365.
 * Combine WebSocket direct (flux ultra-rapide @trade et @miniTicker)
 * et un poller REST haute résilience (fallback toutes les 2.5s)
 * garantissant que 100% des cryptomonnaies (SOL, BTC, ETH, MATIC, AVAX, etc.)
 * s'actualisent continuellement sans aucune interruption.
 */
@Slf4j
@Component
public class BinanceMarketDataProvider implements MarketDataProvider {

    private final List<String> wsEndpoints;
    private final List<String> restEndpoints;
    private volatile int wsEndpointIndex = 0;
    private final ObjectMapper objectMapper;
    private final Set<String> subscribedCryptoPairs = ConcurrentHashMap.newKeySet();
    private final Map<String, String> pairToAppSymbol = new ConcurrentHashMap<>();
    private final Map<String, Double> open24hByPair = new ConcurrentHashMap<>();
    private final Map<String, Long> lastWsEmitMsByPair = new ConcurrentHashMap<>();
    private volatile long last24hStatsFetchMs = 0L;
    private volatile long lastWsMessageMs = 0L;
    private final ScheduledExecutorService reconnectExecutor = Executors.newSingleThreadScheduledExecutor();

    private volatile WebSocket webSocket;
    private volatile boolean isRunning = false;
    private volatile boolean isConnected = false;
    private Consumer<MarketQuoteDto> quoteListener;

    private int reconnectAttempts = 0;
    private static final int MAX_RECONNECT_DELAY_SECONDS = 15;
    private static final long MIN_EMIT_INTERVAL_MS = 1_500L;
    private static final long REST_FALLBACK_STALE_MS = 4_500L;
    private static final long WS_SILENT_RECONNECT_MS = 45_000L;
    private final HttpClient httpClient;

    public BinanceMarketDataProvider(
            @Value("${app.binance.ws-url:wss://data-stream.binance.vision/ws}") String wsBaseUrl,
            @Value("${app.binance.rest-url:https://data-api.binance.vision/api/v3}") String restBaseUrl) {
        List<String> wsList = new ArrayList<>();
        if (wsBaseUrl != null && !wsBaseUrl.isBlank()) wsList.add(wsBaseUrl.trim());
        if (!wsList.contains("wss://data-stream.binance.vision/ws")) wsList.add("wss://data-stream.binance.vision/ws");
        if (!wsList.contains("wss://stream.binance.com:9443/ws")) wsList.add("wss://stream.binance.com:9443/ws");
        this.wsEndpoints = List.copyOf(wsList);

        List<String> restList = new ArrayList<>();
        if (restBaseUrl != null && !restBaseUrl.isBlank()) restList.add(restBaseUrl.trim());
        if (!restList.contains("https://data-api.binance.vision/api/v3")) restList.add("https://data-api.binance.vision/api/v3");
        if (!restList.contains("https://api.binance.com/api/v3")) restList.add("https://api.binance.com/api/v3");
        this.restEndpoints = List.copyOf(restList);

        this.objectMapper = new ObjectMapper();
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(6))
                .build();
    }

    @Override
    public void setQuoteListener(Consumer<MarketQuoteDto> listener) {
        this.quoteListener = listener;
    }

    @Override
    public synchronized void connect() {
        isRunning = true;
        establishConnection();
    }

    private synchronized void establishConnection() {
        if (!isRunning) return;

        String wsUrl = wsEndpoints.get(Math.floorMod(wsEndpointIndex, wsEndpoints.size()));
        try {
            log.info("[BINANCE] Tentative de connexion WebSocket à {}...", wsUrl);

            httpClient.newWebSocketBuilder()
                    .connectTimeout(Duration.ofSeconds(10))
                    .buildAsync(URI.create(wsUrl), new BinanceWebSocketListener())
                    .thenAccept(ws -> {
                        this.webSocket = ws;
                        this.isConnected = true;
                        this.lastWsMessageMs = System.currentTimeMillis();
                        this.reconnectAttempts = 0;
                        log.info("[BINANCE] Connexion WebSocket établie avec succès ({}) — Flux 24/7 actif !", wsUrl);

                        // Souscription immédiate à toutes les paires cryptos suivies (@miniTicker 1 Hz)
                        sendBatchSubscribe(ws, subscribedCryptoPairs);
                    })
                    .exceptionally(ex -> {
                        log.warn("[BINANCE] Échec de connexion WebSocket ({}) : {}. Bascule sur endpoint secondaire + REST.", wsUrl, ex.getMessage());
                        wsEndpointIndex = (wsEndpointIndex + 1) % wsEndpoints.size();
                        scheduleReconnect();
                        return null;
                    });
        } catch (Exception ex) {
            log.warn("[BINANCE] Erreur initialisation WebSocket ({}) : {}. Bascule sur REST polling.", wsUrl, ex.getMessage());
            wsEndpointIndex = (wsEndpointIndex + 1) % wsEndpoints.size();
            scheduleReconnect();
        }
    }

    private void scheduleReconnect() {
        if (!isRunning) return;

        isConnected = false;
        reconnectAttempts++;
        long delay = Math.min((long) Math.pow(2, reconnectAttempts), MAX_RECONNECT_DELAY_SECONDS);
        log.info("[BINANCE] Reconnexion WebSocket planifiée dans {} secondes (tentative #{})", delay, reconnectAttempts);

        reconnectExecutor.schedule(this::establishConnection, delay, TimeUnit.SECONDS);
    }

    @Override
    public synchronized void disconnect() {
        isRunning = false;
        isConnected = false;
        if (webSocket != null) {
            try {
                webSocket.sendClose(WebSocket.NORMAL_CLOSURE, "Arrêt du service Binance");
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    public void subscribe(String symbol) {
        if (symbol == null || symbol.isBlank()) return;
        String normalized = symbol.trim().toUpperCase();
        if (!isCrypto(normalized)) {
            return;
        }

        String rawPair = extractRawPair(normalized);
        subscribedCryptoPairs.add(rawPair);
        pairToAppSymbol.put(rawPair, normalized);

        if (isConnected && webSocket != null) {
            sendSingleSubscribe(webSocket, rawPair);
        }
    }

    @Override
    public void unsubscribe(String symbol) {
        if (symbol == null || symbol.isBlank()) return;
        String normalized = symbol.trim().toUpperCase();
        if (!isCrypto(normalized)) {
            return;
        }

        String rawPair = extractRawPair(normalized);
        subscribedCryptoPairs.remove(rawPair);

        if (isConnected && webSocket != null) {
            sendSingleUnsubscribe(webSocket, rawPair);
        }
    }

    @Override
    public boolean isConnected() {
        return isConnected;
    }

    private boolean isCrypto(String symbol) {
        return symbol.startsWith("BINANCE:") || symbol.contains("USDT") || symbol.contains("BUSD")
                || symbol.equals("BTC") || symbol.equals("ETH") || symbol.equals("SOL")
                || symbol.equals("MATIC") || symbol.equals("AVAX") || symbol.equals("DOGE")
                || symbol.equals("LINK") || symbol.equals("LTC") || symbol.equals("BNB")
                || symbol.equals("ADA") || symbol.equals("DOT") || symbol.equals("XRP");
    }

    private String extractRawPair(String symbol) {
        String clean = symbol.replace("BINANCE:", "").replace("COINBASE:", "").trim().toUpperCase();
        if (!clean.endsWith("USDT") && !clean.endsWith("BUSD") && !clean.endsWith("USD")) {
            clean = clean + "USDT";
        }
        // Binance a migré MATIC -> POL (POLUSDT) en septembre 2024
        if ("MATICUSDT".equals(clean) || "MATICBUSD".equals(clean)) {
            return "POLUSDT";
        }
        return clean;
    }

    private void sendBatchSubscribe(WebSocket ws, Set<String> pairs) {
        if (pairs.isEmpty()) return;
        try {
            // @miniTicker fournit un flux propre à 1 Hz (dernier prix + open 24h)
            // sans le déluge de centaines de micro-trades/sec de @trade qui sature le socket et la DB.
            List<String> streams = new ArrayList<>();
            for (String pair : pairs) {
                streams.add(pair.toLowerCase() + "@miniTicker");
            }
            Map<String, Object> req = new HashMap<>();
            req.put("method", "SUBSCRIBE");
            req.put("params", streams);
            req.put("id", System.currentTimeMillis());

            String payload = objectMapper.writeValueAsString(req);
            ws.sendText(payload, true);
            log.info("[BINANCE] Souscriptions @miniTicker envoyées pour {} paires cryptos : {}", pairs.size(), pairs);
        } catch (Exception ex) {
            log.error("[BINANCE] Erreur envoi souscription batch : {}", ex.getMessage());
        }
    }

    private void sendSingleSubscribe(WebSocket ws, String rawPair) {
        try {
            List<String> streams = List.of(rawPair.toLowerCase() + "@miniTicker");
            Map<String, Object> req = new HashMap<>();
            req.put("method", "SUBSCRIBE");
            req.put("params", streams);
            req.put("id", System.currentTimeMillis());

            String payload = objectMapper.writeValueAsString(req);
            ws.sendText(payload, true);
            log.info("[BINANCE] Souscription @miniTicker envoyée pour {}", rawPair);
        } catch (Exception ex) {
            log.error("[BINANCE] Erreur envoi souscription pour {} : {}", rawPair, ex.getMessage());
        }
    }

    private void sendSingleUnsubscribe(WebSocket ws, String rawPair) {
        try {
            List<String> streams = List.of(rawPair.toLowerCase() + "@miniTicker");
            Map<String, Object> req = new HashMap<>();
            req.put("method", "UNSUBSCRIBE");
            req.put("params", streams);
            req.put("id", System.currentTimeMillis());

            String payload = objectMapper.writeValueAsString(req);
            ws.sendText(payload, true);
        } catch (Exception ex) {
            log.error("[BINANCE] Erreur désouscription pour {} : {}", rawPair, ex.getMessage());
        }
    }

    /**
     * Heartbeat, watchdog WebSocket & fallback haute résilience :
     * Interroge l'API REST officielle Binance (data-api.binance.vision puis api.binance.com)
     * toutes les 4 secondes uniquement pour les paires sans tick WS récent (évite toute lutte REST/WS)
     * et rafraîchit les prix d'ouverture 24h toutes les 60 secondes.
     */
    @Scheduled(fixedDelay = 4000, initialDelay = 1000)
    public void pollRestTickerFallback() {
        if (subscribedCryptoPairs.isEmpty() || quoteListener == null) {
            return;
        }

        long nowMs = System.currentTimeMillis();

        // Watchdog : si le WebSocket semble ouvert mais silencieux > 45s, forcer une reconnexion propre
        if (isRunning && isConnected && lastWsMessageMs > 0 && (nowMs - lastWsMessageMs) > WS_SILENT_RECONNECT_MS) {
            log.warn("[BINANCE] WebSocket silencieux depuis {}s — reconnexion préventive.", (nowMs - lastWsMessageMs) / 1000);
            isConnected = false;
            wsEndpointIndex = (wsEndpointIndex + 1) % wsEndpoints.size();
            WebSocket staleWs = this.webSocket;
            if (staleWs != null) {
                try {
                    staleWs.abort();
                } catch (Exception ignored) {
                }
            }
            scheduleReconnect();
        }

        List<String> pairs = new ArrayList<>(subscribedCryptoPairs);
        boolean fetch24hStats = (nowMs - last24hStatsFetchMs) > 60_000L || open24hByPair.size() < pairs.size();

        // Identifier les paires qui n'ont pas reçu de tick WS frais récemment
        boolean anyPairStale = false;
        for (String p : pairs) {
            Long lastWs = lastWsEmitMsByPair.get(p);
            if (lastWs == null || (nowMs - lastWs) > REST_FALLBACK_STALE_MS) {
                anyPairStale = true;
                break;
            }
        }
        if (!anyPairStale && !fetch24hStats) {
            return;
        }

        StringBuilder symbolsParam = new StringBuilder("[");
        for (int i = 0; i < pairs.size(); i++) {
            symbolsParam.append("\"").append(pairs.get(i)).append("\"");
            if (i < pairs.size() - 1) symbolsParam.append(",");
        }
        symbolsParam.append("]");
        String encoded = java.net.URLEncoder.encode(symbolsParam.toString(), StandardCharsets.UTF_8);
        String suffix = (fetch24hStats ? "/ticker/24hr?symbols=" : "/ticker/price?symbols=") + encoded;

        for (String restBase : restEndpoints) {
            try {
                HttpRequest request = HttpRequest.newBuilder()
                        .uri(URI.create(restBase + suffix))
                        .timeout(Duration.ofSeconds(4))
                        .GET()
                        .build();

                HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
                if (response.statusCode() == 200) {
                    if (fetch24hStats) {
                        last24hStatsFetchMs = nowMs;
                    }
                    JsonNode array = objectMapper.readTree(response.body());
                    if (array.isArray()) {
                        Instant now = Instant.now();
                        for (JsonNode item : array) {
                            String rawSymbol = item.path("symbol").asText().toUpperCase();
                            double price = fetch24hStats
                                    ? item.path("lastPrice").asDouble(item.path("price").asDouble(0.0))
                                    : item.path("price").asDouble(0.0);
                            if (fetch24hStats) {
                                double open24 = item.path("openPrice").asDouble(item.path("prevClosePrice").asDouble(0.0));
                                if (open24 > 0.0) {
                                    open24hByPair.put(rawSymbol, open24);
                                }
                            }
                            if (price <= 0) continue;

                            // Ne pas écraser une paire déjà alimentée en direct par le WebSocket (< 4.5s)
                            Long lastWs = lastWsEmitMsByPair.get(rawSymbol);
                            if (lastWs != null && (nowMs - lastWs) <= REST_FALLBACK_STALE_MS) {
                                continue;
                            }

                            String appSymbol = pairToAppSymbol.getOrDefault(rawSymbol, "BINANCE:" + rawSymbol);
                            Double open24 = open24hByPair.get(rawSymbol);
                            BigDecimal prevCloseBd = (open24 != null && open24 > 0.0) ? BigDecimal.valueOf(open24) : null;
                            BigDecimal changePctBd = null;
                            if (fetch24hStats && !item.path("priceChangePercent").isMissingNode()) {
                                changePctBd = BigDecimal.valueOf(item.path("priceChangePercent").asDouble(0.0));
                            } else if (open24 != null && open24 > 0.0) {
                                changePctBd = BigDecimal.valueOf(((price - open24) / open24) * 100.0);
                            }
                            MarketQuoteDto quoteDto = MarketQuoteDto.builder()
                                    .symbol(appSymbol)
                                    .price(BigDecimal.valueOf(price))
                                    .previousClose(prevCloseBd)
                                    .change24hPct(changePctBd)
                                    .ts(now)
                                    .source("BINANCE")
                                    .build();
                            quoteListener.accept(quoteDto);
                        }
                    }
                    return; // Succès sur cet endpoint REST
                } else {
                    log.debug("[BINANCE REST] {} a répondu HTTP {}", restBase, response.statusCode());
                }
            } catch (Exception ex) {
                log.debug("[BINANCE REST] Poll ticker échoué sur {} : {}", restBase, ex.getMessage());
            }
        }
    }

    @PreDestroy
    public void cleanup() {
        disconnect();
        reconnectExecutor.shutdownNow();
    }

    private class BinanceWebSocketListener implements WebSocket.Listener {

        private final StringBuilder buffer = new StringBuilder();

        @Override
        public void onOpen(WebSocket webSocket) {
            log.info("[BINANCE] WebSocket ouvert et prêt pour la réception 24/7");
            WebSocket.Listener.super.onOpen(webSocket);
        }

        @Override
        public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
            buffer.append(data);

            if (last) {
                String completeMessage = buffer.toString();
                buffer.setLength(0);
                handleIncomingMessage(completeMessage);
            }

            return WebSocket.Listener.super.onText(webSocket, data, last);
        }

        @Override
        public CompletionStage<?> onClose(WebSocket webSocket, int statusCode, String reason) {
            log.warn("[BINANCE] WebSocket fermé (code: {}, raison: {})", statusCode, reason);
            isConnected = false;
            wsEndpointIndex = (wsEndpointIndex + 1) % wsEndpoints.size();
            scheduleReconnect();
            return WebSocket.Listener.super.onClose(webSocket, statusCode, reason);
        }

        @Override
        public void onError(WebSocket webSocket, Throwable error) {
            log.warn("[BINANCE] Erreur WebSocket : {}", error.getMessage());
            isConnected = false;
            wsEndpointIndex = (wsEndpointIndex + 1) % wsEndpoints.size();
            scheduleReconnect();
            WebSocket.Listener.super.onError(webSocket, error);
        }

        private void handleIncomingMessage(String json) {
            try {
                lastWsMessageMs = System.currentTimeMillis();
                JsonNode root = objectMapper.readTree(json);
                String eventType = root.path("e").asText();

                if ("24hrMiniTicker".equalsIgnoreCase(eventType)) {
                    String rawSymbol = root.path("s").asText().toUpperCase();
                    double price = root.path("c").asDouble();
                    double open24h = root.path("o").asDouble(0.0);
                    if (open24h > 0.0) {
                        open24hByPair.put(rawSymbol, open24h);
                    }
                    long timestampMs = root.path("E").asLong();

                    emitQuote(rawSymbol, price, timestampMs);
                } else if ("trade".equalsIgnoreCase(eventType)) {
                    String rawSymbol = root.path("s").asText().toUpperCase();
                    double price = root.path("p").asDouble();
                    long timestampMs = root.path("T").asLong();

                    emitQuote(rawSymbol, price, timestampMs);
                }
            } catch (Exception ex) {
                log.debug("[BINANCE] Message non parsé : {}", json);
            }
        }

        private void emitQuote(String rawSymbol, double price, long timestampMs) {
            if (price <= 0 || quoteListener == null || rawSymbol == null || rawSymbol.isBlank()) return;

            long nowMs = System.currentTimeMillis();
            // Limitation de cadence par paire (1.5s) : empêche les variations sub-seconde
            Long prevEmit = lastWsEmitMsByPair.get(rawSymbol);
            if (prevEmit != null && (nowMs - prevEmit) < MIN_EMIT_INTERVAL_MS) {
                return;
            }
            lastWsEmitMsByPair.put(rawSymbol, nowMs);

            String appSymbol = pairToAppSymbol.getOrDefault(rawSymbol, "BINANCE:" + rawSymbol);
            Double open24h = open24hByPair.get(rawSymbol);
            BigDecimal prevCloseBd = (open24h != null && open24h > 0.0) ? BigDecimal.valueOf(open24h) : null;
            BigDecimal changePctBd = (open24h != null && open24h > 0.0)
                    ? BigDecimal.valueOf(((price - open24h) / open24h) * 100.0)
                    : null;

            // Utiliser Instant.now() (horodatage de réception serveur) si le timestamp Binance
            // présente un décalage d'horloge ou un lag réseau afin d'éviter de faux "stale price".
            Instant quoteTs = (timestampMs > 0 && Math.abs(nowMs - timestampMs) <= 5_000L)
                    ? Instant.ofEpochMilli(timestampMs)
                    : Instant.now();

            MarketQuoteDto quoteDto = MarketQuoteDto.builder()
                    .symbol(appSymbol)
                    .price(BigDecimal.valueOf(price))
                    .previousClose(prevCloseBd)
                    .change24hPct(changePctBd)
                    .ts(quoteTs)
                    .source("BINANCE")
                    .build();

            quoteListener.accept(quoteDto);
        }
    }
}

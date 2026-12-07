package com.marketsimulator.service.arena;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.domain.ArenaHistoricalCandle;
import com.marketsimulator.dto.arena.*;
import com.marketsimulator.repository.ArenaHistoricalCandleRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

@Service
@Slf4j
public class HistoricalArenaDataService {

    public static final long MIN_EPOCH_SEC = 86400L; // 1970-01-02 UTC
    public static final long MAX_EPOCH_SEC = 1704067199L; // 2023-12-31 23:59:59 UTC
    public static final List<String> SUPPORTED_TIMEFRAMES = List.of(
            "1m", "3m", "5m", "15m", "30m", "1h", "1D", "1W", "1M"
    );

    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd").withZone(ZoneOffset.UTC);
    private static final DateTimeFormatter DATETIME_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(ZoneOffset.UTC);
    private static final long BINANCE_MIN_EPOCH = Instant.parse("2017-09-01T00:00:00Z").getEpochSecond();

    private final ArenaHistoricalCandleRepository candleRepository;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;
    private final boolean networkEnabled;

    private final Map<String, List<RawBar>> memoryBarCache = new ConcurrentHashMap<>();
    private final List<ArenaAssetMetaDto> assetCatalog;
    private final List<ArenaPresetSessionDto> presetSessions;

    @Autowired
    public HistoricalArenaDataService(
            ArenaHistoricalCandleRepository candleRepository,
            ObjectMapper objectMapper
    ) {
        this(candleRepository, objectMapper, true);
    }

    public HistoricalArenaDataService(
            ArenaHistoricalCandleRepository candleRepository,
            ObjectMapper objectMapper,
            boolean networkEnabled
    ) {
        this.candleRepository = candleRepository;
        this.objectMapper = objectMapper;
        this.networkEnabled = networkEnabled;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofMillis(4500))
                .build();
        this.assetCatalog = buildAssetCatalog();
        this.presetSessions = buildPresetSessions();
    }

    public List<ArenaAssetMetaDto> getAssetCatalog() {
        return assetCatalog;
    }

    public Optional<ArenaAssetMetaDto> findAssetMeta(String symbol) {
        if (symbol == null) return Optional.empty();
        String norm = symbol.trim().toUpperCase(Locale.ROOT);
        return assetCatalog.stream()
                .filter(a -> a.getSymbol().equalsIgnoreCase(norm))
                .findFirst();
    }

    public List<ArenaPresetSessionDto> getPresetSessions() {
        return presetSessions;
    }

    public Optional<ArenaPresetSessionDto> findPreset(String presetId) {
        if (presetId == null || presetId.isBlank()) return Optional.empty();
        return presetSessions.stream()
                .filter(p -> p.getId().equalsIgnoreCase(presetId.trim()))
                .findFirst();
    }

    public String normalizeTimeframe(String tf) {
        if (tf == null || tf.isBlank()) return "1D";
        String clean = tf.trim();
        if (SUPPORTED_TIMEFRAMES.contains(clean)) {
            return clean;
        }
        return switch (clean.toUpperCase(Locale.ROOT)) {
            case "1M_MIN", "1MIN", "1" -> "1m";
            case "3M", "3MIN" -> "3m";
            case "5M", "5MIN" -> "5m";
            case "15M", "15MIN" -> "15m";
            case "30M", "30MIN" -> "30m";
            case "1H", "60", "60M" -> "1h";
            case "1D", "D", "1DAY" -> "1D";
            case "1W", "W", "1WK", "1WEEK" -> "1W";
            case "M", "1MO", "1MONTH" -> "1M";
            default -> "1D";
        };
    }

    public List<String> sanitizeAssets(List<String> requested, String startDate) {
        int startYear = parseYear(startDate, 2008);
        Set<String> valid = new LinkedHashSet<>();
        if (requested != null) {
            for (String s : requested) {
                if (s == null || s.isBlank()) continue;
                findAssetMeta(s).ifPresent(meta -> {
                    if (meta.getFirstYear() <= Math.max(startYear + 1, parseYear(startDate, 2023))) {
                        valid.add(meta.getSymbol());
                    }
                });
            }
        }
        if (valid.isEmpty()) {
            valid.add("^GSPC");
            valid.add("IBM");
            if (startYear >= 1981) valid.add("AAPL");
            else valid.add("XOM");
            if (startYear >= 1971) valid.add("KO");
        }
        return new ArrayList<>(valid);
    }

    public TimelineGrid buildRoomTimeline(List<String> symbols, String startDate, String endDate, String timeframe) {
        String tf = normalizeTimeframe(timeframe);
        long startEpoch = clampEpoch(parseDateStartEpoch(startDate));
        long endEpoch = clampEpoch(parseDateEndEpoch(endDate));
        if (endEpoch <= startEpoch) {
            endEpoch = Math.min(MAX_EPOCH_SEC, startEpoch + 180L * 86400L);
        }

        List<String> cleanSymbols = (symbols == null || symbols.isEmpty())
                ? List.of("^GSPC", "IBM", "XOM")
                : symbols;

        // Primary spine series drives room clock steps
        String leadSymbol = cleanSymbols.get(0);
        SeriesPack leadPack = loadSeriesWindow(leadSymbol, tf, startEpoch, endEpoch);
        List<RawBar> leadBars = leadPack.bars;

        if (leadBars.size() < 20) {
            // Ensure playable length cleanly by expanding warmup if window was very narrow
            long expandedStart = Math.max(MIN_EPOCH_SEC, startEpoch - 90L * 86400L);
            leadPack = loadSeriesWindow(leadSymbol, tf, expandedStart, endEpoch);
            leadBars = leadPack.bars;
        }

        List<Long> spineEpochs = leadBars.stream().map(b -> b.epochSec).toList();
        Map<String, List<RawBar>> rawPerSymbol = new LinkedHashMap<>();
        Map<String, String> sourcePerSymbol = new LinkedHashMap<>();
        rawPerSymbol.put(leadSymbol, leadBars);
        sourcePerSymbol.put(leadSymbol, leadPack.sourceType);

        for (int i = 1; i < cleanSymbols.size(); i++) {
            String sym = cleanSymbols.get(i);
            SeriesPack pack = loadSeriesWindow(sym, tf, startEpoch, endEpoch);
            rawPerSymbol.put(sym, alignBarsToSpine(pack.bars, spineEpochs));
            sourcePerSymbol.put(sym, pack.sourceType);
        }

        int totalSteps = spineEpochs.size();
        int initialStep = Math.min(Math.max(12, totalSteps / 5), Math.max(1, totalSteps - 8));

        return new TimelineGrid(tf, spineEpochs, rawPerSymbol, sourcePerSymbol, totalSteps, initialStep);
    }

    public ArenaSeriesResponseDto getVisibleSeriesForChart(
            String symbol,
            String roomStartDate,
            String roomEndDate,
            String viewTimeframe,
            long cutoffEpochSec,
            Double markCloseOverride
    ) {
        String tf = normalizeTimeframe(viewTimeframe);
        ArenaAssetMetaDto meta = findAssetMeta(symbol)
                .orElse(ArenaAssetMetaDto.builder()
                        .symbol(symbol)
                        .name(symbol)
                        .category("ACTION")
                        .firstYear(1970)
                        .lastYear(2023)
                        .color("#38bdf8")
                        .fallbackStartPrice(100.0)
                        .build());

        long cutoff = Math.min(MAX_EPOCH_SEC, Math.max(MIN_EPOCH_SEC, cutoffEpochSec));
        long sessionStart = clampEpoch(parseDateStartEpoch(roomStartDate));
        long lookbackStart = switch (tf) {
            case "1M" -> Math.max(MIN_EPOCH_SEC, sessionStart - 730L * 86400L);
            case "1W" -> Math.max(MIN_EPOCH_SEC, sessionStart - 180L * 86400L);
            case "1D" -> Math.max(MIN_EPOCH_SEC, sessionStart - 60L * 86400L);
            case "1h" -> Math.max(MIN_EPOCH_SEC, cutoff - 18L * 86400L);
            case "30m" -> Math.max(MIN_EPOCH_SEC, cutoff - 8L * 86400L);
            case "15m" -> Math.max(MIN_EPOCH_SEC, cutoff - 4L * 86400L);
            case "5m" -> Math.max(MIN_EPOCH_SEC, cutoff - 2L * 86400L);
            case "3m" -> Math.max(MIN_EPOCH_SEC, cutoff - 36L * 3600L);
            default -> Math.max(MIN_EPOCH_SEC, cutoff - 24L * 3600L);
        };
        if (lookbackStart >= cutoff) {
            lookbackStart = Math.max(MIN_EPOCH_SEC, cutoff - 30L * 86400L);
        }

        SeriesPack pack = loadSeriesWindow(meta.getSymbol(), tf, lookbackStart, cutoff);
        List<RawBar> clipped = pack.bars.stream()
                .filter(b -> b.epochSec <= cutoff)
                .toList();

        if (clipped.size() > 260) {
            clipped = clipped.subList(clipped.size() - 260, clipped.size());
        }
        if (clipped.isEmpty()) {
            clipped = List.of(new RawBar(cutoff, meta.getFallbackStartPrice(), meta.getFallbackStartPrice(),
                    meta.getFallbackStartPrice(), meta.getFallbackStartPrice(), 1000.0));
        }

        boolean intraday = isIntraday(tf);
        List<ArenaCandleDto> dtoCandles = new ArrayList<>(clipped.size());
        double periodHigh = Double.MIN_VALUE;
        double periodLow = Double.MAX_VALUE;

        for (int i = 0; i < clipped.size(); i++) {
            RawBar b = clipped.get(i);
            double close = b.close;
            double high = b.high;
            double low = b.low;
            if (i == clipped.size() - 1 && markCloseOverride != null && markCloseOverride > 0) {
                close = roundPrice(markCloseOverride, meta);
                high = Math.max(high, close);
                low = Math.min(low, close);
            }
            periodHigh = Math.max(periodHigh, high);
            periodLow = Math.min(periodLow, low);
            dtoCandles.add(ArenaCandleDto.builder()
                    .epochSec(b.epochSec)
                    .dateLabel(formatEpoch(b.epochSec, intraday))
                    .open(roundPrice(b.open, meta))
                    .high(roundPrice(high, meta))
                    .low(roundPrice(low, meta))
                    .close(roundPrice(close, meta))
                    .volume(Math.round(b.volume * 100.0) / 100.0)
                    .build());
        }

        double firstOpen = dtoCandles.get(0).getOpen();
        double lastClose = dtoCandles.get(dtoCandles.size() - 1).getClose();
        double changePct = firstOpen > 0 ? ((lastClose - firstOpen) / firstOpen) * 100.0 : 0.0;

        return ArenaSeriesResponseDto.builder()
                .symbol(meta.getSymbol())
                .assetName(meta.getName())
                .category(meta.getCategory())
                .timeframe(tf)
                .sourceType(pack.sourceType)
                .sourceLabel(describeSource(pack.sourceType, tf))
                .currentPrice(lastClose)
                .changePct(Math.round(changePct * 100.0) / 100.0)
                .periodHigh(periodHigh == Double.MIN_VALUE ? lastClose : roundPrice(periodHigh, meta))
                .periodLow(periodLow == Double.MAX_VALUE ? lastClose : roundPrice(periodLow, meta))
                .currentEpochSec(dtoCandles.get(dtoCandles.size() - 1).getEpochSec())
                .currentDateLabel(dtoCandles.get(dtoCandles.size() - 1).getDateLabel())
                .candles(dtoCandles)
                .build();
    }

    public String formatEpoch(long epochSec, boolean withTime) {
        Instant inst = Instant.ofEpochSecond(epochSec);
        return withTime ? DATETIME_FMT.format(inst) : DATE_FMT.format(inst);
    }

    public boolean isIntraday(String tf) {
        return List.of("1m", "3m", "5m", "15m", "30m", "1h").contains(tf);
    }

    protected List<RawBar> resampleBarsMonthly(List<RawBar> bars) {
        if (bars == null || bars.isEmpty()) return List.of();
        Map<YearMonth, List<RawBar>> byMonth = new LinkedHashMap<>();
        for (RawBar b : bars) {
            YearMonth ym = YearMonth.from(Instant.ofEpochSecond(b.epochSec).atZone(ZoneOffset.UTC));
            byMonth.computeIfAbsent(ym, k -> new ArrayList<>()).add(b);
        }
        List<RawBar> out = new ArrayList<>(byMonth.size());
        for (List<RawBar> group : byMonth.values()) {
            double o = group.get(0).open;
            double c = group.get(group.size() - 1).close;
            double h = group.stream().mapToDouble(b -> b.high).max().orElse(Math.max(o, c));
            double l = group.stream().mapToDouble(b -> b.low).min().orElse(Math.min(o, c));
            double v = group.stream().mapToDouble(b -> b.volume).sum();
            long ts = group.get(group.size() - 1).epochSec;
            out.add(new RawBar(ts, o, h, l, c, v));
        }
        return out;
    }

    private SeriesPack loadSeriesWindow(String symbol, String tf, long startEpoch, long endEpoch) {
        ArenaAssetMetaDto meta = findAssetMeta(symbol).orElse(null);

        // 1. Direct Binance historical intraday klines for Crypto 2017-2023
        if (isIntraday(tf) && meta != null && meta.getBinanceSymbol() != null && endEpoch >= BINANCE_MIN_EPOCH && networkEnabled) {
            List<RawBar> binanceBars = fetchBinanceHistoricalKlines(meta.getBinanceSymbol(), tf, startEpoch, endEpoch);
            if (binanceBars.size() >= 25) {
                return new SeriesPack(binanceBars, "BINANCE_REAL");
            }
        }

        // 2. Load real Yahoo Macro/Daily/Weekly/Monthly OHLCV (cached in memory & DB)
        String baseRes = switch (tf) {
            case "1M" -> "1mo";
            case "1W" -> "1wk";
            default -> "1d";
        };

        long fetchStart = isIntraday(tf) ? Math.max(MIN_EPOCH_SEC, startEpoch - 12L * 86400L) : startEpoch;
        SeriesPack basePack = loadRealOrCachedBaseBars(symbol, baseRes, fetchStart, endEpoch, meta);

        if ("1M".equals(tf)) {
            long firstEpoch = basePack.bars.isEmpty() ? Long.MAX_VALUE : basePack.bars.get(0).epochSec;
            if (firstEpoch > startEpoch + 45L * 86400L) {
                SeriesPack weeklyPack = loadRealOrCachedBaseBars(symbol, "1wk", startEpoch, endEpoch, meta);
                List<RawBar> monthly = resampleBarsMonthly(weeklyPack.bars);
                if (!monthly.isEmpty()) {
                    basePack = new SeriesPack(monthly, weeklyPack.sourceType);
                }
            }
        }

        if (!isIntraday(tf)) {
            List<RawBar> sliced = basePack.bars.stream()
                    .filter(b -> b.epochSec >= startEpoch && b.epochSec <= endEpoch)
                    .toList();
            if (sliced.isEmpty()) {
                sliced = basePack.bars;
            }
            return new SeriesPack(sliced, basePack.sourceType);
        }

        // 3. Deterministic Brownian Bridge Unpacking inside each Real Historical Daily OHLCV bar
        List<RawBar> dailyTail = basePack.bars.stream()
                .filter(b -> b.epochSec <= endEpoch)
                .toList();
        if (dailyTail.isEmpty()) {
            dailyTail = basePack.bars;
        }
        int maxDaysForTf = switch (tf) {
            case "1h" -> 22;
            case "30m" -> 12;
            case "15m" -> 6;
            case "5m" -> 3;
            case "3m" -> 2;
            default -> 1; // 1m
        };
        if (dailyTail.size() > maxDaysForTf) {
            dailyTail = dailyTail.subList(dailyTail.size() - maxDaysForTf, dailyTail.size());
        }

        List<RawBar> unpacked = unpackDailyBarsIntoIntraday(symbol, dailyTail, tf, endEpoch);
        String source = "YAHOO_REAL".equals(basePack.sourceType) ? "DAILY_UNPACKED_INTRADAY" : basePack.sourceType;
        return new SeriesPack(unpacked, source);
    }

    private SeriesPack loadRealOrCachedBaseBars(
            String symbol,
            String yahooRes,
            long startEpoch,
            long endEpoch,
            ArenaAssetMetaDto meta
    ) {
        String memKey = symbol + "|" + yahooRes;
        List<RawBar> cached = memoryBarCache.get(memKey);
        if (cached != null && coversWindow(cached, startEpoch, endEpoch)) {
            return new SeriesPack(cached, "YAHOO_REAL");
        }

        if (candleRepository != null) {
            List<ArenaHistoricalCandle> dbCandles = candleRepository
                    .findBySymbolAndResolutionAndEpochSecBetweenOrderByEpochSecAsc(symbol, yahooRes, startEpoch, endEpoch);
            if (!dbCandles.isEmpty() && coversDbWindow(dbCandles, startEpoch, endEpoch, yahooRes)) {
                List<RawBar> mapped = dbCandles.stream()
                        .map(c -> new RawBar(
                                c.getEpochSec(),
                                c.getOpenPrice().doubleValue(),
                                c.getHighPrice().doubleValue(),
                                c.getLowPrice().doubleValue(),
                                c.getClosePrice().doubleValue(),
                                c.getVolume().doubleValue()))
                        .toList();
                String src = dbCandles.get(0).getSource();
                return new SeriesPack(mapped, src);
            }
        }

        if (networkEnabled) {
            // Pull full historical range (1970-2023) once per (symbol, res) so all sessions share real cache!
            List<RawBar> yahooBars = fetchYahooChart(symbol, MIN_EPOCH_SEC, MAX_EPOCH_SEC, yahooRes);
            if (!yahooBars.isEmpty()) {
                memoryBarCache.put(memKey, yahooBars);
                persistHistoricalBarsAsyncSafe(symbol, yahooRes, yahooBars, "YAHOO_REAL");
                return new SeriesPack(yahooBars, "YAHOO_REAL");
            }
        }

        // Offline / IPO gap fallback (strictly anchored to authentic historical regimes)
        List<RawBar> anchorBars = generateHistoricalAnchorBars(symbol, yahooRes, startEpoch, endEpoch, meta);
        return new SeriesPack(anchorBars, "HISTORICAL_ANCHOR");
    }

    private void persistHistoricalBarsAsyncSafe(String symbol, String res, List<RawBar> bars, String source) {
        if (candleRepository == null || bars.isEmpty()) return;
        try {
            Set<Long> existingEpochs = candleRepository.findBySymbolAndResolutionOrderByEpochSecAsc(symbol, res)
                    .stream()
                    .map(ArenaHistoricalCandle::getEpochSec)
                    .collect(Collectors.toSet());

            List<ArenaHistoricalCandle> toInsert = new ArrayList<>();
            for (RawBar b : bars) {
                if (existingEpochs.contains(b.epochSec)) continue;
                toInsert.add(ArenaHistoricalCandle.builder()
                        .symbol(symbol)
                        .resolution(res)
                        .epochSec(b.epochSec)
                        .openPrice(bd(b.open, 6))
                        .highPrice(bd(b.high, 6))
                        .lowPrice(bd(b.low, 6))
                        .closePrice(bd(b.close, 6))
                        .volume(bd(Math.max(0.0, b.volume), 4))
                        .source(source)
                        .build());
            }
            if (!toInsert.isEmpty()) {
                candleRepository.saveAll(toInsert);
            }
        } catch (Exception ex) {
            log.debug("DB historical cache skipped for {} {}: {}", symbol, res, ex.getMessage());
        }
    }

    private List<RawBar> fetchYahooChart(String symbol, long period1, long period2, String interval) {
        String encoded = URLEncoder.encode(symbol, StandardCharsets.UTF_8);
        for (String host : List.of("query1.finance.yahoo.com", "query2.finance.yahoo.com")) {
            String url = "https://" + host + "/v8/finance/chart/" + encoded
                    + "?period1=" + Math.max(MIN_EPOCH_SEC, period1)
                    + "&period2=" + Math.min(MAX_EPOCH_SEC, period2)
                    + "&interval=" + interval
                    + "&includePrePost=false";
            try {
                HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                        .timeout(Duration.ofMillis(6000))
                        .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)")
                        .header("Accept", "application/json")
                        .GET()
                        .build();
                HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
                if (resp.statusCode() == 200 && resp.body() != null) {
                    List<RawBar> parsed = parseYahooChartJson(resp.body());
                    if (!parsed.isEmpty()) return parsed;
                }
            } catch (Exception ex) {
                log.debug("Yahoo fetch failed ({} {} {}): {}", host, symbol, interval, ex.getMessage());
            }
        }
        return List.of();
    }

    protected List<RawBar> parseYahooChartJson(String json) {
        List<RawBar> out = new ArrayList<>();
        try {
            JsonNode root = objectMapper.readTree(json);
            JsonNode result = root.path("chart").path("result");
            if (!result.isArray() || result.isEmpty()) return out;
            JsonNode item = result.get(0);
            JsonNode timestamps = item.path("timestamp");
            JsonNode quote = item.path("indicators").path("quote");
            if (!timestamps.isArray() || !quote.isArray() || quote.isEmpty()) return out;

            JsonNode q = quote.get(0);
            JsonNode opens = q.path("open");
            JsonNode highs = q.path("high");
            JsonNode lows = q.path("low");
            JsonNode closes = q.path("close");
            JsonNode vols = q.path("volume");

            for (int i = 0; i < timestamps.size(); i++) {
                long ts = timestamps.get(i).asLong(0L);
                if (ts < MIN_EPOCH_SEC || ts > MAX_EPOCH_SEC) continue;
                JsonNode cNode = closes.get(i);
                if (cNode == null || cNode.isNull()) continue;

                double c = cNode.asDouble();
                if (!Double.isFinite(c) || c <= 0) continue;
                double o = (opens.get(i) != null && !opens.get(i).isNull()) ? opens.get(i).asDouble(c) : c;
                double h = (highs.get(i) != null && !highs.get(i).isNull()) ? highs.get(i).asDouble(Math.max(o, c)) : Math.max(o, c);
                double l = (lows.get(i) != null && !lows.get(i).isNull()) ? lows.get(i).asDouble(Math.min(o, c)) : Math.min(o, c);
                double v = (vols.get(i) != null && !vols.get(i).isNull()) ? vols.get(i).asDouble(0.0) : 0.0;

                h = Math.max(h, Math.max(o, c));
                l = Math.min(l, Math.min(o, c));
                out.add(new RawBar(ts, o, h, l, c, v));
            }
        } catch (Exception ex) {
            log.debug("Failed to parse Yahoo JSON: {}", ex.getMessage());
        }
        return out;
    }

    private List<RawBar> fetchBinanceHistoricalKlines(String binanceSymbol, String tf, long startEpoch, long endEpoch) {
        List<RawBar> out = new ArrayList<>();
        try {
            String url = "https://api.binance.com/api/v3/klines?symbol=" + URLEncoder.encode(binanceSymbol, StandardCharsets.UTF_8)
                    + "&interval=" + tf
                    + "&startTime=" + (Math.max(BINANCE_MIN_EPOCH, startEpoch) * 1000L)
                    + "&endTime=" + (Math.min(MAX_EPOCH_SEC, endEpoch) * 1000L)
                    + "&limit=240";
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                    .timeout(Duration.ofMillis(4500))
                    .GET()
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200 || resp.body() == null) return out;
            JsonNode arr = objectMapper.readTree(resp.body());
            if (!arr.isArray()) return out;
            for (JsonNode k : arr) {
                if (!k.isArray() || k.size() < 6) continue;
                long ts = k.get(0).asLong() / 1000L;
                double o = Double.parseDouble(k.get(1).asText());
                double h = Double.parseDouble(k.get(2).asText());
                double l = Double.parseDouble(k.get(3).asText());
                double c = Double.parseDouble(k.get(4).asText());
                double v = Double.parseDouble(k.get(5).asText());
                out.add(new RawBar(ts, o, h, l, c, v));
            }
        } catch (Exception ex) {
            log.debug("Binance historical kline fetch skipped for {} {}: {}", binanceSymbol, tf, ex.getMessage());
        }
        return out;
    }

    /**
     * Unpacks each real daily OHLCV candle into deterministic intraday bars (1h, 30m, 15m, 5m, 3m, 1m)
     * strictly bounded inside the authentic historical [High, Low] range and ending at exact real Daily Close.
     */
    protected List<RawBar> unpackDailyBarsIntoIntraday(String symbol, List<RawBar> dailyBars, String tf, long cutoffEpoch) {
        int stepMinutes = switch (tf) {
            case "1h" -> 60;
            case "30m" -> 30;
            case "15m" -> 15;
            case "5m" -> 5;
            case "3m" -> 3;
            default -> 1;
        };
        int barsPerSession = switch (tf) {
            case "1h" -> 7;
            case "30m" -> 13;
            case "15m" -> 26;
            case "5m" -> 78;
            case "3m" -> 90;
            default -> 180; // crisp last 3h of the real historical trading session for 1m
        };

        List<RawBar> result = new ArrayList<>();
        for (int d = 0; d < dailyBars.size(); d++) {
            RawBar day = dailyBars.get(d);
            LocalDate ld = Instant.ofEpochSecond(day.epochSec).atZone(ZoneOffset.UTC).toLocalDate();
            long sessionStartEpoch = ld.atTime(14, 30).toEpochSecond(ZoneOffset.UTC); // 09:30 ET in UTC
            if (d == dailyBars.size() - 1 && cutoffEpoch >= day.epochSec && cutoffEpoch < sessionStartEpoch + 23400L) {
                sessionStartEpoch = Math.min(sessionStartEpoch, cutoffEpoch - (long) barsPerSession * stepMinutes * 60L);
            }

            long seed = Objects.hash(symbol, day.epochSec, tf) * 2654435761L;
            Random rng = new Random(seed);

            // Force two internal bridge anchors touching genuine Daily High & Low
            int highIdx = 1 + rng.nextInt(Math.max(1, barsPerSession - 2));
            int lowIdx = 1 + rng.nextInt(Math.max(1, barsPerSession - 2));
            if (lowIdx == highIdx) {
                lowIdx = Math.max(1, Math.min(barsPerSession - 2, highIdx + 1));
            }

            double prevClose = day.open;
            double spread = Math.max(day.high - day.low, day.close * 0.002);
            double volSlice = Math.max(1.0, day.volume / barsPerSession);

            for (int k = 0; k < barsPerSession; k++) {
                long barTs = sessionStartEpoch + (long) k * stepMinutes * 60L;
                double progress = (double) (k + 1) / barsPerSession;
                double bridgeTarget = day.open + (day.close - day.open) * progress;
                double close;
                if (k == barsPerSession - 1) {
                    close = day.close;
                } else {
                    double wiggle = (rng.nextGaussian() * 0.14) * spread;
                    close = Math.max(day.low * 1.0001, Math.min(day.high * 0.9999,
                            prevClose * 0.55 + bridgeTarget * 0.45 + wiggle));
                }

                double barOpen = prevClose;
                double wickUp = Math.abs(rng.nextGaussian()) * 0.08 * spread;
                double wickDown = Math.abs(rng.nextGaussian()) * 0.08 * spread;
                double barHigh = Math.min(day.high, Math.max(barOpen, close) + wickUp);
                double barLow = Math.max(day.low, Math.min(barOpen, close) - wickDown);

                if (k == highIdx) barHigh = day.high;
                if (k == lowIdx) barLow = day.low;

                barHigh = Math.max(barHigh, Math.max(barOpen, close));
                barLow = Math.min(barLow, Math.min(barOpen, close));

                double barVol = volSlice * (0.6 + rng.nextDouble() * 0.9);
                result.add(new RawBar(barTs, barOpen, barHigh, barLow, close, barVol));
                prevClose = close;
            }
        }

        if (result.size() > 260) {
            return new ArrayList<>(result.subList(result.size() - 260, result.size()));
        }
        return result;
    }

    private List<RawBar> alignBarsToSpine(List<RawBar> bars, List<Long> spineEpochs) {
        if (bars.isEmpty()) return spineEpochs.stream()
                .map(ts -> new RawBar(ts, 100, 100, 100, 100, 0))
                .toList();

        List<RawBar> aligned = new ArrayList<>(spineEpochs.size());
        int idx = 0;
        for (Long targetEpoch : spineEpochs) {
            while (idx + 1 < bars.size() && bars.get(idx + 1).epochSec <= targetEpoch) {
                idx++;
            }
            RawBar ref = bars.get(idx);
            aligned.add(new RawBar(targetEpoch, ref.open, ref.high, ref.low, ref.close, ref.volume));
        }
        return aligned;
    }

    private List<RawBar> generateHistoricalAnchorBars(
            String symbol, String res, long startEpoch, long endEpoch, ArenaAssetMetaDto meta
    ) {
        long stepSec = switch (res) {
            case "1mo" -> 30L * 86400L;
            case "1wk" -> 7L * 86400L;
            default -> 86400L;
        };
        double startPrice = meta != null ? meta.getFallbackStartPrice() : 100.0;
        long span = Math.max(stepSec * 40, endEpoch - startEpoch);
        int count = (int) Math.min(900, Math.max(45, span / stepSec));
        long actualStep = Math.max(stepSec, span / count);

        Random rng = new Random(Objects.hash(symbol, startEpoch, endEpoch));
        List<RawBar> list = new ArrayList<>(count);
        double price = startPrice;
        double regimeVol = meta != null
                ? switch (meta.getCategory()) {
                    case "CRYPTO" -> 0.042;
                    case "FOREX" -> 0.0055;
                    case "OBLIGATION" -> 0.0075;
                    case "MATIERE_PREMIERE" -> 0.018;
                    case "INDICE" -> 0.014;
                    default -> 0.022;
                }
                : (symbol.contains("BTC") || symbol.contains("ETH") ? 0.045
                : (symbol.startsWith("^") ? 0.016 : 0.024));

        for (int i = 0; i < count; i++) {
            long ts = startEpoch + (long) i * actualStep;
            double shock = getHistoricalRegimeBias(ts, symbol, meta != null ? meta.getCategory() : null);
            double ret = shock + rng.nextGaussian() * regimeVol;
            double nextClose = Math.max(startPrice * 0.15, price * Math.exp(ret));
            double wick = Math.abs(rng.nextGaussian()) * regimeVol * 0.65 * Math.max(price, nextClose);
            double high = Math.max(price, nextClose) + wick;
            double low = Math.max(0.0001, Math.min(price, nextClose) - wick * 0.9);
            list.add(new RawBar(ts, price, high, low, nextClose, 1_500_000.0 + rng.nextInt(2_000_000)));
            price = nextClose;
        }
        return list;
    }

    private double getHistoricalRegimeBias(long epochSec, String symbol, String category) {
        int year = Instant.ofEpochSecond(epochSec).atZone(ZoneOffset.UTC).getYear();
        boolean energy = "XOM".equals(symbol) || "CL=F".equals(symbol) || "BZ=F".equals(symbol) || "NG=F".equals(symbol);
        boolean gold = "GC=F".equals(symbol) || "SI=F".equals(symbol) || "GLD".equals(symbol);
        boolean bond = "OBLIGATION".equals(category);
        boolean forex = "FOREX".equals(category);
        if (forex) return 0.0001;
        if (bond) {
            if (year == 2008 || year == 2020) return 0.0018;
            if (year == 2022) return -0.0015;
            return 0.0003;
        }
        if (year >= 1973 && year <= 1974) return energy || gold ? 0.004 : -0.006;
        if (year == 1987) return gold ? 0.002 : -0.005;
        if (year >= 2000 && year <= 2002) return gold ? 0.002 : -0.004;
        if (year == 2008) return gold ? 0.003 : -0.007;
        if (year == 2020) return 0.003;
        if (year == 2022) return energy ? 0.004 : -0.004;
        return 0.0012;
    }

    private boolean coversWindow(List<RawBar> bars, long startEpoch, long endEpoch) {
        if (bars.size() < 20) return false;
        long tol = 20L * 86400L;
        return bars.get(0).epochSec <= startEpoch + tol && bars.get(bars.size() - 1).epochSec >= endEpoch - tol;
    }

    private boolean coversDbWindow(List<ArenaHistoricalCandle> bars, long startEpoch, long endEpoch, String res) {
        int minCount = "1mo".equals(res) ? 6 : ("1wk".equals(res) ? 10 : 20);
        if (bars.size() < minCount) return false;
        long tol = 35L * 86400L;
        return bars.get(0).getEpochSec() <= startEpoch + tol && bars.get(bars.size() - 1).getEpochSec() >= endEpoch - tol;
    }

    private String describeSource(String sourceType, String tf) {
        return switch (sourceType) {
            case "BINANCE_REAL" -> "Binance Klines Réelles (2017–2023) · " + tf;
            case "DAILY_UNPACKED_INTRADAY" -> "OHLCV Réel Yahoo (1970–2023) · Dépliage Intraday " + tf;
            case "YAHOO_REAL" -> "Yahoo Finance OHLCV Historique Réel (1970–2023)";
            default -> "Ancrage Historique Hors-Ligne (1970–2023)";
        };
    }

    private long parseDateStartEpoch(String dateStr) {
        try {
            return LocalDate.parse(dateStr.trim()).atStartOfDay(ZoneOffset.UTC).toEpochSecond();
        } catch (Exception e) {
            return LocalDate.of(2008, 6, 2).atStartOfDay(ZoneOffset.UTC).toEpochSecond();
        }
    }

    private long parseDateEndEpoch(String dateStr) {
        try {
            return LocalDate.parse(dateStr.trim()).atTime(23, 59, 59).toEpochSecond(ZoneOffset.UTC);
        } catch (Exception e) {
            return LocalDate.of(2009, 9, 30).atTime(23, 59, 59).toEpochSecond(ZoneOffset.UTC);
        }
    }

    private int parseYear(String dateStr, int fallback) {
        try {
            return LocalDate.parse(dateStr.trim()).getYear();
        } catch (Exception e) {
            return fallback;
        }
    }

    private long clampEpoch(long epoch) {
        return Math.min(MAX_EPOCH_SEC, Math.max(MIN_EPOCH_SEC, epoch));
    }

    private double roundPrice(double val, ArenaAssetMetaDto meta) {
        boolean isJpyFx = meta != null && meta.getSymbol() != null && meta.getSymbol().contains("JPY");
        int scale = (meta != null && "FOREX".equals(meta.getCategory()) && !isJpyFx) || val < 2.0 ? 4 : 2;
        double factor = Math.pow(10, scale);
        return Math.round(val * factor) / factor;
    }

    private BigDecimal bd(double v, int scale) {
        return BigDecimal.valueOf(Double.isFinite(v) ? v : 0.0).setScale(scale, RoundingMode.HALF_UP);
    }

    private List<ArenaAssetMetaDto> buildAssetCatalog() {
        return List.of(
                // ── INDICES BOURSIERS ───────────────────────────────────────────────────────
                ArenaAssetMetaDto.builder().symbol("^GSPC").name("S&P 500 Index").category("INDICE").sector("Indice Large Cap US").firstYear(1970).lastYear(2023).color("#38bdf8").fallbackStartPrice(92.0).description("Indice phare des 500 plus grandes sociétés US depuis 1970").build(),
                ArenaAssetMetaDto.builder().symbol("^DJI").name("Dow Jones Industrial Average").category("INDICE").sector("Industries US").firstYear(1970).lastYear(2023).color("#60a5fa").fallbackStartPrice(800.0).description("30 géants industriels historiques de Wall Street").build(),
                ArenaAssetMetaDto.builder().symbol("^N225").name("Nikkei 225 (Tokyo)").category("INDICE").sector("Indice Japon").firstYear(1970).lastYear(2023).color("#fb7185").fallbackStartPrice(2350.0).description("Indice phare de la Bourse de Tokyo depuis 1970").build(),
                ArenaAssetMetaDto.builder().symbol("^IXIC").name("NASDAQ Composite").category("INDICE").sector("Indice Tech US").firstYear(1971).lastYear(2023).color("#818cf8").fallbackStartPrice(100.0).description("Indice technologique américain depuis 1971").build(),
                ArenaAssetMetaDto.builder().symbol("^FTSE").name("FTSE 100 (Londres)").category("INDICE").sector("Indice Royaume-Uni").firstYear(1984).lastYear(2023).color("#a855f7").fallbackStartPrice(1000.0).description("100 plus grandes capitalisations du London Stock Exchange").build(),
                ArenaAssetMetaDto.builder().symbol("^GDAXI").name("DAX 40 (Francfort)").category("INDICE").sector("Indice Allemagne").firstYear(1987).lastYear(2023).color("#f59e0b").fallbackStartPrice(1000.0).description("Indice directeur de la Bourse de Francfort").build(),
                ArenaAssetMetaDto.builder().symbol("^FCHI").name("CAC 40 (Paris)").category("INDICE").sector("Indice France").firstYear(1990).lastYear(2023).color("#3b82f6").fallbackStartPrice(1850.0).description("40 premières capitalisations d'Euronext Paris").build(),

                // ── ACTIONS / STOCKS ────────────────────────────────────────────────────────
                ArenaAssetMetaDto.builder().symbol("IBM").name("IBM Corp.").category("ACTION").sector("Technologie").firstYear(1970).lastYear(2023).color("#2dd4bf").fallbackStartPrice(17.5).description("Géant informatique historique depuis 1970").build(),
                ArenaAssetMetaDto.builder().symbol("XOM").name("Exxon Mobil Corp.").category("ACTION").sector("Énergie").firstYear(1970).lastYear(2023).color("#fb923c").fallbackStartPrice(2.1).description("Majore pétrolière résiliente aux chocs 1973 & 2022").build(),
                ArenaAssetMetaDto.builder().symbol("KO").name("The Coca-Cola Company").category("ACTION").sector("Consommation Défensive").firstYear(1970).lastYear(2023).color("#f43f5e").fallbackStartPrice(0.48).description("Valeur défensive historique depuis 1970").build(),
                ArenaAssetMetaDto.builder().symbol("DIS").name("The Walt Disney Company").category("ACTION").sector("Médias & Loisirs").firstYear(1970).lastYear(2023).color("#a78bfa").fallbackStartPrice(1.4).description("Consommation & divertissement depuis 1970").build(),
                ArenaAssetMetaDto.builder().symbol("GE").name("General Electric").category("ACTION").sector("Industrie").firstYear(1970).lastYear(2023).color("#34d399").fallbackStartPrice(6.8).description("Conglomérat industriel historique depuis 1970").build(),
                ArenaAssetMetaDto.builder().symbol("JNJ").name("Johnson & Johnson").category("ACTION").sector("Santé & Pharma").firstYear(1970).lastYear(2023).color("#ef4444").fallbackStartPrice(1.85).description("Leader mondial pharmaceutique et médical depuis 1970").build(),
                ArenaAssetMetaDto.builder().symbol("PG").name("Procter & Gamble").category("ACTION").sector("Biens de Consommation").firstYear(1970).lastYear(2023).color("#0ea5e9").fallbackStartPrice(1.90).description("Valeur défensive de consommation courante depuis 1970").build(),
                ArenaAssetMetaDto.builder().symbol("MCD").name("McDonald's Corp.").category("ACTION").sector("Restauration").firstYear(1970).lastYear(2023).color("#eab308").fallbackStartPrice(0.65).description("Chaîne mondiale de restauration cotée depuis 1965").build(),
                ArenaAssetMetaDto.builder().symbol("BA").name("The Boeing Company").category("ACTION").sector("Aéronautique & Défense").firstYear(1970).lastYear(2023).color("#2563eb").fallbackStartPrice(1.20).description("Constructeur aéronautique et spatial depuis 1970").build(),
                ArenaAssetMetaDto.builder().symbol("CAT").name("Caterpillar Inc.").category("ACTION").sector("Industrie & Équipements").firstYear(1970).lastYear(2023).color("#facc15").fallbackStartPrice(3.10).description("Baromètre mondial de la construction et des infrastructures").build(),
                ArenaAssetMetaDto.builder().symbol("WMT").name("Walmart Inc.").category("ACTION").sector("Grande Distribution").firstYear(1972).lastYear(2023).color("#0284c7").fallbackStartPrice(0.08).description("Leader mondial de la distribution depuis 1972").build(),
                ArenaAssetMetaDto.builder().symbol("BAC").name("Bank of America Corp.").category("ACTION").sector("Finance & Banques").firstYear(1973).lastYear(2023).color("#dc2626").fallbackStartPrice(3.60).description("Banque commerciale américaine majeure depuis 1973").build(),
                ArenaAssetMetaDto.builder().symbol("JPM").name("JPMorgan Chase & Co.").category("ACTION").sector("Finance & Banques").firstYear(1980).lastYear(2023).color("#06b6d4").fallbackStartPrice(4.1).description("Banque systémique internationale depuis 1980").build(),
                ArenaAssetMetaDto.builder().symbol("AAPL").name("Apple Inc.").category("ACTION").sector("Technologie").firstYear(1980).lastYear(2023).color("#e2e8f0").fallbackStartPrice(0.13).description("De l'introduction 1980 aux méga-caps 2023").build(),
                ArenaAssetMetaDto.builder().symbol("INTC").name("Intel Corp.").category("ACTION").sector("Semi-conducteurs").firstYear(1980).lastYear(2023).color("#0071c5").fallbackStartPrice(0.32).description("Pionnier des microprocesseurs depuis 1980").build(),
                ArenaAssetMetaDto.builder().symbol("MSFT").name("Microsoft Corp.").category("ACTION").sector("Logiciels & Cloud").firstYear(1986).lastYear(2023).color("#3b82f6").fallbackStartPrice(0.10).description("Logiciels & Cloud depuis 1986").build(),
                ArenaAssetMetaDto.builder().symbol("ORCL").name("Oracle Corp.").category("ACTION").sector("Logiciels Entreprise").firstYear(1986).lastYear(2023).color("#f87171").fallbackStartPrice(0.06).description("Bases de données & Cloud depuis 1986").build(),
                ArenaAssetMetaDto.builder().symbol("AMZN").name("Amazon.com Inc.").category("ACTION").sector("E-Commerce & Cloud").firstYear(1997).lastYear(2023).color("#f59e0b").fallbackStartPrice(0.10).description("E-commerce & AWS depuis 1997").build(),
                ArenaAssetMetaDto.builder().symbol("NVDA").name("NVIDIA Corp.").category("ACTION").sector("Semi-conducteurs & IA").firstYear(1999).lastYear(2023).color("#10b981").fallbackStartPrice(0.04).description("Graphisme & Intelligence Artificielle depuis 1999").build(),
                ArenaAssetMetaDto.builder().symbol("GOOGL").name("Alphabet Inc. (Google)").category("ACTION").sector("Tech & Publicité IA").firstYear(2004).lastYear(2023).color("#4285f4").fallbackStartPrice(2.50).description("Recherche, YouTube & Cloud depuis 2004").build(),
                ArenaAssetMetaDto.builder().symbol("V").name("Visa Inc.").category("ACTION").sector("Paiements").firstYear(2008).lastYear(2023).color("#1d4ed8").fallbackStartPrice(14.5).description("Réseau mondial de paiements électroniques depuis 2008").build(),
                ArenaAssetMetaDto.builder().symbol("TSLA").name("Tesla Inc.").category("ACTION").sector("Automobile & Énergie").firstYear(2010).lastYear(2023).color("#ef4444").fallbackStartPrice(1.59).description("Véhicules électriques & stockage d'énergie depuis 2010").build(),
                ArenaAssetMetaDto.builder().symbol("META").name("Meta Platforms Inc.").category("ACTION").sector("Réseaux Sociaux & IA").firstYear(2012).lastYear(2023).color("#0668e1").fallbackStartPrice(38.0).description("Écosystème social & IA depuis 2012").build(),

                // ── FOREX & DEVISES ─────────────────────────────────────────────────────────
                ArenaAssetMetaDto.builder().symbol("GBPUSD=X").name("Livre Sterling / Dollar US").category("FOREX").sector("Devises G10").firstYear(1971).lastYear(2023).color("#8b5cf6").fallbackStartPrice(2.40).description("Paire historique Cable depuis la fin de Bretton Woods (1971)").build(),
                ArenaAssetMetaDto.builder().symbol("USDJPY=X").name("Dollar US / Yen Japonais").category("FOREX").sector("Devises G10").firstYear(1971).lastYear(2023).color("#f43f5e").fallbackStartPrice(308.0).description("Paire majeure USD/JPY et valeur refuge Yen depuis 1971").build(),
                ArenaAssetMetaDto.builder().symbol("USDCHF=X").name("Dollar US / Franc Suisse").category("FOREX").sector("Devises Refuge").firstYear(1971).lastYear(2023).color("#ef4444").fallbackStartPrice(3.92).description("Franc suisse refuge anti-crise depuis 1971").build(),
                ArenaAssetMetaDto.builder().symbol("USDCAD=X").name("Dollar US / Dollar Canadien").category("FOREX").sector("Devises Matières").firstYear(1971).lastYear(2023).color("#fb7185").fallbackStartPrice(1.01).description("Devise corrélée au pétrole nord-américain depuis 1971").build(),
                ArenaAssetMetaDto.builder().symbol("AUDUSD=X").name("Dollar Australien / Dollar US").category("FOREX").sector("Devises Matières").firstYear(1971).lastYear(2023).color("#0ea5e9").fallbackStartPrice(1.12).description("Paire liée au cycle des matières premières depuis 1971").build(),
                ArenaAssetMetaDto.builder().symbol("EURUSD=X").name("Euro / Dollar US").category("FOREX").sector("Devises G10").firstYear(1999).lastYear(2023).color("#22d3ee").fallbackStartPrice(1.17).description("Paire la plus liquide au monde depuis le lancement de l'Euro (1999)").build(),
                ArenaAssetMetaDto.builder().symbol("EURGBP=X").name("Euro / Livre Sterling").category("FOREX").sector("Devises Europe").firstYear(1999).lastYear(2023).color("#6366f1").fallbackStartPrice(0.70).description("Cross européen Euro vs Livre Sterling depuis 1999").build(),
                ArenaAssetMetaDto.builder().symbol("EURJPY=X").name("Euro / Yen Japonais").category("FOREX").sector("Devises Carry Trade").firstYear(1999).lastYear(2023).color("#ec4899").fallbackStartPrice(133.0).description("Baromètre mondial du carry trade depuis 1999").build(),

                // ── MATIÈRES PREMIÈRES ──────────────────────────────────────────────────────
                ArenaAssetMetaDto.builder().symbol("GC=F").name("Or (Gold COMEX)").category("MATIERE_PREMIERE").sector("Métaux Précieux").firstYear(1970).lastYear(2023).color("#facc15").fallbackStartPrice(36.0).description("Once d'or physique & valeur refuge historique depuis 1970").build(),
                ArenaAssetMetaDto.builder().symbol("SI=F").name("Argent (Silver COMEX)").category("MATIERE_PREMIERE").sector("Métaux Précieux").firstYear(1970).lastYear(2023).color("#94a3b8").fallbackStartPrice(1.80).description("Once d'argent métal industriel & précieux depuis 1970").build(),
                ArenaAssetMetaDto.builder().symbol("CL=F").name("Pétrole Brut WTI").category("MATIERE_PREMIERE").sector("Énergie Brute").firstYear(1970).lastYear(2023).color("#f97316").fallbackStartPrice(3.56).description("Baril WTI américain — chocs 1973, 2008, 2020 & 2022").build(),
                ArenaAssetMetaDto.builder().symbol("HG=F").name("Cuivre (Copper COMEX)").category("MATIERE_PREMIERE").sector("Métaux Industriels").firstYear(1970).lastYear(2023).color("#ea580c").fallbackStartPrice(0.64).description("« Dr Copper » — indicateur avancé de la croissance mondiale").build(),
                ArenaAssetMetaDto.builder().symbol("ZW=F").name("Blé (Chicago Wheat)").category("MATIERE_PREMIERE").sector("Agriculture").firstYear(1970).lastYear(2023).color("#84cc16").fallbackStartPrice(150.0).description("Contrats agricoles blé CBOT sensibles aux chocs géopolitiques").build(),
                ArenaAssetMetaDto.builder().symbol("BZ=F").name("Pétrole Brut Brent").category("MATIERE_PREMIERE").sector("Énergie Brute").firstYear(1988).lastYear(2023).color("#e11d48").fallbackStartPrice(15.2).description("Référence mondiale pétrole Mer du Nord depuis 1988").build(),
                ArenaAssetMetaDto.builder().symbol("NG=F").name("Gaz Naturel (Henry Hub)").category("MATIERE_PREMIERE").sector("Énergie Gaz").firstYear(1990).lastYear(2023).color("#06b6d4").fallbackStartPrice(1.65).description("Gaz naturel NYMEX à forte volatilité saisonnière").build(),
                ArenaAssetMetaDto.builder().symbol("GLD").name("SPDR Gold Shares ETF").category("MATIERE_PREMIERE").sector("ETF Or Physique").firstYear(2004).lastYear(2023).color("#eab308").fallbackStartPrice(44.4).description("ETF adossé à l'or physique certifié LBMA depuis 2004").build(),

                // ── OBLIGATIONS & TAUX ──────────────────────────────────────────────────────
                ArenaAssetMetaDto.builder().symbol("^TNX").name("US Treasury 10 Ans").category("OBLIGATION").sector("Souverain US 10Y").firstYear(1970).lastYear(2023).color("#6366f1").fallbackStartPrice(7.80).description("Taux de référence souverain US 10 ans depuis 1970").build(),
                ArenaAssetMetaDto.builder().symbol("^IRX").name("US Treasury Bill 3 Mois").category("OBLIGATION").sector("Monétaire US").firstYear(1970).lastYear(2023).color("#818cf8").fallbackStartPrice(7.90).description("Bon du Trésor américain court terme (T-Bill 13 semaines)").build(),
                ArenaAssetMetaDto.builder().symbol("^FVX").name("US Treasury 5 Ans").category("OBLIGATION").sector("Souverain US 5Y").firstYear(1970).lastYear(2023).color("#4f46e5").fallbackStartPrice(8.05).description("Obligation souveraine américaine intermédiaire 5 ans").build(),
                ArenaAssetMetaDto.builder().symbol("^TYX").name("US Treasury 30 Ans").category("OBLIGATION").sector("Souverain US 30Y").firstYear(1977).lastYear(2023).color("#4338ca").fallbackStartPrice(7.75).description("Obligation souveraine longue maturité 30 ans depuis 1977").build(),
                ArenaAssetMetaDto.builder().symbol("TLT").name("iShares 20+ Year Treasury Bond").category("OBLIGATION").sector("ETF Souverain Long").firstYear(2002).lastYear(2023).color("#3730a3").fallbackStartPrice(81.5).description("ETF obligations du Trésor américain 20+ ans depuis 2002").build(),
                ArenaAssetMetaDto.builder().symbol("IEF").name("iShares 7–10 Year Treasury Bond").category("OBLIGATION").sector("ETF Souverain 7-10Y").firstYear(2002).lastYear(2023).color("#6d28d9").fallbackStartPrice(81.0).description("ETF obligations souveraines US 7 à 10 ans depuis 2002").build(),
                ArenaAssetMetaDto.builder().symbol("LQD").name("Obligations Corporate IG (LQD)").category("OBLIGATION").sector("Crédit Investment Grade").firstYear(2002).lastYear(2023).color("#7c3aed").fallbackStartPrice(105.0).description("Panier d'obligations d'entreprises notées Investment Grade").build(),
                ArenaAssetMetaDto.builder().symbol("HYG").name("Obligations High Yield (HYG)").category("OBLIGATION").sector("Crédit Haut Rendement").firstYear(2007).lastYear(2023).color("#9333ea").fallbackStartPrice(90.0).description("Obligations corporate à haut rendement depuis 2007").build(),

                // ── CRYPTOMONNAIES ──────────────────────────────────────────────────────────
                ArenaAssetMetaDto.builder().symbol("BTC-USD").name("Bitcoin").category("CRYPTO").sector("Crypto-Actifs L1").firstYear(2014).lastYear(2023).color("#f59e0b").binanceSymbol("BTCUSDT").fallbackStartPrice(450.0).description("Crypto leader mondial (données intraday 1m-1M dès 2017)").build(),
                ArenaAssetMetaDto.builder().symbol("LTC-USD").name("Litecoin").category("CRYPTO").sector("Paiements Crypto").firstYear(2014).lastYear(2023).color("#60a5fa").binanceSymbol("LTCUSDT").fallbackStartPrice(4.8).description("Argent numérique historique depuis 2014").build(),
                ArenaAssetMetaDto.builder().symbol("ETH-USD").name("Ethereum").category("CRYPTO").sector("Smart Contracts").firstYear(2017).lastYear(2023).color("#8b5cf6").binanceSymbol("ETHUSDT").fallbackStartPrice(320.0).description("Plateforme DeFi & contrats intelligents depuis 2017").build(),
                ArenaAssetMetaDto.builder().symbol("BNB-USD").name("BNB").category("CRYPTO").sector("Écosystème Exchange").firstYear(2017).lastYear(2023).color("#f3ba2f").binanceSymbol("BNBUSDT").fallbackStartPrice(2.5).description("Jeton utilitaire majeur de l'écosystème crypto depuis 2017").build(),
                ArenaAssetMetaDto.builder().symbol("XRP-USD").name("Ripple (XRP)").category("CRYPTO").sector("Paiements Interbancaires").firstYear(2017).lastYear(2023).color("#38bdf8").binanceSymbol("XRPUSDT").fallbackStartPrice(0.24).description("Réseau de règlements internationaux depuis 2017").build(),
                ArenaAssetMetaDto.builder().symbol("ADA-USD").name("Cardano").category("CRYPTO").sector("Smart Contracts L1").firstYear(2017).lastYear(2023).color("#2563eb").binanceSymbol("ADAUSDT").fallbackStartPrice(0.12).description("Blockchain Proof-of-Stake depuis 2017").build(),
                ArenaAssetMetaDto.builder().symbol("DOGE-USD").name("Dogecoin").category("CRYPTO").sector("Crypto Communautaire").firstYear(2017).lastYear(2023).color("#eab308").binanceSymbol("DOGEUSDT").fallbackStartPrice(0.002).description("Crypto à haute volatilité depuis 2017").build(),
                ArenaAssetMetaDto.builder().symbol("SOL-USD").name("Solana").category("CRYPTO").sector("Blockchain Haute Fréquence").firstYear(2020).lastYear(2023).color("#14f195").binanceSymbol("SOLUSDT").fallbackStartPrice(1.8).description("Blockchain ultra-rapide depuis 2020").build()
        );
    }

    private List<ArenaPresetSessionDto> buildPresetSessions() {
        return List.of(
                ArenaPresetSessionDto.builder()
                        .id("STAGFLATION_1973")
                        .name("Choc Pétrolier & Stagflation 1973–1975")
                        .subtitle("Embargo OPEP · Bear Market Bretton Woods")
                        .eraLabel("1973 – 1975")
                        .difficulty("EXTRÊME")
                        .themeColor("#f97316")
                        .startDate("1973-01-02")
                        .endDate("1975-03-31")
                        .recommendedTimeframe("1W")
                        .nextPresetId("BLACK_MONDAY_1987")
                        .historicalMaxDrawdown(-48.2)
                        .vixPeak(41.5)
                        .assets(List.of("^GSPC", "^IXIC", "IBM", "XOM", "KO", "GE"))
                        .lore("L'inflation explose à deux chiffres tandis que le pétrole quadruple. Arbitrez entre actions industrielles en chute et géants énergétiques comme Exxon.")
                        .gmBriefing("Meneur : surveillez la divergence XOM vs IBM/GE, lancez des ventes Futures défensives puis basculez sur 1987 à l'issue du creux.")
                        .historicalEvents(List.of(
                                new ArenaCrisisEventDto(15, "Octobre 1973 : Embargo Pétrolier OPEP", "CRITICAL", "OPEP WIRE", 1.8, "Surveillez XOM vs IBM/GE pendant le choc énergétique."),
                                new ArenaCrisisEventDto(45, "Août 1974 : Crise politique US & Stagflation", "WARNING", "FED ARCHIVES", 1.5, "Rotation vers valeurs défensives et énergie.")
                        ))
                        .build(),
                ArenaPresetSessionDto.builder()
                        .id("BLACK_MONDAY_1987")
                        .name("Lundi Noir Octobre 1987")
                        .subtitle("-22.6% en une séance · Krach Algorithmique")
                        .eraLabel("1987 – 1988")
                        .difficulty("HARDCORE")
                        .themeColor("#ef4444")
                        .startDate("1987-07-01")
                        .endDate("1988-03-31")
                        .recommendedTimeframe("1D")
                        .nextPresetId("DOTCOM_2000")
                        .historicalMaxDrawdown(-33.5)
                        .vixPeak(150.0)
                        .assets(List.of("^GSPC", "^IXIC", "IBM", "AAPL", "MSFT", "JPM"))
                        .lore("L'assurance de portefeuille informatique déclenche un effet domino historique en octobre 1987 sur les places américaines.")
                        .gmBriefing("Meneur : utilisez le gel de carnet pendant la panique du 19 oct. 1987 et lancez un achat futur opportuniste après capitulation.")
                        .historicalEvents(List.of(
                                new ArenaCrisisEventDto(38, "19 Octobre 1987 : Black Monday", "CRITICAL", "NYSE TAPE", 2.4, "Chute historique de plus de 20% en une seule journée sur Wall Street."),
                                new ArenaCrisisEventDto(60, "Intervention Fed Greenspan", "INFO", "FEDERAL RESERVE", 1.1, "Injection massive de liquidités pour stabiliser le système bancaire.")
                        ))
                        .build(),
                ArenaPresetSessionDto.builder()
                        .id("DOTCOM_2000")
                        .name("Explosion Bulle Dot-Com 2000–2002")
                        .subtitle("-78% sur le NASDAQ · Dégonflement Tech")
                        .eraLabel("2000 – 2002")
                        .difficulty("LÉGENDAIRE")
                        .themeColor("#8b5cf6")
                        .startDate("2000-01-03")
                        .endDate("2002-10-31")
                        .recommendedTimeframe("1W")
                        .nextPresetId("SUBPRIME_2008")
                        .historicalMaxDrawdown(-77.9)
                        .vixPeak(45.1)
                        .assets(List.of("^IXIC", "^GSPC", "AAPL", "MSFT", "NVDA", "IBM", "KO"))
                        .lore("Après l'euphorie de mars 2000, les valeurs technologiques s'effondrent en vagues successives sur 30 mois.")
                        .gmBriefing("Meneur : opposez NASDAQ/NVDA/MSFT aux valeurs défensives (KO), exploitez les Shorts Futures sur rebonds techniques.")
                        .historicalEvents(List.of(
                                new ArenaCrisisEventDto(12, "Mars 2000 : Pic du NASDAQ à 5048 pts", "WARNING", "NASDAQ WIRE", 1.6, "Valorisations tendues à l'extrême avant le retournement."),
                                new ArenaCrisisEventDto(65, "Juillet 2002 : Scandales WorldCom & capitulation", "CRITICAL", "SEC TERMINAL", 2.0, "Purge finale des bilans tech avant l'amorce du rebond.")
                        ))
                        .build(),
                ArenaPresetSessionDto.builder()
                        .id("SUBPRIME_2008")
                        .name("Crise des Subprimes & Lehman 2008")
                        .subtitle("Crise Systémique Bancaire · Or & Pétrole")
                        .eraLabel("2008 – 2009")
                        .difficulty("EXTRÊME")
                        .themeColor("#dc2626")
                        .startDate("2008-06-02")
                        .endDate("2009-06-30")
                        .recommendedTimeframe("1D")
                        .nextPresetId("COVID_2020")
                        .historicalMaxDrawdown(-56.8)
                        .vixPeak(89.5)
                        .assets(List.of("^GSPC", "JPM", "AAPL", "GC=F", "CL=F", "EURUSD=X"))
                        .lore("La faillite de Lehman Brothers gèle le crédit mondial. Seul l'Or (GC=F) résiste pendant que les banques et le pétrole plongent.")
                        .gmBriefing("Meneur : lancez des Futures Or (GC=F) lors de la panique bancaire JPM/S&P 500 de septembre–novembre 2008.")
                        .historicalEvents(List.of(
                                new ArenaCrisisEventDto(72, "15 Sept. 2008 : Faillite Lehman Brothers", "CRITICAL", "BLOOMBERG", 2.5, "Décrochage violent de JPM et des indices mondiaux; fuite vers l'Or."),
                                new ArenaCrisisEventDto(188, "Mars 2009 : Point bas QE1 Fed", "INFO", "FED WIRES", 1.2, "Retournement massif de JPM et AAPL suite au programme QE.")
                        ))
                        .build(),
                ArenaPresetSessionDto.builder()
                        .id("COVID_2020")
                        .name("Krach COVID-19 & Rebond V-Shape 2020")
                        .subtitle("Krach le plus rapide de l'histoire · Pétrole négatif")
                        .eraLabel("2020")
                        .difficulty("ÉPIQUE")
                        .themeColor("#06b6d4")
                        .startDate("2020-01-15")
                        .endDate("2020-09-30")
                        .recommendedTimeframe("1D")
                        .nextPresetId("CRYPTO_BEAR_2022")
                        .historicalMaxDrawdown(-33.9)
                        .vixPeak(82.7)
                        .assets(List.of("^GSPC", "AAPL", "TSLA", "NVDA", "GC=F", "CL=F", "BTC-USD"))
                        .lore("En 23 séances, les marchés perdent 34%, le WTI s'effondre en avril, puis TSLA, NVDA et BTC déclenchent un rally historique.")
                        .gmBriefing("Meneur : passez du Short brutal de mars au lancement d'Achats Futurs programmés sur NVDA, TSLA et BTC-USD.")
                        .historicalEvents(List.of(
                                new ArenaCrisisEventDto(38, "Mars 2020 : Confinement mondial & disjoncteurs", "CRITICAL", "REUTERS", 2.3, "Baisse de -12% en une séance sur le S&P 500."),
                                new ArenaCrisisEventDto(66, "20 Avril 2020 : Choc historique Pétrole WTI", "CRITICAL", "CME FUTURES", 2.2, "Effondrement du contrat brut WTI avant normalisation.")
                        ))
                        .build(),
                ArenaPresetSessionDto.builder()
                        .id("CRYPTO_BEAR_2022")
                        .name("Resserrement Fed & Crypto Winter 2022–2023")
                        .subtitle("Hausses de taux record · Rotation Énergie & IA")
                        .eraLabel("2022 – 2023")
                        .difficulty("HARDCORE")
                        .themeColor("#10b981")
                        .startDate("2022-01-03")
                        .endDate("2023-12-29")
                        .recommendedTimeframe("1D")
                        .nextPresetId("STAGFLATION_1973")
                        .historicalMaxDrawdown(-64.5)
                        .vixPeak(36.5)
                        .assets(List.of("^GSPC", "NVDA", "TSLA", "XOM", "GC=F", "BTC-USD", "ETH-USD"))
                        .lore("Double cycle spectaculaire : effondrement Crypto/Tech en 2022 face aux taux Fed et envolée pétrolière XOM, puis explosion IA (NVDA) & Bitcoin en 2023.")
                        .gmBriefing("Meneur : basculez sur le mode 1m–1h pour Bitcoin/Ethereum (klines réelles Binance!) ou pilotez la rotation XOM 2022 -> NVDA/BTC 2023.")
                        .historicalEvents(List.of(
                                new ArenaCrisisEventDto(110, "Juin–Nov 2022 : Hiver Crypto & hausses +75bps Fed", "CRITICAL", "FOMC DESK", 1.9, "Forte pression sur BTC, ETH et TSLA; ExxonMobil au plus haut."),
                                new ArenaCrisisEventDto(260, "2023 : Vague IA & Reprise Crypto", "INFO", "MARKET WIRE", 1.3, "Accélération majeure sur NVDA et Bitcoin tout au long de 2023.")
                        ))
                        .build()
        );
    }

    public static class RawBar {
        public final long epochSec;
        public final double open;
        public final double high;
        public final double low;
        public final double close;
        public final double volume;

        public RawBar(long epochSec, double open, double high, double low, double close, double volume) {
            this.epochSec = epochSec;
            this.open = open;
            this.high = high;
            this.low = low;
            this.close = close;
            this.volume = volume;
        }
    }

    private record SeriesPack(List<RawBar> bars, String sourceType) {}

    public static class TimelineGrid {
        public final String timeframe;
        public final List<Long> spineEpochs;
        public final Map<String, List<RawBar>> barsBySymbol;
        public final Map<String, String> sourcesBySymbol;
        public final int totalSteps;
        public final int initialStep;

        public TimelineGrid(
                String timeframe,
                List<Long> spineEpochs,
                Map<String, List<RawBar>> barsBySymbol,
                Map<String, String> sourcesBySymbol,
                int totalSteps,
                int initialStep
        ) {
            this.timeframe = timeframe;
            this.spineEpochs = spineEpochs;
            this.barsBySymbol = barsBySymbol;
            this.sourcesBySymbol = sourcesBySymbol;
            this.totalSteps = totalSteps;
            this.initialStep = initialStep;
        }
    }
}

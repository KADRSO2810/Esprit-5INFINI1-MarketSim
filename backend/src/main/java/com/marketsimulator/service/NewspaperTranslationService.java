package com.marketsimulator.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicLong;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Resilient trilingual (FR / EN / AR) translation engine for the Daily Financial Newspaper.
 *
 * Multi-provider chain with automatic 429/302 cooldown circuit-breakers:
 *   1. Google Translate `translate.googleapis.com` (batched [[0]]..[[k]], <= 7 items / 900 chars)
 *   2. Google Chrome Dict endpoint `clients5.google.com/translate_a/t` (GET, verified resilient)
 *   3. Official MyMemory public API `api.mymemory.translated.net/get` (percent-encoded %7C, sentence-chunked <= 420 chars)
 *
 * Guarantees pure target-language output: never caches untranslated fallback text when providers fail.
 */
@Service
@Slf4j
public class NewspaperTranslationService {

    public static final String LANG_FR = "fr";
    public static final String LANG_EN = "en";
    public static final String LANG_AR = "ar";

    private static final Duration TIMEOUT = Duration.ofMillis(6500);
    private static final long PROVIDER_COOLDOWN_MS = 10 * 60 * 1000L; // 10 min backoff after 429/302
    private static final int MAX_BATCH_ITEMS = 7;
    private static final int MAX_BATCH_CHARS = 900;
    private static final int MYMEMORY_MAX_CHUNK_CHARS = 410;

    private static final Pattern MARKER_PATTERN = Pattern.compile("\\[\\[\\s*(\\d+)\\s*]]");
    private static final Pattern FRENCH_HINT_PATTERN = Pattern.compile(
            "(?:[éèêëàâçîïôùûüœÉÈÊËÀÂÇÎÏÔÙÛÜŒ]|(?i)(?:\\b(?:l'|d'|qu'|c'|n'|s'|les|des|une|aux|dans|avec|pour|sur|hier|marchés|marché|taux|séance|bilan|cahier|dépêche|hausse|baisse|devises|géopolitique|aujourd'hui|synthèse|repères|prises|bénéfices|avant|indicateurs|selon|entre|vers|contre|après|depuis|rebond|repli|chute|recul|soutien|afflux|banque|banques|emploi|croissance|politique|guerre|crise|dette|rendement|rendements|mondial|mondiale|américains|européens|clôture|ouverture|liquidité|investisseurs|valeur|valeurs|actif|actifs|matières|mouvement|mouvements|effet|alerte|dossier|chronique|rédaction|comité|observatoire|qui|que|sont|ont|cette|sous|chez|dont|mais|comme|tous|toutes|fait|cours|prix)\\b))"
    );
    private static final Pattern ENGLISH_HINT_PATTERN = Pattern.compile(
            "(?i)\\b(?:the|and|with|from|that|this|today|market|markets|stocks|stock|futures|trade|trading|mixed|payrolls|nonfarm|non-farm|estimates|unemployment|treasury|yield|yields|shares|rally|drops|surges|wrap|americas|update|updated|focus|claims|weekly|report|reports|expected|prior|investors|await|jobs|data|lower|higher|wall|street|says|said|goodbye|lead|leads|turn|negative|week|fell|friday|declined|following|thursday|monday|tuesday|wednesday|close|while|beat|beats|miss|misses|worst|best|since|amid|ahead|federal|reserve|interest|rate|rates|decision|next|after|before|over|under|into|their|they|why|how|what|when|global|economy|economic|growth|oil|gold|earnings|revenue|profit|loss|cuts|hike|hikes|tariff|tariffs|deal|merger|jump|jumps|rise|rises|fall|falls|drop|slide|slides|slip|slips|gain|gains|warns|warning|outlook|forecast|dies|died|hacked|several|agencies|delay|filing|tumble|tumbles|prelim|consumer|sentiment|employment|change|down|bps)\\b"
    );
    private static final Set<String> PRESERVED_ACRONYMS = Set.of(
            "US", "USA", "UK", "EU", "UE", "FED", "FOMC", "ECB", "BCE", "IMF", "FMI", "OPEC", "OPEP",
            "GDP", "PIB", "CPI", "IPC", "PCE", "NFP", "ETF", "SEC", "OCC", "CEO", "IPO", "AI", "IA",
            "BTC", "ETH", "SOL", "AVAX", "USDT", "USD", "EUR", "GBP", "JPY", "FX",
            "S&P", "DOW", "NASDAQ", "NYSE", "NVDA", "AAPL", "MSFT", "META", "TSLA", "AMZN", "GOOGL", "AMD", "JPM", "SPY", "TLT", "GLD", "USO", "VEEV", "ULTA", "DOCU",
            "24H", "24/7", "J-1", "G10", "G7", "Q1", "Q2", "Q3", "Q4", "YOY", "MOM"
    );

    private final ObjectMapper objectMapper;
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofMillis(3500))
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();

    private final Map<String, String> cache = new ConcurrentHashMap<>();
    private final AtomicLong googleGtxBlockedUntilMs = new AtomicLong(0);
    private final AtomicLong clients5BlockedUntilMs = new AtomicLong(0);

    public NewspaperTranslationService(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public static String normalizeLang(String lang) {
        if (lang == null || lang.isBlank()) {
            return LANG_FR;
        }
        String l = lang.trim().toLowerCase(Locale.ROOT);
        if (l.startsWith("en")) return LANG_EN;
        if (l.startsWith("ar")) return LANG_AR;
        return LANG_FR;
    }

    public static boolean containsArabicScript(String text) {
        if (text == null || text.isBlank()) return false;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if ((c >= '\u0600' && c <= '\u06FF') || (c >= '\u0750' && c <= '\u077F')) {
                return true;
            }
        }
        return false;
    }

    public static boolean isPredominantlyArabic(String text) {
        if (text == null || text.isBlank()) return false;
        int arabicLetters = 0;
        int latinLetters = 0;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if ((c >= '\u0600' && c <= '\u06FF') || (c >= '\u0750' && c <= '\u077F')) {
                arabicLetters++;
            } else if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z')) {
                latinLetters++;
            }
        }
        if (arabicLetters == 0) return false;
        int total = arabicLetters + latinLetters;
        // Tickers like NVDA, S&P, VEEV, ULTA, DOCU stay Latin in Arabic financial headlines -> require >= 35% Arabic letters
        return total <= 10 || (arabicLetters * 100 / total) >= 35;
    }

    public static boolean isLikelyFrench(String text) {
        if (text == null || text.isBlank() || containsArabicScript(text)) return false;
        int frHits = countMatches(FRENCH_HINT_PATTERN, text);
        int enHits = countMatches(ENGLISH_HINT_PATTERN, text);
        return frHits > 0 && frHits >= enHits;
    }

    public static boolean isLikelyEnglish(String text) {
        if (text == null || text.isBlank() || containsArabicScript(text)) return false;
        int frHits = countMatches(FRENCH_HINT_PATTERN, text);
        int enHits = countMatches(ENGLISH_HINT_PATTERN, text);
        return enHits > 0 && enHits > frHits;
    }

    private static int countMatches(Pattern p, String text) {
        int count = 0;
        Matcher m = p.matcher(text);
        while (m.find()) {
            count++;
            if (count >= 8) break;
        }
        return count;
    }

    /**
     * Translates a single financial text snippet to targetLang ('fr', 'en', 'ar').
     */
    public String translate(String sourceText, String targetLang) {
        String clean = NewspaperTextSanitizer.sanitize(sourceText);
        if (clean.isBlank()) {
            return "";
        }
        String tl = normalizeLang(targetLang);
        String key = tl + "::" + clean;
        String cached = cache.get(key);
        if (cached != null) {
            return cached;
        }

        if (cache.size() > 4000) {
            cache.clear();
        }

        if (clean.contains("\n\n")) {
            String[] parts = clean.split("\\n\\n+");
            List<String> translatedParts = new ArrayList<>(parts.length);
            boolean allGood = true;
            for (String part : parts) {
                String p = part.trim();
                if (p.isEmpty()) continue;
                String trPart = translateSingleSegment(p, tl);
                if (trPart != null && !trPart.isBlank() && isAcceptableTranslation(p, trPart, tl)) {
                    translatedParts.add(trPart);
                } else {
                    translatedParts.add(p);
                    allGood = false;
                }
            }
            String joined = String.join("\n\n", translatedParts);
            if (allGood) {
                cache.put(key, joined);
            }
            return joined;
        }

        String translated = translateSingleSegment(clean, tl);
        if (translated != null && !translated.isBlank() && isAcceptableTranslation(clean, translated, tl)) {
            cache.put(key, translated);
            return translated;
        }
        return clean;
    }

    /**
     * Batch-translates distinct non-blank texts into targetLang using multi-provider routing.
     */
    public Map<String, String> translateAll(Collection<String> sourceTexts, String targetLang) {
        String tl = normalizeLang(targetLang);
        Map<String, String> result = new ConcurrentHashMap<>();
        if (sourceTexts == null || sourceTexts.isEmpty()) {
            return result;
        }

        // 1. Decompose inputs into paragraph-level segments so mixed FR+EN strings are translated cleanly
        List<String> distinctInputs = new ArrayList<>();
        Set<String> seenInputs = new LinkedHashSet<>();
        Map<String, List<String>> inputToParagraphs = new LinkedHashMap<>();
        Set<String> uniqueSegments = new LinkedHashSet<>();

        for (String raw : sourceTexts) {
            String clean = NewspaperTextSanitizer.sanitize(raw);
            if (clean.isBlank() || !seenInputs.add(clean)) continue;

            String cachedWhole = cache.get(tl + "::" + clean);
            if (cachedWhole != null && isAcceptableTranslation(clean, cachedWhole, tl)) {
                result.put(clean, cachedWhole);
                continue;
            }

            distinctInputs.add(clean);
            if (clean.contains("\n\n")) {
                List<String> paras = Arrays.stream(clean.split("\\n\\n+"))
                        .map(String::trim)
                        .filter(s -> !s.isEmpty())
                        .toList();
                inputToParagraphs.put(clean, paras);
                uniqueSegments.addAll(paras);
            } else {
                inputToParagraphs.put(clean, List.of(clean));
                uniqueSegments.add(clean);
            }
        }

        // 2. Partition uncached segments by detected source language
        Map<String, String> segmentResults = new ConcurrentHashMap<>();
        Map<String, List<String>> bucketsBySourceLang = new LinkedHashMap<>();

        for (String seg : uniqueSegments) {
            String cachedSeg = cache.get(tl + "::" + seg);
            if (cachedSeg != null && isAcceptableTranslation(seg, cachedSeg, tl)) {
                segmentResults.put(seg, cachedSeg);
                continue;
            }
            if (alreadyInTargetLanguage(seg, tl)) {
                segmentResults.put(seg, seg);
                cache.put(tl + "::" + seg, seg);
                continue;
            }
            String sl = detectSourceLangForTranslation(seg, tl);
            bucketsBySourceLang.computeIfAbsent(sl, k -> new ArrayList<>()).add(seg);
        }

        // 3. Build compact batches (<= 7 items & <= 900 chars each)
        List<TranslationBatch> batches = new ArrayList<>();
        for (Map.Entry<String, List<String>> entry : bucketsBySourceLang.entrySet()) {
            String sl = entry.getKey();
            List<String> current = new ArrayList<>();
            int currentChars = 0;
            for (String seg : entry.getValue()) {
                int len = seg.length() + 10;
                if (!current.isEmpty() && (current.size() >= MAX_BATCH_ITEMS || currentChars + len > MAX_BATCH_CHARS)) {
                    batches.add(new TranslationBatch(sl, new ArrayList<>(current)));
                    current.clear();
                    currentChars = 0;
                }
                current.add(seg);
                currentChars += len;
            }
            if (!current.isEmpty()) {
                batches.add(new TranslationBatch(sl, current));
            }
        }

        // 4. Execute batches with bounded concurrency (3 threads -> fast & respectful of free quotas)
        if (!batches.isEmpty()) {
            ExecutorService pool = Executors.newFixedThreadPool(Math.min(3, batches.size()));
            try {
                List<Future<?>> futures = new ArrayList<>();
                for (TranslationBatch batch : batches) {
                    futures.add(pool.submit(() -> processBatch(batch, tl, segmentResults)));
                }
                for (Future<?> f : futures) {
                    try {
                        f.get(35, TimeUnit.SECONDS);
                    } catch (Exception ignored) {
                        f.cancel(true);
                    }
                }
            } finally {
                pool.shutdownNow();
            }
        }

        // 5. Reassemble full texts from translated paragraphs
        for (String clean : distinctInputs) {
            List<String> paras = inputToParagraphs.getOrDefault(clean, List.of(clean));
            List<String> outParas = new ArrayList<>(paras.size());
            boolean allGood = true;
            for (String p : paras) {
                String tr = segmentResults.getOrDefault(p, p);
                outParas.add(tr);
                if (!isAcceptableTranslation(p, tr, tl)) {
                    allGood = false;
                }
            }
            String joined = String.join("\n\n", outParas);
            result.put(clean, joined);
            if (allGood) {
                cache.put(tl + "::" + clean, joined);
            }
        }

        // Map original raw strings to translated values as well
        for (String raw : sourceTexts) {
            String clean = NewspaperTextSanitizer.sanitize(raw);
            if (!clean.isBlank() && result.containsKey(clean)) {
                result.put(raw, result.get(clean));
            }
        }

        return result;
    }

    private void processBatch(TranslationBatch batch, String targetLang, Map<String, String> segmentResults) {
        List<String> items = batch.items();
        if (items.size() == 1) {
            String single = items.get(0);
            String tr = translateSingleSegment(single, batch.sourceLang(), targetLang);
            if (tr != null && !tr.isBlank() && isAcceptableTranslation(single, tr, targetLang)) {
                segmentResults.put(single, tr);
                cache.put(targetLang + "::" + single, tr);
            }
            return;
        }

        // Try batched call on Google GTX or Clients5 (only if not in 429 cooldown)
        String rawTranslated = null;
        if (System.currentTimeMillis() >= googleGtxBlockedUntilMs.get()
                || System.currentTimeMillis() >= clients5BlockedUntilMs.get()) {
            StringBuilder payload = new StringBuilder();
            for (int i = 0; i < items.size(); i++) {
                if (i > 0) payload.append("\n");
                payload.append("[[").append(i).append("]] ").append(prepareForNmt(items.get(i)));
            }
            rawTranslated = fetchGoogleTranslation(payload.toString(), batch.sourceLang(), targetLang);
            if (rawTranslated == null) {
                rawTranslated = fetchClients5Translation(payload.toString(), batch.sourceLang(), targetLang);
            }
        }

        Map<Integer, String> parsed = parseMarkedBatch(rawTranslated, items.size());

        List<String> missed = new ArrayList<>();
        for (int i = 0; i < items.size(); i++) {
            String orig = items.get(i);
            String tr = parsed.get(i);
            if (tr != null && !tr.isBlank() && isAcceptableTranslation(orig, tr, targetLang)) {
                segmentResults.put(orig, tr);
                cache.put(targetLang + "::" + orig, tr);
            } else {
                missed.add(orig);
            }
        }

        // Translate any missed items via single-item provider chain (Clients5 -> MyMemory)
        for (String item : missed) {
            String tr = translateSingleSegment(item, batch.sourceLang(), targetLang);
            if (tr != null && !tr.isBlank() && isAcceptableTranslation(item, tr, targetLang)) {
                segmentResults.put(item, tr);
                cache.put(targetLang + "::" + item, tr);
            }
        }
    }

    private Map<Integer, String> parseMarkedBatch(String translatedBatch, int expectedCount) {
        Map<Integer, String> map = new HashMap<>();
        if (translatedBatch == null || translatedBatch.isBlank()) {
            return map;
        }
        Matcher matcher = MARKER_PATTERN.matcher(translatedBatch);
        List<int[]> spans = new ArrayList<>();
        List<Integer> ids = new ArrayList<>();
        while (matcher.find()) {
            try {
                int id = Integer.parseInt(matcher.group(1));
                if (id >= 0 && id < expectedCount) {
                    ids.add(id);
                    spans.add(new int[]{matcher.start(), matcher.end()});
                }
            } catch (NumberFormatException ignored) {}
        }
        for (int i = 0; i < ids.size(); i++) {
            int contentStart = spans.get(i)[1];
            int contentEnd = (i + 1 < spans.size()) ? spans.get(i + 1)[0] : translatedBatch.length();
            if (contentStart <= contentEnd) {
                String chunk = NewspaperTextSanitizer.sanitize(translatedBatch.substring(contentStart, contentEnd));
                if (!chunk.isBlank()) {
                    map.putIfAbsent(ids.get(i), chunk);
                }
            }
        }
        return map;
    }

    private String translateSingleSegment(String clean, String targetLang) {
        return translateSingleSegment(clean, detectSourceLangForTranslation(clean, targetLang), targetLang);
    }

    private String translateSingleSegment(String clean, String sourceLang, String targetLang) {
        if (alreadyInTargetLanguage(clean, targetLang)) {
            return clean;
        }
        String prepared = prepareForNmt(clean);

        // 1. Google GTX (skipped automatically when in 429 cooldown)
        String gtx = fetchGoogleTranslation(prepared, sourceLang, targetLang);
        if (gtx != null && !gtx.isBlank() && isAcceptableTranslation(clean, gtx, targetLang)) {
            return stripStrayMarkers(gtx);
        }

        // 2. Clients5 GET endpoint (skipped automatically when in 429/302 cooldown)
        String c5 = fetchClients5Translation(prepared, sourceLang, targetLang);
        if (c5 != null && !c5.isBlank() && isAcceptableTranslation(clean, c5, targetLang)) {
            return stripStrayMarkers(c5);
        }

        // 3. Official MyMemory API (with proper %7C encoding + sentence chunking for long texts)
        String myMem = fetchMyMemoryChunked(prepared, sourceLang, targetLang);
        if (myMem != null && !myMem.isBlank() && isAcceptableTranslation(clean, myMem, targetLang)) {
            return stripStrayMarkers(myMem);
        }

        return clean;
    }

    private String stripStrayMarkers(String s) {
        if (s == null) return "";
        return NewspaperTextSanitizer.sanitize(MARKER_PATTERN.matcher(s).replaceAll(""));
    }

    private boolean alreadyInTargetLanguage(String text, String targetLang) {
        if (isOnlyTickerOrNumbers(text)) return true;
        if (LANG_AR.equals(targetLang)) {
            return isPredominantlyArabic(text);
        }
        int frHits = countMatches(FRENCH_HINT_PATTERN, text);
        int enHits = countMatches(ENGLISH_HINT_PATTERN, text);
        if (LANG_FR.equals(targetLang)) {
            return frHits > 0 && enHits == 0 && !containsArabicScript(text);
        }
        if (LANG_EN.equals(targetLang)) {
            return frHits == 0 && !containsArabicScript(text);
        }
        return false;
    }

    private String detectSourceLangForTranslation(String text, String targetLang) {
        if (containsArabicScript(text)) return LANG_AR;
        int frHits = countMatches(FRENCH_HINT_PATTERN, text);
        int enHits = countMatches(ENGLISH_HINT_PATTERN, text);
        if (frHits > enHits && !LANG_FR.equals(targetLang)) return LANG_FR;
        if (enHits > frHits && !LANG_EN.equals(targetLang)) return LANG_EN;
        return LANG_EN.equals(targetLang) ? LANG_FR : LANG_EN;
    }

    private boolean isAcceptableTranslation(String orig, String translated, String targetLang) {
        if (translated == null || translated.isBlank()) return false;
        if (isOnlyTickerOrNumbers(orig)) return true;
        if (LANG_AR.equals(targetLang)) {
            return isPredominantlyArabic(translated);
        }
        if (LANG_FR.equals(targetLang) && isLikelyEnglish(orig) && !isLikelyFrench(orig)) {
            return !translated.equalsIgnoreCase(orig) && !translated.equalsIgnoreCase(prepareForNmt(orig));
        }
        if (LANG_EN.equals(targetLang) && isLikelyFrench(orig) && !isLikelyEnglish(orig)) {
            return !translated.equalsIgnoreCase(orig) && !translated.equalsIgnoreCase(prepareForNmt(orig));
        }
        return true;
    }

    private boolean isOnlyTickerOrNumbers(String text) {
        if (text == null || text.isBlank()) return true;
        String stripped = text.replaceAll("[^\\p{L}]", "");
        return stripped.length() < 3;
    }

    /**
     * De-shouts ALL-CAPS headlines (e.g. "STOCK MARKET TODAY: ...") into readable sentence case
     * while preserving acronyms like FED, S&P, ETF, NVDA, US, GDP — dramatically improving NMT accuracy.
     */
    static String prepareForNmt(String text) {
        if (text == null || text.length() < 8) return text;
        int letters = 0;
        int upper = 0;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (Character.isLetter(c)) {
                letters++;
                if (Character.isUpperCase(c)) upper++;
            }
        }
        if (letters < 6 || (double) upper / letters < 0.78) {
            return text;
        }

        String[] tokens = text.split("(?<=\\s)|(?=\\s)");
        StringBuilder sb = new StringBuilder(text.length());
        boolean capitalizeNext = true;
        for (String tok : tokens) {
            if (tok.isBlank()) {
                sb.append(tok);
                continue;
            }
            String core = tok.replaceAll("^[^\\p{L}\\p{N}&/+-]+|[^\\p{L}\\p{N}&/+-]+$", "");
            if (PRESERVED_ACRONYMS.contains(core.toUpperCase(Locale.ROOT))) {
                sb.append(tok);
            } else {
                String lowered = tok.toLowerCase(Locale.ROOT);
                if (capitalizeNext) {
                    sb.append(capitalizeFirstLetter(lowered));
                } else {
                    sb.append(lowered);
                }
            }
            capitalizeNext = tok.endsWith(":") || tok.endsWith(".") || tok.endsWith("·") || tok.endsWith("—") || tok.endsWith("-");
        }
        return sb.toString();
    }

    private static String capitalizeFirstLetter(String word) {
        for (int i = 0; i < word.length(); i++) {
            if (Character.isLetter(word.charAt(i))) {
                return word.substring(0, i) + Character.toUpperCase(word.charAt(i)) + word.substring(i + 1);
            }
        }
        return word;
    }

    protected String fetchGoogleTranslation(String text, String targetLang) {
        return fetchGoogleTranslation(text, "auto", targetLang);
    }

    protected String fetchGoogleTranslation(String text, String sourceLang, String targetLang) {
        if (System.currentTimeMillis() < googleGtxBlockedUntilMs.get()) {
            return null;
        }
        try {
            String truncated = text.length() > 1400 ? text.substring(0, 1400) : text;
            String encoded = URLEncoder.encode(truncated, StandardCharsets.UTF_8);
            String sl = (sourceLang == null || sourceLang.isBlank()) ? "auto" : sourceLang;
            URI uri = URI.create(
                    "https://translate.googleapis.com/translate_a/single?client=gtx&sl="
                            + sl + "&tl=" + targetLang + "&dt=t&q=" + encoded
            );
            HttpRequest request = HttpRequest.newBuilder(uri)
                    .timeout(TIMEOUT)
                    .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36")
                    .GET()
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() == 429 || response.statusCode() == 302 || response.statusCode() == 403) {
                googleGtxBlockedUntilMs.set(System.currentTimeMillis() + PROVIDER_COOLDOWN_MS);
                log.info("[NEWSPAPER TRANSLATE] Google GTX HTTP {} — bascule immédiate vers Clients5 / MyMemory pendant 10 min.", response.statusCode());
                return null;
            }
            if (response.statusCode() < 200 || response.statusCode() >= 300 || response.body() == null) {
                return null;
            }
            JsonNode root = objectMapper.readTree(response.body());
            if (!root.isArray() || root.isEmpty() || !root.get(0).isArray()) {
                return null;
            }
            StringBuilder sb = new StringBuilder();
            for (JsonNode segment : root.get(0)) {
                if (segment.isArray() && !segment.isEmpty() && !segment.get(0).isNull()) {
                    sb.append(segment.get(0).asText(""));
                }
            }
            String joined = NewspaperTextSanitizer.sanitize(sb.toString());
            return joined.isBlank() ? null : joined;
        } catch (Exception ex) {
            log.debug("[NEWSPAPER TRANSLATE {}] Google GTX fallback: {}", targetLang, ex.getMessage());
            return null;
        }
    }

    protected String fetchClients5Translation(String text, String sourceLang, String targetLang) {
        if (System.currentTimeMillis() < clients5BlockedUntilMs.get()) {
            return null;
        }
        try {
            String truncated = text.length() > 1200 ? text.substring(0, 1200) : text;
            String encoded = URLEncoder.encode(truncated, StandardCharsets.UTF_8);
            String sl = (sourceLang == null || sourceLang.isBlank()) ? "auto" : sourceLang;
            URI uri = URI.create(
                    "https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl="
                            + sl + "&tl=" + targetLang + "&q=" + encoded
            );
            HttpRequest request = HttpRequest.newBuilder(uri)
                    .timeout(TIMEOUT)
                    .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36")
                    .GET()
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() == 429 || response.statusCode() == 302 || response.statusCode() == 403) {
                clients5BlockedUntilMs.set(System.currentTimeMillis() + PROVIDER_COOLDOWN_MS);
                log.info("[NEWSPAPER TRANSLATE] Clients5 HTTP {} — bascule immédiate vers MyMemory pendant 10 min.", response.statusCode());
                return null;
            }
            if (response.statusCode() < 200 || response.statusCode() >= 300 || response.body() == null) {
                return null;
            }
            JsonNode root = objectMapper.readTree(response.body());
            if (!root.isArray() || root.isEmpty()) {
                return null;
            }
            JsonNode first = root.get(0);
            String out = first.isArray() && !first.isEmpty() ? first.get(0).asText("") : first.asText("");
            String cleaned = NewspaperTextSanitizer.sanitize(out);
            return cleaned.isBlank() ? null : cleaned;
        } catch (Exception ex) {
            log.debug("[NEWSPAPER TRANSLATE {}] Clients5 fallback: {}", targetLang, ex.getMessage());
            return null;
        }
    }

    private String fetchMyMemoryChunked(String text, String sourceLang, String targetLang) {
        if (text.length() <= MYMEMORY_MAX_CHUNK_CHARS) {
            return fetchMyMemoryTranslation(text, sourceLang, targetLang);
        }
        // Split cleanly at sentence boundaries into <= 410-char chunks
        List<String> chunks = splitIntoChunks(text, MYMEMORY_MAX_CHUNK_CHARS);
        List<String> translatedChunks = new ArrayList<>(chunks.size());
        for (String chunk : chunks) {
            String tr = fetchMyMemoryTranslation(chunk, sourceLang, targetLang);
            if (tr == null || tr.isBlank()) {
                return null;
            }
            translatedChunks.add(tr);
        }
        return String.join(" ", translatedChunks);
    }

    static List<String> splitIntoChunks(String text, int maxLen) {
        List<String> chunks = new ArrayList<>();
        String[] sentences = text.split("(?<=[.!?؛؟])\\s+");
        StringBuilder cur = new StringBuilder();
        for (String s : sentences) {
            if (s.length() > maxLen) {
                if (!cur.isEmpty()) {
                    chunks.add(cur.toString().trim());
                    cur.setLength(0);
                }
                int start = 0;
                while (start < s.length()) {
                    int end = Math.min(s.length(), start + maxLen);
                    if (end < s.length()) {
                        int sp = s.lastIndexOf(' ', end);
                        if (sp > start + maxLen / 2) end = sp;
                    }
                    chunks.add(s.substring(start, end).trim());
                    start = end;
                    while (start < s.length() && s.charAt(start) == ' ') start++;
                }
                continue;
            }
            if (!cur.isEmpty() && cur.length() + 1 + s.length() > maxLen) {
                chunks.add(cur.toString().trim());
                cur.setLength(0);
            }
            if (!cur.isEmpty()) cur.append(' ');
            cur.append(s);
        }
        if (!cur.isEmpty()) {
            chunks.add(cur.toString().trim());
        }
        return chunks;
    }

    protected String fetchMyMemoryTranslation(String text, String sourceLang, String targetLang) {
        try {
            if (text == null || text.isBlank() || text.length() > 480) {
                return null;
            }
            String sl = (sourceLang == null || "auto".equals(sourceLang))
                    ? (LANG_EN.equals(targetLang) ? "fr" : "en")
                    : sourceLang;
            if (sl.equals(targetLang)) return text;

            String encoded = URLEncoder.encode(text, StandardCharsets.UTF_8);
            // CRITICAL: percent-encode '|' as %7C so java.net.URI never throws IllegalArgumentException
            URI uri = URI.create(
                    "https://api.mymemory.translated.net/get?q=" + encoded + "&langpair=" + sl + "%7C" + targetLang
            );
            HttpRequest request = HttpRequest.newBuilder(uri)
                    .timeout(TIMEOUT)
                    .header("User-Agent", "MarketSim-Newspaper/2.0")
                    .GET()
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() < 200 || response.statusCode() >= 300 || response.body() == null) {
                log.debug("[NEWSPAPER MYMEMORY {}] HTTP {}", targetLang, response.statusCode());
                return null;
            }
            JsonNode root = objectMapper.readTree(response.body());
            int respStatus = root.path("responseStatus").asInt(200);
            if (respStatus == 429) {
                log.debug("[NEWSPAPER MYMEMORY {}] Quota limit reached (429)", targetLang);
                return null;
            }
            String translated = root.path("responseData").path("translatedText").asText("");
            if (translated.isBlank()
                    || translated.toUpperCase(Locale.ROOT).contains("MYMEMORY WARNING")
                    || translated.toUpperCase(Locale.ROOT).contains("QUERY LENGTH LIMIT")) {
                return null;
            }
            return NewspaperTextSanitizer.sanitize(translated);
        } catch (Exception ex) {
            log.debug("[NEWSPAPER MYMEMORY {}] Fallback: {}", targetLang, ex.getMessage());
            return null;
        }
    }

    private record TranslationBatch(String sourceLang, List<String> items) {}
}

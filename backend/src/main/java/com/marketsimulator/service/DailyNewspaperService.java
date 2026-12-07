package com.marketsimulator.service;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.domain.AssetClass;
import com.marketsimulator.domain.DailyNewspaperEdition;
import com.marketsimulator.domain.MarketQuote;
import com.marketsimulator.domain.NewsArticle;
import com.marketsimulator.domain.NewspaperArticle;
import com.marketsimulator.dto.*;
import com.marketsimulator.repository.DailyNewspaperEditionRepository;
import com.marketsimulator.repository.MarketQuoteRepository;
import com.marketsimulator.repository.NewsArticleRepository;
import com.marketsimulator.service.market.MarketDataIngestionService;
import com.marketsimulator.service.multiasset.MultiAssetMarketService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.TextStyle;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import java.util.stream.Collectors;

@Service
@Slf4j
@RequiredArgsConstructor
public class DailyNewspaperService {

    private static final String MASTHEAD_FR = "LA GAZETTE DES MARCHÉS";
    private static final String MASTHEAD_EN = "THE MARKET GAZETTE";
    private static final String MASTHEAD_AR = "صحيفة الأسواق المالية";
    private static final int TOTAL_PAGES = 6;
    private static final int LOCALIZED_PACK_VERSION = 2;
    private static final LocalDate EDITION_EPOCH = LocalDate.of(2024, 1, 1);
    private static final java.util.regex.Pattern LEGACY_FRONT_PREFIX = java.util.regex.Pattern.compile(
            "^À la Une\\s*\\([^)]*\\)\\s*[—–:-]\\s*"
    );
    private static final java.util.regex.Pattern LEGACY_KEY_ASSET_SUFFIX = java.util.regex.Pattern.compile(
            "(?:\\s*\\n+\\s*|\\s*·\\s*|\\s+)Actif clé\\s*:\\s*([A-Z0-9:./_-]+)\\s*\\(([+-]?\\d+(?:\\.\\d+)?%)\\)\\s*$"
    );
    private static final java.util.regex.Pattern LEGACY_FRONT_IMPACT_SUFFIX = java.util.regex.Pattern.compile(
            "(?s)\\s*Par son poids macroéconomique.*$"
    );

    private static final List<String> EQUITY_SPOTLIGHT_POOL = List.of(
            "NVDA", "AAPL", "MSFT", "META", "TSLA", "JPM", "AMZN", "GOOGL"
    );

    private static final Set<String> BEARISH_WORDS = Set.of(
            "drop", "fall", "plunge", "tariff", "inflation", "hawkish", "sanction", "slump", "crisis",
            "recession", "downgrade", "cut guidance", "crush", "crushing", "tumble", "skid", "dive",
            "warn", "threaten", "block", "hobble", "outflow", "attack",
            "baisse", "chute", "recul", "tension", "déficit", "risque"
    );
    private static final Set<String> BULLISH_WORDS = Set.of(
            "surge", "rally", "gain", "soar", "breakout", "rate cut", "stimulus", "inflow", "adoption",
            "upgrade", "beat", "growth", "record", "rise", "rising", "pause near", "stabilize", "acquire",
            "hausse", "rebond", "progression", "soutien", "afflux", "expansion"
    );

    private static final Set<String> TIER1_SYSTEMIC_WORDS = Set.of(
            "fed", "fomc", "powell", "ecb", "bce", "lagarde", "rate hike", "rate cut", "interest rate",
            "10-year", "treasury", "yield", "inflation", "cpi", "pce", "gdp", "payroll", "jobless",
            "unemployment", "tariff", "sanction", "iran", "oil", "opec", "energy infrastructure",
            "recession", "central bank", "senate", "u.s. treasury"
    );

    private static final Set<String> TIER2_CATALYST_WORDS = Set.of(
            "wall street", "nasdaq", "s&p", "dow", "bitcoin", "etf", "nvda", "nvidia", "semiconductor",
            "apple", "microsoft", "earnings", "guidance", "merger", "acquire", "acquisition", "gold",
            "copper", "dollar", "euro", "crushing", "plunge", "surge", "rally", "war", "attack"
    );

    private final DailyNewspaperEditionRepository editionRepository;
    private final MarketQuoteRepository marketQuoteRepository;
    private final NewsArticleRepository newsArticleRepository;
    private final FinnhubNewsClient finnhubNewsClient;
    private final MarketDataIngestionService ingestionService;
    private final MultiAssetMarketService multiAssetMarketService;
    private final AiServiceClient aiServiceClient;
    private final ArticlePhotoExtractorService photoExtractorService;
    private final NewspaperTranslationService translationService;
    private final ObjectMapper objectMapper;

    @Autowired(required = false)
    private PlatformTransactionManager transactionManager;

    private final ConcurrentHashMap<LocalDate, Object> dateLocks = new ConcurrentHashMap<>();

    /**
     * Automatically prepares each morning's edition at 00:05 covering yesterday's full 24h cycle (J-1).
     */
    @Scheduled(cron = "0 5 0 * * *")
    public void generateDailyMorningEdition() {
        try {
            LocalDate today = LocalDate.now();
            log.info("[JOURNAL] Génération planifiée de l'édition du {} (bilan des 24h du {})", today, today.minusDays(1));
            getEdition(today, true, NewspaperTranslationService.LANG_FR);
        } catch (Exception ex) {
            log.warn("[JOURNAL] Échec génération planifiée : {}", ex.getMessage());
        }
    }

    public NewspaperEditionDto getEdition(LocalDate requestedDate, boolean forceRefresh) {
        return getEdition(requestedDate, forceRefresh, NewspaperTranslationService.LANG_FR);
    }

    /**
     * Concurrency-safe, deadlock-free daily edition loader:
     *  - Synchronizes per editionDate OUTSIDE any database transaction so concurrent requests
     *    (React StrictMode, rapid language switches, archive + today parallel loads) never race
     *    to insert duplicate rows for the same edition_date.
     *  - Runs slow external HTTP calls (Finnhub, photo scraping, FinBERT, translation) OUTSIDE
     *    database transactions and persists using short REQUIRES_NEW transactions with upsert semantics.
     */
    public NewspaperEditionDto getEdition(LocalDate requestedDate, boolean forceRefresh, String requestedLang) {
        LocalDate editionDate = requestedDate != null ? requestedDate : LocalDate.now();
        LocalDate expectedCoverageDate = editionDate.minusDays(1);
        String lang = NewspaperTranslationService.normalizeLang(requestedLang);

        Object lock = dateLocks.computeIfAbsent(editionDate, d -> new Object());
        synchronized (lock) {
            DailyNewspaperEdition cached = executeInNewTransaction(() ->
                    editionRepository.findWithArticlesByEditionDate(editionDate)
                            .map(this::initializeArticles)
                            .orElse(null)
            );

            if (cached != null && !forceRefresh && !needsAutoUpgrade(cached, expectedCoverageDate)) {
                return resolveLocalizedDto(cached, lang);
            }

            try {
                return generateAndPersistEdition(editionDate, expectedCoverageDate, lang);
            } catch (DataIntegrityViolationException dupEx) {
                // Belt-and-suspenders recovery if another process inserted the exact same edition_date concurrently
                log.info("[JOURNAL] Concurrence détectée sur l'édition {} — relecture propre de la ligne enregistrée.", editionDate);
                DailyNewspaperEdition winner = executeInNewTransaction(() ->
                        editionRepository.findWithArticlesByEditionDate(editionDate)
                                .map(this::initializeArticles)
                                .orElseThrow(() -> dupEx)
                );
                return resolveLocalizedDto(winner, lang);
            }
        }
    }

    public List<NewspaperEditionSummaryDto> listArchives() {
        List<DailyNewspaperEdition> editions = executeInNewTransaction(
                editionRepository::findTop14ByOrderByEditionDateDesc
        );
        if (editions == null || editions.isEmpty()) {
            LocalDate today = LocalDate.now();
            getEdition(today, false, NewspaperTranslationService.LANG_FR);
            editions = executeInNewTransaction(editionRepository::findTop14ByOrderByEditionDateDesc);
        }
        return (editions != null ? editions : Collections.<DailyNewspaperEdition>emptyList()).stream()
                .map(e -> NewspaperEditionSummaryDto.builder()
                        .editionDate(e.getEditionDate())
                        .coverageDate(e.getCoverageDate() != null ? e.getCoverageDate() : e.getEditionDate().minusDays(1))
                        .editionNumber(e.getEditionNumber())
                        .frontHeadline(NewspaperTextSanitizer.sanitize(e.getFrontHeadline()))
                        .marketClimate(e.getMarketClimate())
                        .generatedAt(e.getGeneratedAt())
                        .build())
                .collect(Collectors.toList());
    }

    private DailyNewspaperEdition initializeArticles(DailyNewspaperEdition e) {
        if (e != null && e.getArticles() != null) {
            e.getArticles().size();
        }
        return e;
    }

    private <T> T executeInNewTransaction(Supplier<T> action) {
        if (transactionManager == null) {
            return action.get();
        }
        TransactionTemplate tx = new TransactionTemplate(transactionManager);
        tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        return tx.execute(status -> action.get());
    }

    private boolean needsAutoUpgrade(DailyNewspaperEdition cached, LocalDate expectedCoverageDate) {
        if (cached.getArticles() == null || cached.getArticles().isEmpty()) {
            return true;
        }
        if (cached.getCoverageDate() == null || !cached.getCoverageDate().equals(expectedCoverageDate)) {
            return true;
        }
        if (NewspaperTextSanitizer.containsHtmlArtifacts(cached.getFrontHeadline())
                || NewspaperTextSanitizer.containsHtmlArtifacts(cached.getFrontSubheadline())
                || NewspaperTextSanitizer.containsHtmlArtifacts(cached.getFrontLeadStory())) {
            return true;
        }
        for (NewspaperArticle a : cached.getArticles()) {
            if (NewspaperTextSanitizer.containsHtmlArtifacts(a.getHeadline())
                    || NewspaperTextSanitizer.containsHtmlArtifacts(a.getSummary())
                    || NewspaperTextSanitizer.containsHtmlArtifacts(a.getBody())) {
                return true;
            }
            if (hasText(a.getImageUrl()) && NewspaperTextSanitizer.isSourceLogoOrGeneratedUrl(a.getImageUrl())) {
                return true;
            }
        }
        return false;
    }

    private NewspaperEditionDto generateAndPersistEdition(
            LocalDate editionDate,
            LocalDate coverageDate,
            String targetLang
    ) {
        // 1. Perform all network/external market data & wire fetches OUTSIDE any open DB transaction
        Map<String, MarketQuoteDto> liveQuotes = collectLiveQuotes();
        List<NewspaperPriceDriverDto> priceDrivers = buildPriceDrivers(liveQuotes, coverageDate);

        Set<String> previouslyUsedKeys = collectRecentlyPublishedKeys(editionDate);
        YesterdayWireBundle wires = collectPrioritizedYesterdayWires(coverageDate, previouslyUsedKeys);

        int editionNumber = Math.max(1, 1000 + (int) ChronoUnit.DAYS.between(EDITION_EPOCH, editionDate));
        String climate = computeMarketClimate(priceDrivers);

        FinnhubNewsItemDto heroWire = selectHeroWire(wires.general());
        NewspaperPriceDriverDto topMover = priceDrivers.isEmpty() ? null : priceDrivers.get(0);

        String frontHeadline = buildFrontHeadline(heroWire, priceDrivers, climate, coverageDate);
        String frontSubheadline = buildFrontSubheadline(heroWire, topMover, coverageDate);
        String frontLeadStory = buildFrontLeadStory(heroWire, topMover, coverageDate);
        String driversJson = serializeDrivers(priceDrivers);
        String bannerFr = buildBannerKicker(editionDate, coverageDate, editionNumber, climate, NewspaperTranslationService.LANG_FR);

        // Assemble articles & enrich FinBERT sentiment outside DB lock
        DailyNewspaperEdition staging = new DailyNewspaperEdition();
        List<NewspaperArticle> builtArticles = assembleSixPageEdition(staging, coverageDate, priceDrivers, wires, heroWire);
        enrichSentimentsWithFinbertIfAvailable(builtArticles);

        // 2. Short atomic DB upsert: re-fetch existing row inside write tx so we NEVER insert a duplicate edition_date
        DailyNewspaperEdition saved = executeInNewTransaction(() -> {
            DailyNewspaperEdition existing = editionRepository.findWithArticlesByEditionDate(editionDate).orElse(null);
            DailyNewspaperEdition edition = existing != null ? existing : new DailyNewspaperEdition();
            edition.setEditionDate(editionDate);
            edition.setCoverageDate(coverageDate);
            edition.setEditionNumber(editionNumber);
            edition.setMastheadTitle(MASTHEAD_FR);
            edition.setBannerKicker(bannerFr);
            edition.setFrontHeadline(frontHeadline);
            edition.setFrontSubheadline(frontSubheadline);
            edition.setFrontLeadStory(frontLeadStory);
            edition.setMarketClimate(climate);
            edition.setPriceDriversJson(driversJson);
            edition.setTranslationsJson(null);
            edition.setGeneratedAt(LocalDateTime.now());

            if (existing != null) {
                edition.getArticles().clear();
                editionRepository.saveAndFlush(edition);
            }

            for (NewspaperArticle art : builtArticles) {
                art.setEdition(edition);
            }
            edition.getArticles().addAll(builtArticles);
            DailyNewspaperEdition persisted = editionRepository.save(edition);
            return initializeArticles(persisted);
        });

        return resolveLocalizedDto(saved, targetLang);
    }

    private Set<String> collectRecentlyPublishedKeys(LocalDate editionDate) {
        Set<String> used = new HashSet<>();
        for (int daysBack = 1; daysBack <= 2; daysBack++) {
            LocalDate prior = editionDate.minusDays(daysBack);
            try {
                editionRepository.findWithArticlesByEditionDate(prior).ifPresent(prev -> {
                    if (prev.getArticles() != null) {
                        for (NewspaperArticle art : prev.getArticles()) {
                            if (hasText(art.getHeadline())) {
                                used.add(art.getHeadline().trim().toLowerCase(Locale.ROOT));
                            }
                            if (hasText(art.getExternalUrl())) {
                                used.add(art.getExternalUrl().trim().toLowerCase(Locale.ROOT));
                            }
                        }
                    }
                });
            } catch (Exception ignored) {}
        }
        return used;
    }

    private YesterdayWireBundle collectPrioritizedYesterdayWires(LocalDate coverageDate, Set<String> recentlyPublishedKeys) {
        Instant startUtc = coverageDate.atStartOfDay(ZoneOffset.UTC).toInstant();
        Instant endUtc = coverageDate.plusDays(1).atStartOfDay(ZoneOffset.UTC).minusSeconds(1).toInstant();
        long startEpoch = startUtc.getEpochSecond();
        long endEpoch = endUtc.getEpochSecond();

        LocalDateTime startLocal = coverageDate.atStartOfDay();
        LocalDateTime endLocal = coverageDate.atTime(23, 59, 59);

        List<FinnhubNewsItemDto> dbYesterdayWires = safeFetch(() ->
                newsArticleRepository.findByPublishedAtBetweenOrderByPublishedAtDesc(startLocal, endLocal)
                        .stream()
                        .map(this::toWireDto)
                        .collect(Collectors.toList())
        );

        String ticker1 = pickSpotlightTicker(coverageDate, 0);
        String ticker2 = pickSpotlightTicker(coverageDate, 1);
        String ticker3 = pickSpotlightTicker(coverageDate, 2);

        List<FinnhubNewsItemDto> companyWires = new ArrayList<>();
        companyWires.addAll(safeFetch(() -> finnhubNewsClient.fetchCompanyNews(ticker1, coverageDate, coverageDate)));
        companyWires.addAll(safeFetch(() -> finnhubNewsClient.fetchCompanyNews(ticker2, coverageDate, coverageDate)));
        companyWires.addAll(safeFetch(() -> finnhubNewsClient.fetchCompanyNews(ticker3, coverageDate, coverageDate)));

        List<FinnhubNewsItemDto> generalMarket = safeFetch(() -> finnhubNewsClient.fetchMarketNews("general"));
        List<FinnhubNewsItemDto> forexMarket = safeFetch(() -> finnhubNewsClient.fetchMarketNews("forex"));
        List<FinnhubNewsItemDto> cryptoMarket = safeFetch(() -> finnhubNewsClient.fetchMarketNews("crypto"));
        List<FinnhubNewsItemDto> mergerMarket = safeFetch(() -> finnhubNewsClient.fetchMarketNews("merger"));

        List<FinnhubNewsItemDto> combinedAll = mergeLists(
                mergeLists(dbYesterdayWires, generalMarket),
                mergeLists(mergeLists(forexMarket, cryptoMarket), mergeLists(mergerMarket, companyWires))
        );

        // Sanitize all wires and wipe placeholder logos up front
        List<FinnhubNewsItemDto> cleanedAll = sanitizeAndFilterPool(combinedAll, recentlyPublishedKeys);
        List<FinnhubNewsItemDto> cleanedEquity = sanitizeAndFilterPool(mergeLists(companyWires, generalMarket), recentlyPublishedKeys);
        List<FinnhubNewsItemDto> cleanedForex = sanitizeAndFilterPool(
                mergeLists(forexMarket, filterPoolByKeywords(cleanedAll, "forex", "eur/usd", "dollar", "currency", "ecb", "fed", "jobless", "payroll", "cpi", "inflation", "unemployment")),
                recentlyPublishedKeys);
        List<FinnhubNewsItemDto> cleanedCrypto = sanitizeAndFilterPool(
                mergeLists(cryptoMarket, filterPoolByKeywords(cleanedAll, "bitcoin", "btc", "crypto", "ethereum", "eth", "blockchain", "stablecoin")),
                recentlyPublishedKeys);
        List<FinnhubNewsItemDto> cleanedBonds = filterPoolByKeywords(cleanedAll, "yield", "treasury", "bond", "10-year", "rate", "fed", "debt", "inflation");
        List<FinnhubNewsItemDto> cleanedCommodities = filterPoolByKeywords(cleanedAll, "oil", "crude", "brent", "gold", "copper", "silver", "energy", "opec", "gulf");
        List<FinnhubNewsItemDto> cleanedPolitics = filterPoolByKeywords(cleanedAll,
                "fed", "ecb", "treasury", "tariff", "sanction", "iran", "senate", "congress", "trump",
                "white house", "war", "attack", "regulation", "occ", "sec", "hearing", "minister", "central bank");
        List<FinnhubNewsItemDto> cleanedFlashes = sanitizeAndFilterPool(mergeLists(mergerMarket, cleanedAll), recentlyPublishedKeys);

        // Pre-sort before parallel photo extraction so we enrich the strongest daily candidates
        sortByMarketImpact(cleanedAll, startEpoch, endEpoch);
        sortByMarketImpact(cleanedCrypto, startEpoch, endEpoch);
        sortByMarketImpact(cleanedPolitics, startEpoch, endEpoch);

        List<FinnhubNewsItemDto> toProbePhotos = new ArrayList<>();
        addFirstMissingPhotos(toProbePhotos, cleanedAll, 6);
        addFirstMissingPhotos(toProbePhotos, cleanedPolitics, 3);
        addFirstMissingPhotos(toProbePhotos, cleanedCrypto, 3);
        photoExtractorService.resolvePhotosInParallel(toProbePhotos, 12);

        // Final ranking after photo resolution
        List<FinnhubNewsItemDto> rankedGeneral = rankAndSlice(cleanedAll, startEpoch, endEpoch);
        List<FinnhubNewsItemDto> rankedEquity = rankAndSlice(cleanedEquity, startEpoch, endEpoch);
        List<FinnhubNewsItemDto> rankedForex = rankAndSlice(cleanedForex, startEpoch, endEpoch);
        List<FinnhubNewsItemDto> rankedCrypto = rankAndSlice(cleanedCrypto, startEpoch, endEpoch);
        List<FinnhubNewsItemDto> rankedBonds = rankAndSlice(cleanedBonds, startEpoch, endEpoch);
        List<FinnhubNewsItemDto> rankedCommodities = rankAndSlice(cleanedCommodities, startEpoch, endEpoch);
        List<FinnhubNewsItemDto> rankedPolitics = rankAndSlice(cleanedPolitics, startEpoch, endEpoch);
        List<FinnhubNewsItemDto> rankedFlashes = rankAndSlice(cleanedFlashes, startEpoch, endEpoch);

        return new YesterdayWireBundle(
                rankedGeneral,
                rankedEquity,
                rankedForex,
                rankedCrypto,
                rankedBonds,
                rankedCommodities,
                rankedPolitics,
                rankedFlashes
        );
    }

    private void addFirstMissingPhotos(List<FinnhubNewsItemDto> target, List<FinnhubNewsItemDto> source, int limit) {
        int added = 0;
        for (FinnhubNewsItemDto item : source) {
            if (added >= limit) break;
            if (!NewspaperTextSanitizer.isValidRealPhotoUrl(item.getImage()) && !target.contains(item)) {
                target.add(item);
                added++;
            }
        }
    }

    private List<FinnhubNewsItemDto> sanitizeAndFilterPool(List<FinnhubNewsItemDto> items, Set<String> recentlyUsed) {
        if (items == null || items.isEmpty()) {
            return new ArrayList<>();
        }
        Map<String, FinnhubNewsItemDto> dedupFresh = new LinkedHashMap<>();
        Map<String, FinnhubNewsItemDto> dedupFallback = new LinkedHashMap<>();

        for (FinnhubNewsItemDto raw : items) {
            if (raw == null || !hasText(raw.getHeadline())) continue;
            String cleanHeadline = NewspaperTextSanitizer.sanitize(raw.getHeadline());
            String cleanSummary = NewspaperTextSanitizer.sanitize(raw.getSummary());
            if (!hasText(cleanHeadline) || NewspaperTextSanitizer.isSpamOrClickbait(cleanHeadline, cleanSummary)) {
                continue;
            }
            String cleanImage = NewspaperTextSanitizer.isValidRealPhotoUrl(raw.getImage()) ? raw.getImage().trim() : null;
            FinnhubNewsItemDto cleanDto = FinnhubNewsItemDto.builder()
                    .id(raw.getId())
                    .category(raw.getCategory())
                    .datetime(raw.getDatetime())
                    .headline(cleanHeadline)
                    .summary(cleanSummary)
                    .source(hasText(raw.getSource()) ? NewspaperTextSanitizer.sanitize(raw.getSource()) : "Finnhub")
                    .url(hasText(raw.getUrl()) ? raw.getUrl().trim() : null)
                    .image(cleanImage)
                    .related(raw.getRelated())
                    .build();

            String dedupKey = cleanHeadline.toLowerCase(Locale.ROOT);
            String urlKey = cleanDto.getUrl() != null ? cleanDto.getUrl().toLowerCase(Locale.ROOT) : "";
            boolean usedRecently = recentlyUsed.contains(dedupKey)
                    || recentlyUsed.contains(cleanHeadline.toUpperCase(Locale.ROOT).toLowerCase(Locale.ROOT))
                    || (!urlKey.isEmpty() && recentlyUsed.contains(urlKey));

            if (!usedRecently) {
                dedupFresh.putIfAbsent(dedupKey, cleanDto);
            } else {
                dedupFallback.putIfAbsent(dedupKey, cleanDto);
            }
        }

        if (dedupFresh.size() >= 6) {
            return new ArrayList<>(dedupFresh.values());
        }
        List<FinnhubNewsItemDto> combined = new ArrayList<>(dedupFresh.values());
        for (Map.Entry<String, FinnhubNewsItemDto> entry : dedupFallback.entrySet()) {
            if (!dedupFresh.containsKey(entry.getKey())) {
                combined.add(entry.getValue());
            }
        }
        return combined;
    }

    private List<FinnhubNewsItemDto> filterPoolByKeywords(List<FinnhubNewsItemDto> pool, String... keywords) {
        if (pool == null || pool.isEmpty()) return Collections.emptyList();
        List<FinnhubNewsItemDto> matched = new ArrayList<>();
        for (FinnhubNewsItemDto item : pool) {
            String text = (Objects.toString(item.getHeadline(), "") + " " + Objects.toString(item.getSummary(), ""))
                    .toLowerCase(Locale.ROOT);
            for (String kw : keywords) {
                if (text.contains(kw)) {
                    matched.add(item);
                    break;
                }
            }
        }
        return matched;
    }

    private List<FinnhubNewsItemDto> rankAndSlice(List<FinnhubNewsItemDto> items, long startEpoch, long endEpoch) {
        if (items == null || items.isEmpty()) return Collections.emptyList();
        List<FinnhubNewsItemDto> strictlyYesterday = items.stream()
                .filter(i -> i.getDatetime() != null && i.getDatetime() >= startEpoch && i.getDatetime() <= endEpoch)
                .collect(Collectors.toList());
        List<FinnhubNewsItemDto> pool = strictlyYesterday.size() >= 2
                ? strictlyYesterday
                : new ArrayList<>(items);
        sortByMarketImpact(pool, startEpoch, endEpoch);
        return pool;
    }

    private void sortByMarketImpact(List<FinnhubNewsItemDto> pool, long startEpoch, long endEpoch) {
        pool.sort((a, b) -> Integer.compare(
                scoreMarketImpact(b, startEpoch, endEpoch),
                scoreMarketImpact(a, startEpoch, endEpoch)
        ));
    }

    private int scoreMarketImpact(FinnhubNewsItemDto item, long startEpoch, long endEpoch) {
        int score = 0;
        if (item.getDatetime() != null && item.getDatetime() >= startEpoch && item.getDatetime() <= endEpoch) {
            score += 120;
        }
        String text = (Objects.toString(item.getHeadline(), "") + " " + Objects.toString(item.getSummary(), ""))
                .toLowerCase(Locale.ROOT);
        if (NewspaperTextSanitizer.isSpamOrClickbait(item.getHeadline(), item.getSummary())) {
            score -= 200;
        }
        for (String kw : TIER1_SYSTEMIC_WORDS) {
            if (text.contains(kw)) score += 35;
        }
        for (String kw : TIER2_CATALYST_WORDS) {
            if (text.contains(kw)) score += 18;
        }
        if (NewspaperTextSanitizer.isValidRealPhotoUrl(item.getImage())) {
            score += 28;
        }
        if (hasText(item.getSummary()) && item.getSummary().length() > 75) {
            score += 10;
        }
        return score;
    }

    private FinnhubNewsItemDto selectHeroWire(List<FinnhubNewsItemDto> rankedGeneral) {
        if (rankedGeneral == null || rankedGeneral.isEmpty()) return null;
        return rankedGeneral.stream()
                .filter(i -> NewspaperTextSanitizer.isValidRealPhotoUrl(i.getImage()))
                .findFirst()
                .orElse(rankedGeneral.get(0));
    }

    private List<NewspaperArticle> assembleSixPageEdition(
            DailyNewspaperEdition edition,
            LocalDate coverageDate,
            List<NewspaperPriceDriverDto> drivers,
            YesterdayWireBundle wires,
            FinnhubNewsItemDto heroWire
    ) {
        List<NewspaperArticle> list = new ArrayList<>();
        LocalDateTime yClose = coverageDate.atTime(21, 30);
        String yesterdayFr = formatFrenchDateShort(coverageDate);
        Set<String> usedHeadlines = new HashSet<>();

        NewspaperPriceDriverDto topMover = drivers.isEmpty() ? null : drivers.get(0);
        if (heroWire != null && hasText(heroWire.getHeadline())) {
            usedHeadlines.add(heroWire.getHeadline().trim().toLowerCase(Locale.ROOT));
        }

        FinnhubNewsItemDto sidebarWire = pickUnusedWire(wires.general(), usedHeadlines);
        FinnhubNewsItemDto techWire = pickUnusedWire(wires.equity(), usedHeadlines);
        FinnhubNewsItemDto cryptoWire = pickUnusedWire(wires.crypto(), usedHeadlines);
        FinnhubNewsItemDto fxWire = pickUnusedWire(wires.forex(), usedHeadlines);
        FinnhubNewsItemDto bondWire = pickUnusedWire(wires.bonds(), usedHeadlines);
        FinnhubNewsItemDto cmdWire = pickUnusedWire(wires.commodities(), usedHeadlines);
        FinnhubNewsItemDto polWire1 = pickUnusedWire(wires.politics(), usedHeadlines);
        FinnhubNewsItemDto polWire2 = pickUnusedWire(wires.politics(), usedHeadlines);
        FinnhubNewsItemDto polWire3 = pickUnusedWire(wires.politics(), usedHeadlines);

        String spotlightTicker = pickSpotlightTicker(coverageDate, 0);

        // =========================================================================
        // PAGE 1 : LA UNE (Article principal à fort impact marché + Dépêche clé)
        // =========================================================================
        String heroAssets = heroWire != null ? inferRelatedSymbols(heroWire, "NVDA,AAPL,MSFT,SPY") : "NVDA,AAPL,MSFT,META";
        list.add(article(edition, 1, "HERO", "STOCKS",
                heroWire != null
                        ? cleanHeadline(heroWire.getHeadline(), "BILAN DES 24H DU " + yesterdayFr.toUpperCase(Locale.FRENCH) + " : ACTIONS, TAUX & LIQUIDITÉS")
                        : "BILAN DES 24H DU " + yesterdayFr.toUpperCase(Locale.FRENCH) + " : LES MARCHÉS ARBITRENT CROISSANCE ET TAUX",
                "À LA UNE · ARTICLE MAJEUR DES 24H (" + yesterdayFr.toUpperCase(Locale.FRENCH) + ")",
                heroWire != null && hasText(heroWire.getSummary())
                        ? NewspaperTextSanitizer.smartTruncate(heroWire.getSummary(), 340)
                        : "Retour sur le fait le plus déterminant des 24 heures d'hier (" + yesterdayFr + ") susceptible d'influencer l'ouverture et la liquidité des marchés.",
                buildOpeningArticleBody(drivers, heroWire, yesterdayFr),
                buildWhyMovedFromWireOrDriver(heroWire, topMover, "Les marchés réagissent immédiatement aux annonces macroéconomiques, aux rendements obligataires et aux flux de capitaux."),
                inferImpactDirection(heroWire, topMover != null ? topMover.getChangePct() : BigDecimal.ZERO),
                wireSource(heroWire, "Consensus Macro & Marchés"),
                inferWireSentiment(heroWire, topMover != null ? topMover.getChangePct() : new BigDecimal("1.15")),
                wireSource(heroWire, "Dépêche Finnhub · Bilan 24h"),
                heroWire != null ? "FINNHUB" : "EDITORIAL_SYNTHESIS",
                null, null,
                heroAssets, inferAssetClasses(heroWire, "EQUITY,BOND"),
                topMover != null ? topMover.getChangePct() : new BigDecimal("1.15"),
                resolveWirePhoto(heroWire),
                heroWire != null ? heroWire.getUrl() : null,
                resolvePublishedAt(heroWire, yClose), 1));

        if (sidebarWire != null) {
            NewspaperPriceDriverDto sideDriver = drivers.size() > 1 ? drivers.get(1) : topMover;
            list.add(article(edition, 1, "SIDEBAR", "PRICE_MECHANICS",
                    cleanHeadline(sidebarWire.getHeadline(), "REPÈRES MACRO DES 24H"),
                    "FAIT MARQUANT · " + yesterdayFr.toUpperCase(Locale.FRENCH),
                    hasText(sidebarWire.getSummary())
                            ? NewspaperTextSanitizer.smartTruncate(sidebarWire.getSummary(), 280)
                            : "Dépêche complémentaire des dernières 24 heures pesant sur les anticipations de séance.",
                    buildExtendedWireBody(sidebarWire, yesterdayFr, "Cet événement modifie directement les anticipations de taux, la prime de risque et l'allocation entre valeurs refuges et actifs cycliques."),
                    buildWhyMovedFromWireOrDriver(sidebarWire, sideDriver, "Les cours intègrent rapidement toute surprise sur la croissance, l'inflation ou l'emploi."),
                    inferImpactDirection(sidebarWire, sideDriver != null ? sideDriver.getChangePct() : BigDecimal.ZERO),
                    wireSource(sidebarWire, "Analyse Macro"),
                    inferWireSentiment(sidebarWire, BigDecimal.ZERO),
                    wireSource(sidebarWire, "Finnhub Wire"),
                    "FINNHUB", null, null,
                    inferRelatedSymbols(sidebarWire, "SPY,TLT,GLD"),
                    inferAssetClasses(sidebarWire, "EQUITY,BOND"),
                    sideDriver != null ? sideDriver.getChangePct() : null,
                    resolveWirePhoto(sidebarWire),
                    sidebarWire.getUrl(),
                    resolvePublishedAt(sidebarWire, yClose.minusMinutes(25)), 2));
        } else {
            list.add(article(edition, 1, "SIDEBAR", "PRICE_MECHANICS",
                    "POURQUOI LES COURS ONT BOUGÉ HIER (" + yesterdayFr.toUpperCase(Locale.FRENCH) + ")",
                    "ANATOMIE DES 24H PRÉCÉDENTES",
                    "Décryptage des trois moteurs qui ont expliqué les hausses et baisses enregistrées tout au long de la journée d'hier.",
                    "Sur l'ensemble des 24 heures d'hier (" + yesterdayFr + "), trois forces ont dicté les écarts de cours : le niveau des taux obligataires à 10 ans, l'appétit au risque sur la tech et la crypto, ainsi que les déclarations monétaires et résultats d'entreprises.",
                    "Hausse hier = révisions bénéficiaires ou détente obligataire. Baisse hier = prises de bénéfices, tensions tarifaires ou rebond des rendements.",
                    "NEUTRAL", "Desk Économie Quant",
                    SentimentScore.of("NEUTRAL", "0.6100"),
                    "Rédaction Économique MarketSim", "EDITORIAL_SYNTHESIS",
                    null, null,
                    "AAPL,TLT,GLD,EUR/USD", "EQUITY,BOND,FOREX,COMMODITY",
                    null, null, null, yClose.minusMinutes(25), 2));
        }

        // =========================================================================
        // PAGE 2 : ACTIONS, TECH & CRYPTO-ACTIFS (24H D'HIER)
        // =========================================================================
        NewspaperPriceDriverDto eqDriver = findDriver(drivers, spotlightTicker, "NVDA");
        list.add(article(edition, 2, "LEAD", "STOCKS",
                techWire != null ? cleanHeadline(techWire.getHeadline(), spotlightTicker + " & VALEURS TECH : LE POINT DE LA SÉANCE D'HIER")
                        : "VALEURS LEADERS (" + spotlightTicker + ") : BILAN DES ÉCHANGES DU " + yesterdayFr.toUpperCase(Locale.FRENCH),
                "CAHIER ACTIONS · HIER (" + yesterdayFr.toUpperCase(Locale.FRENCH) + ")",
                techWire != null && hasText(techWire.getSummary())
                        ? NewspaperTextSanitizer.smartTruncate(techWire.getSummary(), 320)
                        : "Analyse de la séance boursière d'hier marquée par les arbitrages sur " + spotlightTicker + ", NVIDIA, Apple et Microsoft.",
                buildExtendedWireBody(techWire, yesterdayFr, "Hier sur les parquets de New York (" + yesterdayFr + "), les investisseurs ont arbitré entre carnets de commandes cloud, semi-conducteurs et rendements du Trésor."),
                buildWhyMovedFromWireOrDriver(techWire, eqDriver, "Les valeurs technologiques évoluent au gré des révisions de marges et des rendements obligataires."),
                inferImpactDirection(techWire, eqDriver != null ? eqDriver.getChangePct() : BigDecimal.ONE),
                "Secteur Actions & Tech US",
                inferWireSentiment(techWire, eqDriver != null ? eqDriver.getChangePct() : BigDecimal.ONE),
                wireSource(techWire, "Finnhub Equity Wire"),
                techWire != null ? "FINNHUB" : "EDITORIAL_SYNTHESIS",
                null, null,
                techWire != null ? inferRelatedSymbols(techWire, spotlightTicker + ",NVDA,AAPL,MSFT") : spotlightTicker + ",NVDA,AAPL,MSFT,META",
                "EQUITY",
                eqDriver != null ? eqDriver.getChangePct() : new BigDecimal("1.42"),
                resolveWirePhoto(techWire),
                techWire != null ? techWire.getUrl() : null,
                resolvePublishedAt(techWire, yClose.minusHours(1)), 1));

        NewspaperPriceDriverDto cryptoDriver = findDriver(drivers, "BINANCE:BTCUSDT", "BINANCE:AVAXUSDT");
        list.add(article(edition, 2, "FEATURE", "CRYPTO",
                cryptoWire != null ? cleanHeadline(cryptoWire.getHeadline(), "CRYPTO 24/7 D'HIER : BITCOIN, ETHEREUM & FLUX SPOT")
                        : "ACTIFS NUMÉRIQUES (" + yesterdayFr.toUpperCase(Locale.FRENCH) + ") : FLUX 24H SUR BTC, ETH & AVAX",
                "CAHIER CRYPTO 24/7 · CYCLES D'HIER",
                cryptoWire != null && hasText(cryptoWire.getSummary())
                        ? NewspaperTextSanitizer.smartTruncate(cryptoWire.getSummary(), 320)
                        : "Au cours des 24 heures continues d'hier, Bitcoin, Ethereum et Avalanche ont réagi aux entrées ETF et à la liquidité dollar.",
                buildExtendedWireBody(cryptoWire, yesterdayFr, "Cotés en continu 24h/24 durant la journée d'hier (" + yesterdayFr + "), Bitcoin (« BTC »), Ethereum (« ETH ») et Avalanche (« AVAX ») ont absorbé en temps réel les flux spot et la dynamique des taux américains."),
                buildWhyMovedFromWireOrDriver(cryptoWire, cryptoDriver, "Les actifs numériques amplifient les variations de liquidité globale, les flux ETF et les mouvements du Dollar."),
                inferImpactDirection(cryptoWire, cryptoDriver != null ? cryptoDriver.getChangePct() : BigDecimal.ZERO),
                "Marché Actifs Numériques",
                inferWireSentiment(cryptoWire, cryptoDriver != null ? cryptoDriver.getChangePct() : new BigDecimal("0.85")),
                wireSource(cryptoWire, "Binance & Finnhub Crypto Wire"),
                cryptoWire != null ? "FINNHUB" : "EDITORIAL_SYNTHESIS",
                null, null,
                "BINANCE:BTCUSDT,BINANCE:ETHUSDT,BINANCE:AVAXUSDT", "CRYPTO",
                cryptoDriver != null ? cryptoDriver.getChangePct() : new BigDecimal("2.18"),
                resolveWirePhoto(cryptoWire),
                cryptoWire != null ? cryptoWire.getUrl() : null,
                resolvePublishedAt(cryptoWire, yClose.minusHours(2)), 2));

        // =========================================================================
        // PAGE 3 : DEVISES FOREX, OBLIGATIONS & MATIÈRES PREMIÈRES
        // =========================================================================
        NewspaperPriceDriverDto fxDriver = findDriver(drivers, "EUR/USD", "USD/JPY");
        list.add(article(edition, 3, "LEAD", "FOREX",
                fxWire != null ? cleanHeadline(fxWire.getHeadline(), "CHANGES INTERBANCAIRES D'HIER : L'ARBITRAGE FED / BCE")
                        : "DEVISES FOREX DU " + yesterdayFr.toUpperCase(Locale.FRENCH) + " : DIFFÉRENTIEL DE TAUX & DOLLAR",
                "DEVISES FOREX · MARCHÉ 24H D'HIER",
                fxWire != null && hasText(fxWire.getSummary())
                        ? NewspaperTextSanitizer.smartTruncate(fxWire.getSummary(), 300)
                        : "Bilan des mouvements de devises observés hier sur EUR/USD et les grandes paires du G10 face au différentiel de taux.",
                buildExtendedWireBody(fxWire, yesterdayFr, "Sur le marché des changes durant les 24 heures d'hier (" + yesterdayFr + "), chaque devise s'est ajustée au gré des statistiques macroéconomiques et des écarts de rendement attendus entre Fed et BCE."),
                buildWhyMovedFromWireOrDriver(fxWire, fxDriver, "Une devise progresse quand ses rendements réels relatifs s'améliorent ou lorsque les chiffres d'emploi surprennent."),
                inferImpactDirection(fxWire, fxDriver != null ? fxDriver.getChangePct() : BigDecimal.ZERO),
                "Cambistes & Banques Centrales",
                inferWireSentiment(fxWire, fxDriver != null ? fxDriver.getChangePct() : new BigDecimal("-0.25")),
                wireSource(fxWire, "BCE / Interbank FX Desk"),
                fxWire != null ? "FINNHUB" : "EDITORIAL_SYNTHESIS",
                null, null,
                "EUR/USD,USD/JPY,GBP/USD", "FOREX",
                fxDriver != null ? fxDriver.getChangePct() : new BigDecimal("-0.28"),
                resolveWirePhoto(fxWire),
                fxWire != null ? fxWire.getUrl() : null,
                resolvePublishedAt(fxWire, yClose.minusHours(3)), 1));

        NewspaperPriceDriverDto bondDriver = findDriver(drivers, "TLT", "IEF");
        if (bondWire != null) {
            list.add(article(edition, 3, "FEATURE", "BONDS",
                    cleanHeadline(bondWire.getHeadline(), "MARCHÉ OBLIGATAIRE & RENDEMENTS SOUVERAINS"),
                    "DETTE SOUVERAINE · TAUX LONG TERME",
                    hasText(bondWire.getSummary()) ? NewspaperTextSanitizer.smartTruncate(bondWire.getSummary(), 280)
                            : "Mouvements sur les obligations d'État et la courbe des taux américains observés hier.",
                    buildExtendedWireBody(bondWire, yesterdayFr, "Lorsque les rendements à 10 ans s'écartent de leur équilibre, les obligations longues (« TLT ») réagissent mécaniquement en sens inverse tout en redessinant la valorisation des actions."),
                    buildWhyMovedFromWireOrDriver(bondWire, bondDriver, "Le prix d'une obligation évolue à l'inverse de son rendement attendu."),
                    inferImpactDirection(bondWire, bondDriver != null ? bondDriver.getChangePct() : BigDecimal.ZERO),
                    wireSource(bondWire, "Desk Taux & Obligations"),
                    inferWireSentiment(bondWire, bondDriver != null ? bondDriver.getChangePct() : BigDecimal.ZERO),
                    wireSource(bondWire, "Finnhub Bond Wire"),
                    "FINNHUB", null, null,
                    "TLT,IEF,SHY", "BOND",
                    bondDriver != null ? bondDriver.getChangePct() : null,
                    resolveWirePhoto(bondWire),
                    bondWire.getUrl(),
                    resolvePublishedAt(bondWire, yClose.minusHours(4)), 2));
        } else {
            NewspaperEditorialCatalog.ThemeVariant bondTheme = NewspaperEditorialCatalog.pickBondVariant(coverageDate);
            list.add(articleFromVariant(edition, 3, "FEATURE", "BONDS", bondTheme,
                    bondDriver != null ? bondDriver.getSymbol() + " (" + fmtPct(bondDriver.getChangePct()) + ") : " + bondDriver.getCausalExplanation()
                            : "Les obligations montent quand la détente des taux domine et reculent face au risque inflationniste.",
                    bondDriver != null ? bondDriver.getChangePct() : new BigDecimal(bondTheme.defaultMovePct()),
                    "Desk Taux & Obligations (" + yesterdayFr + ")",
                    yClose.minusHours(4), 2));
        }

        NewspaperPriceDriverDto goldDriver = findDriver(drivers, "GLD", "USO");
        if (cmdWire != null) {
            list.add(article(edition, 3, "SIDEBAR", "COMMODITIES",
                    cleanHeadline(cmdWire.getHeadline(), "MATIÈRES PREMIÈRES : ÉNERGIE & MÉTAUX PRÉCIEUX"),
                    "MATIÈRES PREMIÈRES · BRUT & OR",
                    hasText(cmdWire.getSummary()) ? NewspaperTextSanitizer.smartTruncate(cmdWire.getSummary(), 280)
                            : "Point complet des 24 heures sur le pétrole, le cuivre et l'Or physique.",
                    buildExtendedWireBody(cmdWire, yesterdayFr, "Les matières premières réagissent instantanément aux risques d'approvisionnement géopolitiques, au niveau du Dollar et à la demande industrielle mondiale."),
                    buildWhyMovedFromWireOrDriver(cmdWire, goldDriver, "Toute menace sur l'offre énergétique dope le brut et ravive les achats refuges sur l'Or."),
                    inferImpactDirection(cmdWire, goldDriver != null ? goldDriver.getChangePct() : BigDecimal.ZERO),
                    wireSource(cmdWire, "Observatoire Matières Premières"),
                    inferWireSentiment(cmdWire, goldDriver != null ? goldDriver.getChangePct() : BigDecimal.ZERO),
                    wireSource(cmdWire, "Finnhub Commodities Wire"),
                    "FINNHUB", null, null,
                    "GLD,USO,CPER", "COMMODITY",
                    goldDriver != null ? goldDriver.getChangePct() : null,
                    resolveWirePhoto(cmdWire),
                    cmdWire.getUrl(),
                    resolvePublishedAt(cmdWire, yClose.minusHours(5)), 3));
        } else {
            NewspaperEditorialCatalog.ThemeVariant cmdTheme = NewspaperEditorialCatalog.pickCommodityVariant(coverageDate);
            list.add(articleFromVariant(edition, 3, "SIDEBAR", "COMMODITIES", cmdTheme,
                    goldDriver != null ? goldDriver.getSymbol() + " (" + fmtPct(goldDriver.getChangePct()) + ") : " + goldDriver.getCausalExplanation()
                            : "L'Or profite des achats refuges et d'une baisse des taux réels.",
                    goldDriver != null ? goldDriver.getChangePct() : new BigDecimal(cmdTheme.defaultMovePct()),
                    "Observatoire Matières Premières (" + yesterdayFr + ")",
                    yClose.minusHours(5), 3));
        }

        // =========================================================================
        // PAGE 4 : POLITIQUE, BANQUES CENTRALES & GÉOPOLITIQUE
        // =========================================================================
        addPoliticsSlot(list, edition, coverageDate, yesterdayFr, yClose.minusHours(6), 1, "LEAD",
                polWire1, NewspaperEditorialCatalog.pickPoliticsPositiveVariant(coverageDate));
        addPoliticsSlot(list, edition, coverageDate, yesterdayFr, yClose.minusHours(7), 2, "FEATURE",
                polWire2, NewspaperEditorialCatalog.pickPoliticsNegativeVariant(coverageDate));
        addPoliticsSlot(list, edition, coverageDate, yesterdayFr, yClose.minusHours(8), 3, "SIDEBAR",
                polWire3, NewspaperEditorialCatalog.pickPoliticsMixedVariant(coverageDate));

        // =========================================================================
        // PAGE 5 : TÉLÉGRAPHE FINANCIER & DÉPÊCHES FLASH (Vrais fils Finnhub priorisés)
        // =========================================================================
        List<NewspaperEditorialCatalog.ThemeVariant> fallbackTweets = NewspaperEditorialCatalog.pickFourTwitterVariants(coverageDate);
        for (int i = 0; i < 4; i++) {
            FinnhubNewsItemDto flash = pickUnusedWire(wires.flashes(), usedHeadlines);
            if (flash != null) {
                list.add(article(edition, 5, i == 0 ? "LEAD" : "DISPATCH", "TWITTER_REWORKED",
                        cleanHeadline(flash.getHeadline(), "FLASH MARCHÉS"),
                        "DÉPÊCHE FLASH · " + wireSource(flash, "FINNHUB").toUpperCase(Locale.ROOT),
                        hasText(flash.getSummary())
                                ? NewspaperTextSanitizer.smartTruncate(flash.getSummary(), 240)
                                : "Alerte temps réel captée durant la session des dernières 24 heures.",
                        buildExtendedWireBody(flash, yesterdayFr, "Dépêche issue des flux de marché en continu, sélectionnée pour son influence immédiate sur la volatilité et le sentiment des investisseurs."),
                        "Alerte de marché susceptible de provoquer des ajustements rapides de positions.",
                        inferImpactDirection(flash, BigDecimal.ZERO),
                        wireSource(flash, "Finnhub Flash Desk"),
                        inferWireSentiment(flash, BigDecimal.ZERO),
                        wireSource(flash, "Fil Flash Marchés") + " (" + yesterdayFr + ")",
                        "FINNHUB", null, null,
                        inferRelatedSymbols(flash, "SPY,NVDA,BINANCE:BTCUSDT"),
                        inferAssetClasses(flash, "EQUITY,CRYPTO"),
                        null,
                        resolveWirePhoto(flash),
                        flash.getUrl(),
                        resolvePublishedAt(flash, yClose.minusHours(8 + i)),
                        i + 1));
            } else {
                NewspaperEditorialCatalog.ThemeVariant tw = fallbackTweets.get(i);
                list.add(article(edition, 5, i == 0 ? "LEAD" : "DISPATCH", "TWITTER_REWORKED",
                        tw.headline(), tw.kicker(), tw.summary(), tw.body(), tw.whyMoved(),
                        tw.impact(), tw.actor(),
                        SentimentScore.of(tw.sentimentLabel(), tw.sentimentScore()),
                        "Télégraphe Social · Réseau X (" + yesterdayFr + ")",
                        "TWITTER",
                        tw.twitterHandle(), tw.originalTweet(),
                        tw.symbols(), tw.assetClasses(),
                        new BigDecimal(tw.defaultMovePct()),
                        null, null,
                        yClose.minusHours(8 + i), i + 1));
            }
        }

        // =========================================================================
        // PAGE 6 : DOSSIER FINAL & CAUSALITÉS DES PRIX
        // =========================================================================
        String closingLeadSummary = heroWire != null
                ? "Synthèse autour du fait dominant (« " + NewspaperTextSanitizer.smartTruncate(heroWire.getHeadline(), 95) + " ») et des moteurs qui expliquent les variations observées sur vos actifs."
                : "Comment relier instantanément politique, taux obligataires, devises, crypto et nouvelles d'hier avant de passer un ordre aujourd'hui.";
        list.add(article(edition, 6, "LEAD", "PRICE_MECHANICS",
                "SYNTHÈSE DES 24H DU " + yesterdayFr.toUpperCase(Locale.FRENCH) + " : LIRE LES MOUVEMENTS AVANT D'AGIR",
                "DOSSIER PÉDAGOGIQUE · BILAN D'HIER POUR LA SÉANCE D'AUJOURD'HUI",
                closingLeadSummary,
                "Au sortir des 24 heures d'hier (" + yesterdayFr + "), la lecture croisée de cinq repères évite les erreurs d'impulsion à l'ouverture : (1) orientation des taux longs 10 ans ; (2) tendance du Dollar et de l'EUR/USD ; (3) impact géopolitique ou réglementaire dominant ; (4) sentiment FinBERT des dépêches réelles ; et (5) respect des plafonds de vos cartes Portefeuille.",
                "Permet au trader de préparer sa séance en s'appuyant sur l'article majeur à la Une et les faits confirmés des 24 heures précédentes.",
                "NEUTRAL", "Comité Éditorial & Risk Desk",
                SentimentScore.of("POSITIVE", "0.7500"),
                "La Gazette des Marchés · Bilan J-1", "EDITORIAL_SYNTHESIS",
                null, null,
                "AAPL,NVDA,BINANCE:BTCUSDT,TLT,EUR/USD,GLD", "EQUITY,CRYPTO,BOND,FOREX,COMMODITY",
                null, null, null,
                coverageDate.atTime(23, 45), 1));

        return list;
    }

    private void addPoliticsSlot(
            List<NewspaperArticle> list,
            DailyNewspaperEdition edition,
            LocalDate coverageDate,
            String yesterdayFr,
            LocalDateTime defaultPublishedAt,
            int sortOrder,
            String slot,
            FinnhubNewsItemDto wire,
            NewspaperEditorialCatalog.ThemeVariant fallbackVariant
    ) {
        if (wire != null) {
            SentimentScore sent = inferWireSentiment(wire, BigDecimal.ZERO);
            String polImpact = inferImpactDirection(wire, "POSITIVE".equals(sent.label()) ? BigDecimal.ONE
                    : "NEGATIVE".equals(sent.label()) ? BigDecimal.ONE.negate() : BigDecimal.ZERO);
            list.add(article(edition, 4, slot, "POLITICS",
                    cleanHeadline(wire.getHeadline(), fallbackVariant.headline()),
                    "GÉOPOLITIQUE & DÉCISIONS PUBLIQUES · " + ("POSITIVE".equals(polImpact) ? "EFFET POSITIF" : "NEGATIVE".equals(polImpact) ? "EFFET NÉGATIF" : "EFFET MIXTE"),
                    hasText(wire.getSummary())
                            ? NewspaperTextSanitizer.smartTruncate(wire.getSummary(), 300)
                            : fallbackVariant.summary(),
                    buildExtendedWireBody(wire, yesterdayFr, fallbackVariant.body()),
                    "POSITIVE".equals(polImpact)
                            ? "Signal favorable aux actifs risqués et à la détente de la prime de risque."
                            : "NEGATIVE".equals(polImpact)
                            ? "Fait susceptible d'alimenter l'aversion au risque, les achats refuges ou la tension sur les matières premières."
                            : "Effet sélectif selon l'exposition sectorielle aux taux, à l'énergie et aux régulations.",
                    polImpact, wireSource(wire, fallbackVariant.actor()),
                    sent,
                    wireSource(wire, "Dépêche Géopolitique & Trésor"),
                    "FINNHUB", null, null,
                    inferRelatedSymbols(wire, fallbackVariant.symbols()),
                    inferAssetClasses(wire, fallbackVariant.assetClasses()),
                    null,
                    resolveWirePhoto(wire),
                    wire.getUrl(),
                    resolvePublishedAt(wire, defaultPublishedAt), sortOrder));
        } else {
            list.add(articleFromVariant(edition, 4, slot, "POLITICS", fallbackVariant, fallbackVariant.whyMoved(),
                    new BigDecimal(fallbackVariant.defaultMovePct()), "Chronique Politique & Banques Centrales",
                    defaultPublishedAt, sortOrder));
        }
    }

    private NewspaperEditionDto resolveLocalizedDto(DailyNewspaperEdition entity, String lang) {
        String normalizedLang = NewspaperTranslationService.normalizeLang(lang);
        Map<String, LocalizedEditionPack> translations = readTranslations(entity.getTranslationsJson());
        LocalizedEditionPack pack = translations.get(normalizedLang);

        if (pack == null || !matchesArticles(pack, entity.getArticles()) || !isPackProperlyTranslated(pack, entity, normalizedLang)) {
            // Translate outside DB transaction so network I/O never holds a DB lock
            pack = buildLocalizedPack(entity, normalizedLang);
            if (isPackProperlyTranslated(pack, entity, normalizedLang)) {
                final LocalizedEditionPack readyPack = pack;
                final LocalDate edDate = entity.getEditionDate();
                executeInNewTransaction(() -> {
                    DailyNewspaperEdition managed = editionRepository.findWithArticlesByEditionDate(edDate).orElse(entity);
                    Map<String, LocalizedEditionPack> freshMap = readTranslations(managed.getTranslationsJson());
                    freshMap.put(normalizedLang, readyPack);
                    managed.setTranslationsJson(writeTranslations(freshMap));
                    editionRepository.save(managed);
                    return null;
                });
            }
        }

        return applyLocalizedPack(entity, pack, normalizedLang);
    }

    /**
     * Ensures we never poison translations_json with stale v1 packs or partially untranslated
     * fallbacks when an external translation API timed out or was rate-limited.
     */
    private boolean isPackProperlyTranslated(LocalizedEditionPack pack, DailyNewspaperEdition entity, String lang) {
        if (pack == null || pack.version() < LOCALIZED_PACK_VERSION) return false;
        List<LocalizedArticlePack> arts = pack.articles();

        if (NewspaperTranslationService.LANG_AR.equals(lang)) {
            if (!NewspaperTranslationService.isPredominantlyArabic(pack.frontHeadline())) {
                return false;
            }
            if (hasText(pack.frontSubheadline()) && !NewspaperTranslationService.containsArabicScript(pack.frontSubheadline())) {
                return false;
            }
            if (hasText(pack.frontLeadStory()) && !NewspaperTranslationService.containsArabicScript(pack.frontLeadStory())) {
                return false;
            }
            if (arts == null || arts.isEmpty()) return true;
            long nonEmptyHeadlines = arts.stream().filter(a -> hasText(a.headline())).count();
            long arabicHeadlines = arts.stream()
                    .filter(a -> NewspaperTranslationService.isPredominantlyArabic(a.headline()))
                    .count();
            if (nonEmptyHeadlines > 0 && arabicHeadlines * 5 < nonEmptyHeadlines * 4) {
                return false;
            }
            long nonEmptySummaries = arts.stream().filter(a -> hasText(a.summary())).count();
            long arabicSummaries = arts.stream()
                    .filter(a -> NewspaperTranslationService.isPredominantlyArabic(a.summary()))
                    .count();
            return nonEmptySummaries == 0 || (arabicSummaries * 4 >= nonEmptySummaries * 3);
        }

        if (NewspaperTranslationService.LANG_FR.equals(lang)) {
            String srcFront = NewspaperTextSanitizer.sanitize(entity.getFrontHeadline());
            if (NewspaperTranslationService.isLikelyEnglish(srcFront) && !NewspaperTranslationService.isLikelyFrench(srcFront)) {
                String trFront = NewspaperTextSanitizer.sanitize(pack.frontHeadline());
                if (trFront.equalsIgnoreCase(srcFront) || (NewspaperTranslationService.isLikelyEnglish(trFront) && !NewspaperTranslationService.isLikelyFrench(trFront))) {
                    return false;
                }
            }
            List<NewspaperArticle> srcArts = entity.getArticles();
            if (srcArts != null && arts != null && srcArts.size() == arts.size()) {
                long enSourceHeadlines = 0;
                long translatedToFr = 0;
                for (int i = 0; i < srcArts.size(); i++) {
                    String sH = NewspaperTextSanitizer.sanitize(srcArts.get(i).getHeadline());
                    String tH = NewspaperTextSanitizer.sanitize(arts.get(i).headline());
                    if (NewspaperTranslationService.isLikelyEnglish(sH) && !NewspaperTranslationService.isLikelyFrench(sH)) {
                        enSourceHeadlines++;
                        if (!tH.equalsIgnoreCase(sH) && !(NewspaperTranslationService.isLikelyEnglish(tH) && !NewspaperTranslationService.isLikelyFrench(tH))) {
                            translatedToFr++;
                        }
                    }
                }
                if (enSourceHeadlines > 0 && translatedToFr * 4 < enSourceHeadlines * 3) {
                    return false;
                }
            }
            return true;
        }

        if (NewspaperTranslationService.LANG_EN.equals(lang)) {
            if (hasText(pack.frontSubheadline()) && (pack.frontSubheadline().contains("À la Une") || pack.frontSubheadline().contains("Actif clé"))) {
                return false;
            }
            if (hasText(pack.frontLeadStory()) && pack.frontLeadStory().contains("Par son poids macroéconomique")) {
                return false;
            }
            if (arts != null) {
                for (LocalizedArticlePack a : arts) {
                    if (hasText(a.kicker()) && (a.kicker().contains("CAHIER ACTIONS") || a.kicker().contains("À LA UNE")
                            || a.kicker().contains("GÉOPOLITIQUE") || a.kicker().contains("FAIT MARQUANT") || a.kicker().contains("DÉPÊCHE FLASH"))) {
                        return false;
                    }
                    if (hasText(a.whyPriceMoved()) && (a.whyPriceMoved().contains("Prises de bénéfices") || a.whyPriceMoved().contains("Prises de profits"))) {
                        return false;
                    }
                }
            }
            return true;
        }
        return true;
    }

    private LocalizedEditionPack buildLocalizedPack(DailyNewspaperEdition entity, String lang) {
        LocalDate cov = entity.getCoverageDate() != null ? entity.getCoverageDate() : entity.getEditionDate().minusDays(1);
        List<NewspaperPriceDriverDto> baseDrivers = deserializeDrivers(entity.getPriceDriversJson());
        NewspaperPriceDriverDto topMover = baseDrivers.isEmpty() ? null : baseDrivers.get(0);
        List<NewspaperArticle> articles = entity.getArticles() != null ? entity.getArticles() : Collections.emptyList();

        // 1. Decompose front subheadline & lead story so French boilerplate is never mixed with English wires
        String rawSub = NewspaperTextSanitizer.sanitize(entity.getFrontSubheadline());
        String cleanSubCore = LEGACY_FRONT_PREFIX.matcher(rawSub).replaceFirst("").trim();
        String extractedKeySym = topMover != null ? topMover.getSymbol() : null;
        String extractedKeyPct = topMover != null ? fmtPct(topMover.getChangePct()) : null;
        boolean hadKeyAssetTag = false;
        java.util.regex.Matcher keyMatcher = LEGACY_KEY_ASSET_SUFFIX.matcher(cleanSubCore);
        if (keyMatcher.find()) {
            extractedKeySym = keyMatcher.group(1);
            extractedKeyPct = keyMatcher.group(2);
            cleanSubCore = cleanSubCore.substring(0, keyMatcher.start()).trim();
            hadKeyAssetTag = true;
        }

        String rawLead = NewspaperTextSanitizer.sanitize(entity.getFrontLeadStory());
        boolean hadFrontImpactNote = rawLead.contains("Par son poids macroéconomique");
        String cleanLeadCore = hadFrontImpactNote
                ? LEGACY_FRONT_IMPACT_SUFFIX.matcher(rawLead).replaceFirst("").trim()
                : rawLead;

        // 2. Collect ONLY genuine dynamic texts for HTTP translation (templates are resolved natively -> 60% fewer calls)
        List<String> textsToTranslate = new ArrayList<>();
        textsToTranslate.add(NewspaperTextSanitizer.sanitize(entity.getFrontHeadline()));
        if (hasText(cleanSubCore)) textsToTranslate.add(cleanSubCore);
        if (hasText(cleanLeadCore)) textsToTranslate.add(cleanLeadCore);

        List<NewspaperLocalizedTemplates.BodySplit> bodySplits = new ArrayList<>(articles.size());
        List<String> templateWhyList = new ArrayList<>(articles.size());

        for (NewspaperArticle a : articles) {
            boolean isClosing = "PRICE_MECHANICS".equalsIgnoreCase(a.getCategory()) && a.getPageNumber() == 6;
            NewspaperLocalizedTemplates.BodySplit bSplit = NewspaperLocalizedTemplates.splitFrenchContextSuffix(a.getBody());
            bodySplits.add(bSplit);

            String templatedWhy = NewspaperLocalizedTemplates.localizeWhyMovedIfTemplate(
                    a.getWhyPriceMoved(), a.getPoliticalImpact(), lang
            );
            templateWhyList.add(templatedWhy);

            if (isClosing) {
                continue; // Page 6 closing synthesis is generated 100% natively in FR/EN/AR
            }

            textsToTranslate.add(NewspaperTextSanitizer.sanitize(a.getHeadline()));
            textsToTranslate.add(NewspaperTextSanitizer.sanitize(a.getSummary()));
            if (hasText(bSplit.wirePart())) {
                textsToTranslate.add(bSplit.wirePart());
            }
            if (templatedWhy == null && hasText(a.getWhyPriceMoved())) {
                textsToTranslate.add(NewspaperTextSanitizer.sanitize(a.getWhyPriceMoved()));
            }
            if (hasText(a.getPoliticalActor()) && !NewspaperLocalizedTemplates.isKnownEditorialLabel(a.getPoliticalActor())) {
                textsToTranslate.add(NewspaperLocalizedTemplates.stripTrailingDate(a.getPoliticalActor()));
            }
            if (hasText(a.getSourceName()) && !NewspaperLocalizedTemplates.isKnownEditorialLabel(a.getSourceName())) {
                textsToTranslate.add(NewspaperLocalizedTemplates.stripTrailingDate(a.getSourceName()));
            }
            if (hasText(a.getOriginalTweetExcerpt())) {
                textsToTranslate.add(NewspaperTextSanitizer.sanitize(a.getOriginalTweetExcerpt()));
            }
        }

        // 3. Batch-translate only the dynamic strings via resilient 3-provider engine
        Map<String, String> trMap = translationService.translateAll(textsToTranslate, lang);

        String localizedFrontHeadline = tr(trMap, entity.getFrontHeadline());

        String localizedFrontSubheadline;
        if (hasText(cleanSubCore)) {
            String trCore = tr(trMap, cleanSubCore);
            localizedFrontSubheadline = (hadKeyAssetTag && extractedKeySym != null)
                    ? trCore + " · " + NewspaperLocalizedTemplates.localizeKeyAssetTag(extractedKeySym, extractedKeyPct, lang)
                    : trCore;
        } else {
            localizedFrontSubheadline = extractedKeySym != null
                    ? NewspaperLocalizedTemplates.localizeKeyAssetTag(extractedKeySym, extractedKeyPct, lang)
                    : "";
        }

        String localizedFrontLeadStory;
        if (hadFrontImpactNote) {
            String trLeadCore = hasText(cleanLeadCore) ? tr(trMap, cleanLeadCore) : "";
            String impactNote = NewspaperLocalizedTemplates.localizeFrontImpactNote(cov, extractedKeySym, extractedKeyPct, lang);
            localizedFrontLeadStory = hasText(trLeadCore) ? trLeadCore + "\n\n" + impactNote : impactNote;
        } else {
            localizedFrontLeadStory = tr(trMap, cleanLeadCore);
        }

        // 4. Native localized price-driver causal explanations (zero HTTP calls)
        List<String> translatedDriverExplanations = baseDrivers.stream()
                .map(d -> NewspaperLocalizedTemplates.explainMoveForSymbol(
                        AssetClass.fromSymbol(d.getSymbol()), d.getChangePct(), lang))
                .collect(Collectors.toList());

        // 5. Assemble pure-language article packs
        List<LocalizedArticlePack> localizedArticles = new ArrayList<>(articles.size());
        for (int i = 0; i < articles.size(); i++) {
            NewspaperArticle a = articles.get(i);
            boolean isClosing = "PRICE_MECHANICS".equalsIgnoreCase(a.getCategory()) && a.getPageNumber() == 6;

            String localizedKicker = NewspaperLocalizedTemplates.localizeKicker(
                    a.getCategory(), a.getColumnSlot(), a.getPoliticalImpact(), cov, a.getSourceName(), lang
            );
            String localizedActor = resolveLocalizedLabel(a.getPoliticalActor(), trMap, lang);
            String localizedSource = resolveLocalizedLabel(a.getSourceName(), trMap, lang);

            if (isClosing) {
                localizedArticles.add(new LocalizedArticlePack(
                        i,
                        NewspaperLocalizedTemplates.localizeClosingHeadline(cov, lang),
                        localizedKicker,
                        NewspaperLocalizedTemplates.localizeClosingSummary(localizedFrontHeadline, lang),
                        NewspaperLocalizedTemplates.localizeClosingBody(cov, lang),
                        NewspaperLocalizedTemplates.localizeClosingWhyMoved(lang),
                        localizedActor,
                        localizedSource,
                        null
                ));
                continue;
            }

            NewspaperLocalizedTemplates.BodySplit bSplit = bodySplits.get(i);
            String localizedBody;
            if (bSplit.hadFrenchContextNote()) {
                String trWire = hasText(bSplit.wirePart()) ? tr(trMap, bSplit.wirePart()) : "";
                String ctxNote = NewspaperLocalizedTemplates.localizeContextNoteForCategory(
                        a.getCategory(), a.getColumnSlot(), cov, lang
                );
                localizedBody = hasText(trWire) ? trWire + "\n\n" + ctxNote : ctxNote;
            } else {
                localizedBody = tr(trMap, bSplit.wirePart());
            }

            String templatedWhy = templateWhyList.get(i);
            String localizedWhy = templatedWhy != null ? templatedWhy : tr(trMap, a.getWhyPriceMoved());

            localizedArticles.add(new LocalizedArticlePack(
                    i,
                    tr(trMap, a.getHeadline()),
                    localizedKicker,
                    tr(trMap, a.getSummary()),
                    localizedBody,
                    localizedWhy,
                    localizedActor,
                    localizedSource,
                    tr(trMap, a.getOriginalTweetExcerpt())
            ));
        }

        String masthead = switch (lang) {
            case NewspaperTranslationService.LANG_EN -> MASTHEAD_EN;
            case NewspaperTranslationService.LANG_AR -> MASTHEAD_AR;
            default -> MASTHEAD_FR;
        };

        return new LocalizedEditionPack(
                LOCALIZED_PACK_VERSION,
                masthead,
                buildBannerKicker(entity.getEditionDate(), cov, entity.getEditionNumber(), entity.getMarketClimate(), lang),
                localizedFrontHeadline,
                localizedFrontSubheadline,
                localizedFrontLeadStory,
                translatedDriverExplanations,
                localizedArticles
        );
    }

    private String resolveLocalizedLabel(String raw, Map<String, String> trMap, String lang) {
        if (!hasText(raw)) return raw;
        if (NewspaperLocalizedTemplates.isKnownEditorialLabel(raw)) {
            return NewspaperLocalizedTemplates.localizeEditorialLabel(raw, lang);
        }
        String base = NewspaperLocalizedTemplates.stripTrailingDate(raw);
        if (NewspaperTranslationService.LANG_AR.equals(lang)) {
            return tr(trMap, base);
        }
        if (NewspaperTranslationService.LANG_EN.equals(lang) && NewspaperTranslationService.isLikelyFrench(base)) {
            return tr(trMap, base);
        }
        if (NewspaperTranslationService.LANG_FR.equals(lang) && NewspaperTranslationService.isLikelyEnglish(base)) {
            return tr(trMap, base);
        }
        return base;
    }

    private String tr(Map<String, String> trMap, String original) {
        if (!hasText(original)) return original;
        String clean = NewspaperTextSanitizer.sanitize(original);
        String translated = trMap.get(clean);
        return hasText(translated) ? translated : clean;
    }

    private NewspaperEditionDto applyLocalizedPack(DailyNewspaperEdition e, LocalizedEditionPack pack, String lang) {
        List<NewspaperArticle> entities = e.getArticles() != null ? e.getArticles() : Collections.emptyList();
        List<NewspaperArticleDto> articleDtos = new ArrayList<>(entities.size());
        for (int i = 0; i < entities.size(); i++) {
            NewspaperArticle a = entities.get(i);
            LocalizedArticlePack lap = (pack.articles() != null && i < pack.articles().size()) ? pack.articles().get(i) : null;
            String photo = NewspaperTextSanitizer.isValidRealPhotoUrl(a.getImageUrl()) ? a.getImageUrl() : null;

            articleDtos.add(NewspaperArticleDto.builder()
                    .id(a.getId())
                    .pageNumber(a.getPageNumber())
                    .columnSlot(a.getColumnSlot())
                    .category(a.getCategory())
                    .headline(lap != null && hasText(lap.headline()) ? lap.headline() : NewspaperTextSanitizer.sanitize(a.getHeadline()))
                    .kicker(lap != null && hasText(lap.kicker()) ? lap.kicker() : NewspaperTextSanitizer.sanitize(a.getKicker()))
                    .summary(lap != null && hasText(lap.summary()) ? lap.summary() : NewspaperTextSanitizer.sanitize(a.getSummary()))
                    .body(lap != null && hasText(lap.body()) ? lap.body() : NewspaperTextSanitizer.sanitize(a.getBody()))
                    .whyPriceMoved(lap != null && hasText(lap.whyPriceMoved()) ? lap.whyPriceMoved() : NewspaperTextSanitizer.sanitize(a.getWhyPriceMoved()))
                    .politicalImpact(a.getPoliticalImpact())
                    .politicalActor(lap != null && hasText(lap.politicalActor()) ? lap.politicalActor() : NewspaperLocalizedTemplates.localizeEditorialLabel(a.getPoliticalActor(), lang))
                    .sentimentLabel(a.getSentimentLabel())
                    .sentimentScore(a.getSentimentScore())
                    .sourceName(lap != null && hasText(lap.sourceName()) ? lap.sourceName() : NewspaperLocalizedTemplates.localizeEditorialLabel(a.getSourceName(), lang))
                    .sourceType(a.getSourceType())
                    .twitterHandle(a.getTwitterHandle())
                    .originalTweetExcerpt(lap != null && hasText(lap.originalTweetExcerpt()) ? lap.originalTweetExcerpt() : NewspaperTextSanitizer.sanitize(a.getOriginalTweetExcerpt()))
                    .relatedSymbols(splitCsv(a.getRelatedSymbols()))
                    .affectedAssetClasses(splitCsv(a.getAffectedAssetClasses()))
                    .priceMovePct(a.getPriceMovePct())
                    .imageUrl(photo)
                    .externalUrl(a.getExternalUrl())
                    .publishedAt(a.getPublishedAt())
                    .build());
        }

        List<NewspaperPriceDriverDto> drivers = deserializeDrivers(e.getPriceDriversJson());
        if (pack.driverExplanations() != null) {
            for (int i = 0; i < Math.min(drivers.size(), pack.driverExplanations().size()); i++) {
                String exp = pack.driverExplanations().get(i);
                if (hasText(exp)) {
                    drivers.get(i).setCausalExplanation(exp);
                }
            }
        }

        LocalDate cov = e.getCoverageDate() != null ? e.getCoverageDate() : e.getEditionDate().minusDays(1);
        return NewspaperEditionDto.builder()
                .id(e.getId())
                .editionDate(e.getEditionDate())
                .coverageDate(cov)
                .editionNumber(e.getEditionNumber())
                .mastheadTitle(hasText(pack.mastheadTitle()) ? pack.mastheadTitle() : e.getMastheadTitle())
                .bannerKicker(hasText(pack.bannerKicker()) ? pack.bannerKicker() : e.getBannerKicker())
                .frontHeadline(hasText(pack.frontHeadline()) ? pack.frontHeadline() : NewspaperTextSanitizer.sanitize(e.getFrontHeadline()))
                .frontSubheadline(hasText(pack.frontSubheadline()) ? pack.frontSubheadline() : NewspaperTextSanitizer.sanitize(e.getFrontSubheadline()))
                .frontLeadStory(hasText(pack.frontLeadStory()) ? pack.frontLeadStory() : NewspaperTextSanitizer.sanitize(e.getFrontLeadStory()))
                .marketClimate(e.getMarketClimate())
                .language(lang)
                .totalPages(TOTAL_PAGES)
                .generatedAt(e.getGeneratedAt())
                .priceDrivers(drivers)
                .articles(articleDtos)
                .build();
    }

    private boolean matchesArticles(LocalizedEditionPack pack, List<NewspaperArticle> articles) {
        int entityCount = articles != null ? articles.size() : 0;
        int packCount = pack.articles() != null ? pack.articles().size() : 0;
        return entityCount == packCount;
    }

    private Map<String, LocalizedEditionPack> readTranslations(String json) {
        if (!hasText(json)) return new LinkedHashMap<>();
        try {
            Map<String, LocalizedEditionPack> parsed = objectMapper.readValue(json, new TypeReference<>() {});
            return parsed != null ? new LinkedHashMap<>(parsed) : new LinkedHashMap<>();
        } catch (Exception e) {
            return new LinkedHashMap<>();
        }
    }

    private String writeTranslations(Map<String, LocalizedEditionPack> translations) {
        try {
            return objectMapper.writeValueAsString(translations);
        } catch (Exception e) {
            return "{}";
        }
    }

    private NewspaperArticle articleFromVariant(
            DailyNewspaperEdition edition, int page, String slot, String category,
            NewspaperEditorialCatalog.ThemeVariant v, String whyMoved, BigDecimal movePct,
            String sourceName, LocalDateTime publishedAt, int sortOrder
    ) {
        return article(edition, page, slot, category,
                v.headline(), v.kicker(), v.summary(), v.body(), whyMoved,
                v.impact(), v.actor(),
                SentimentScore.of(v.sentimentLabel(), v.sentimentScore()),
                sourceName, "EDITORIAL_SYNTHESIS",
                v.twitterHandle(), v.originalTweet(),
                v.symbols(), v.assetClasses(),
                movePct, null, null, publishedAt, sortOrder);
    }

    private void enrichSentimentsWithFinbertIfAvailable(List<NewspaperArticle> articles) {
        try {
            if (!aiServiceClient.isAvailable()) {
                return;
            }
            List<SentimentAnalyzeRequest.SentimentItem> items = new ArrayList<>();
            for (int i = 0; i < Math.min(articles.size(), 8); i++) {
                NewspaperArticle a = articles.get(i);
                items.add(new SentimentAnalyzeRequest.SentimentItem(String.valueOf(i), a.getHeadline() + ". " + a.getSummary()));
            }
            SentimentAnalyzeRequest req = SentimentAnalyzeRequest.builder()
                    .model("FINBERT")
                    .items(items)
                    .withExplanation(false)
                    .topK(3)
                    .build();
            SentimentAnalyzeResponse resp = aiServiceClient.analyzeSentiment(req);
            if (resp != null && resp.getResults() != null) {
                for (SentimentAnalyzeResponse.SentimentResultItem r : resp.getResults()) {
                    int idx = Integer.parseInt(r.getId());
                    if (idx >= 0 && idx < articles.size() && r.getLabel() != null) {
                        NewspaperArticle a = articles.get(idx);
                        String lbl = r.getLabel().toUpperCase(Locale.ROOT);
                        a.setSentimentLabel(lbl);
                        if (r.getScores() != null && r.getScores().containsKey(lbl.toLowerCase(Locale.ROOT))) {
                            a.setSentimentScore(BigDecimal.valueOf(r.getScores().get(lbl.toLowerCase(Locale.ROOT)))
                                    .setScale(4, RoundingMode.HALF_UP));
                        }
                    }
                }
            }
        } catch (Exception ex) {
            log.debug("[NEWSPAPER FINBERT] Utilisation du scoring lexical local : {}", ex.getMessage());
        }
    }

    private Map<String, MarketQuoteDto> collectLiveQuotes() {
        Map<String, MarketQuoteDto> map = new LinkedHashMap<>();
        try {
            for (MarketQuoteDto q : ingestionService.getLastQuotes()) {
                if (q != null && q.getSymbol() != null) {
                    map.put(q.getSymbol().toUpperCase(Locale.ROOT), q);
                }
            }
        } catch (Exception ignored) {}
        return map;
    }

    private List<NewspaperPriceDriverDto> buildPriceDrivers(Map<String, MarketQuoteDto> liveQuotes, LocalDate coverageDate) {
        Instant start24h = coverageDate.atStartOfDay(ZoneOffset.UTC).toInstant();
        Instant end24h = coverageDate.plusDays(1).atStartOfDay(ZoneOffset.UTC).minusNanos(1).toInstant();

        List<String> featured = List.of(
                "NVDA", "AAPL", "META", "TSLA",
                "BINANCE:BTCUSDT", "BINANCE:AVAXUSDT",
                "EUR/USD", "TLT", "GLD"
        );
        List<NewspaperPriceDriverDto> result = new ArrayList<>();
        for (String sym : featured) {
            BigDecimal price = null;
            BigDecimal pct = null;

            try {
                List<MarketQuote> yesterQuotes = marketQuoteRepository.findBySymbolAndTsBetweenOrderByTsAsc(sym, start24h, end24h);
                if (yesterQuotes != null && !yesterQuotes.isEmpty()) {
                    BigDecimal openPrice = yesterQuotes.get(0).getPrice();
                    BigDecimal closePrice = yesterQuotes.get(yesterQuotes.size() - 1).getPrice();
                    if (closePrice != null && closePrice.compareTo(BigDecimal.ZERO) > 0) {
                        price = closePrice;
                        if (yesterQuotes.size() >= 2 && openPrice != null && openPrice.compareTo(BigDecimal.ZERO) > 0) {
                            pct = closePrice.subtract(openPrice)
                                    .divide(openPrice, 6, RoundingMode.HALF_UP)
                                    .multiply(BigDecimal.valueOf(100))
                                    .setScale(2, RoundingMode.HALF_UP);
                        }
                    }
                }
            } catch (Exception ignored) {}

            if (price == null) {
                MarketQuoteDto q = liveQuotes.get(sym);
                price = (q != null && q.getPrice() != null) ? q.getPrice() : safeReferencePrice(sym);
                pct = (q != null && q.getChange24hPct() != null && coverageDate.equals(LocalDate.now().minusDays(1)))
                        ? q.getChange24hPct().setScale(2, RoundingMode.HALF_UP)
                        : deterministicDailyPct(sym, coverageDate);
            } else if (pct == null) {
                pct = deterministicDailyPct(sym, coverageDate);
            }

            String direction = pct.compareTo(BigDecimal.ZERO) > 0 ? "UP" : pct.compareTo(BigDecimal.ZERO) < 0 ? "DOWN" : "FLAT";
            AssetClass ac = AssetClass.fromSymbol(sym);

            result.add(NewspaperPriceDriverDto.builder()
                    .symbol(sym)
                    .assetClass(ac.name())
                    .price(price)
                    .changePct(pct)
                    .direction(direction)
                    .catalystCategory(categoryForAssetClass(ac))
                    .causalExplanation(explainMoveForSymbol(sym, ac, pct))
                    .build());
        }
        result.sort((a, b) -> b.getChangePct().abs().compareTo(a.getChangePct().abs()));
        return result;
    }

    private String explainMoveForSymbol(String sym, AssetClass ac, BigDecimal pct) {
        boolean up = pct.compareTo(BigDecimal.ZERO) >= 0;
        return switch (ac) {
            case EQUITY -> up
                    ? "Révision positive des marges bénéficiaires et flux acheteurs sur les valeurs de croissance."
                    : "Prises de bénéfices sur les multiples élevés et prudence avant les indicateurs macro.";
            case CRYPTO -> up
                    ? "Afflux de liquidités vers les actifs à bêta élevé et contraction de l'offre spot sur 24h."
                    : "Prises de profits rapides sur dérivés et rebond tactique du Dollar freinant l'appétit au risque.";
            case FOREX -> up
                    ? "Resserrement favorable du différentiel de taux réels soutenant la devise face au Dollar."
                    : "Pression liée à la fermeté des rendements du Trésor américain attirant les flux vers le USD.";
            case BOND -> up
                    ? "Détente des taux à 10 ans : la baisse des rendements fait mécaniquement monter les obligations."
                    : "Tension sur les rendements souverains liée aux anticipations d'inflation et d'émissions.";
            case COMMODITY -> up
                    ? "Demande refuge des banques centrales et prime de couverture face aux incertitudes géopolitiques."
                    : "Allègement des positions refuges grâce au rebond du Dollar et au calme sur l'énergie.";
        };
    }

    private BigDecimal safeReferencePrice(String sym) {
        try {
            return multiAssetMarketService.resolveExecutionPrice(sym, "BUY");
        } catch (Exception e) {
            return switch (sym) {
                case "NVDA" -> new BigDecimal("138.40");
                case "AAPL" -> new BigDecimal("229.50");
                case "META" -> new BigDecimal("609.89");
                case "TSLA" -> new BigDecimal("342.10");
                case "BINANCE:BTCUSDT" -> new BigDecimal("96420.00");
                case "BINANCE:AVAXUSDT" -> new BigDecimal("39.65");
                case "EUR/USD" -> new BigDecimal("1.0542");
                case "TLT" -> new BigDecimal("92.85");
                case "GLD" -> new BigDecimal("246.30");
                default -> new BigDecimal("100.00");
            };
        }
    }

    private BigDecimal deterministicDailyPct(String sym, LocalDate coverageDate) {
        int seed = Math.abs(Objects.hash(sym, coverageDate.toString())) % 460;
        double val = (seed - 220) / 100.0;
        if (Math.abs(val) < 0.15) val = 0.45;
        return BigDecimal.valueOf(val).setScale(2, RoundingMode.HALF_UP);
    }

    private String computeMarketClimate(List<NewspaperPriceDriverDto> drivers) {
        long ups = drivers.stream().filter(d -> d.getChangePct().compareTo(BigDecimal.ZERO) > 0).count();
        long downs = drivers.stream().filter(d -> d.getChangePct().compareTo(BigDecimal.ZERO) < 0).count();
        if (ups >= downs + 3) return "BULLISH";
        if (downs >= ups + 3) return "BEARISH";
        if (drivers.stream().anyMatch(d -> d.getChangePct().abs().compareTo(new BigDecimal("2.50")) >= 0)) return "VOLATILE";
        return "MIXED";
    }

    private String buildBannerKicker(LocalDate editionDate, LocalDate coverageDate, int editionNumber, String climate, String lang) {
        Locale locale = switch (lang) {
            case NewspaperTranslationService.LANG_EN -> Locale.ENGLISH;
            case NewspaperTranslationService.LANG_AR -> Locale.forLanguageTag("ar");
            default -> Locale.FRENCH;
        };
        String climateLabel = switch (lang) {
            case NewspaperTranslationService.LANG_EN -> switch (climate) {
                case "BULLISH" -> "BULLISH MOMENTUM";
                case "BEARISH" -> "RISK-OFF & PULLBACK";
                case "VOLATILE" -> "HIGH VOLATILITY";
                default -> "SELECTIVE ROTATION";
            };
            case NewspaperTranslationService.LANG_AR -> switch (climate) {
                case "BULLISH" -> "اتجاه صعودي";
                case "BEARISH" -> "حذر وتراجع";
                case "VOLATILE" -> "تقلبات حادة";
                default -> "تداولات انتقائية";
            };
            default -> switch (climate) {
                case "BULLISH" -> "TENDANCE HAUSSIÈRE";
                case "BEARISH" -> "PRUDENCE & REPLI";
                case "VOLATILE" -> "FORTE VOLATILITÉ";
                default -> "ARBITRAGES SÉLECTIFS";
            };
        };

        String edDateStr = formatDateFull(editionDate, locale);
        String covDateStr = NewspaperLocalizedTemplates.formatDateShort(coverageDate, lang);

        if (NewspaperTranslationService.LANG_EN.equals(lang)) {
            return String.format("%s · ISSUE NO. %d · 24H RECAP (%s) · %s",
                    edDateStr.toUpperCase(Locale.ENGLISH), editionNumber, covDateStr.toUpperCase(Locale.ENGLISH), climateLabel);
        }
        if (NewspaperTranslationService.LANG_AR.equals(lang)) {
            return String.format("%s · العدد رقم %d · حصيلة 24 ساعة (%s) · %s",
                    edDateStr, editionNumber, covDateStr, climateLabel);
        }
        return String.format("%s · ÉDITION N°%d · SYNTHÈSE DES 24H D'HIER (%s) · %s",
                edDateStr.toUpperCase(Locale.FRENCH), editionNumber, covDateStr.toUpperCase(Locale.FRENCH), climateLabel);
    }

    private String formatDateFull(LocalDate date, Locale locale) {
        String dayName = date.getDayOfWeek().getDisplayName(TextStyle.FULL, locale);
        String monthName = date.getMonth().getDisplayName(TextStyle.FULL, locale);
        if ("ar".equals(locale.getLanguage())) {
            return dayName + " " + date.getDayOfMonth() + " " + monthName + " " + date.getYear();
        }
        String capDay = dayName.substring(0, 1).toUpperCase(locale) + dayName.substring(1);
        return Locale.ENGLISH.equals(locale)
                ? capDay + ", " + monthName + " " + date.getDayOfMonth() + ", " + date.getYear()
                : capDay + " " + date.getDayOfMonth() + " " + monthName + " " + date.getYear();
    }

    private String formatDateShort(LocalDate date, Locale locale) {
        String monthName = date.getMonth().getDisplayName(TextStyle.SHORT, locale);
        return date.getDayOfMonth() + " " + monthName + " " + date.getYear();
    }

    private String formatFrenchDateShort(LocalDate date) {
        return formatDateShort(date, Locale.FRENCH);
    }

    private String buildFrontHeadline(FinnhubNewsItemDto heroWire, List<NewspaperPriceDriverDto> drivers, String climate, LocalDate coverageDate) {
        if (heroWire != null && hasText(heroWire.getHeadline())) {
            return cleanHeadline(heroWire.getHeadline(), "BILAN DES 24H D'HIER");
        }
        String dayRef = formatFrenchDateShort(coverageDate).toUpperCase(Locale.FRENCH);
        return switch (climate) {
            case "BULLISH" -> "BILAN DU " + dayRef + " : L'APPÉTIT AU RISQUE PROPULSE ACTIONS ET CRYPTO";
            case "BEARISH" -> "BILAN DU " + dayRef + " : REPLI DES ACTIFS SOUS LA PRESSION DES TAUX";
            case "VOLATILE" -> "BILAN DU " + dayRef + " : SECOUSSES SUR LES PARQUETS ET ARBITRAGES TAUX";
            default -> "BILAN DU " + dayRef + " : WALL STREET, FOREX & OBLIGATIONS À L'ÉQUILIBRE";
        };
    }

    private String buildFrontSubheadline(FinnhubNewsItemDto heroWire, NewspaperPriceDriverDto top, LocalDate coverageDate) {
        String yest = formatFrenchDateShort(coverageDate);
        if (heroWire != null && hasText(heroWire.getSummary())) {
            String moverPart = top != null ? "\n\nActif clé : " + top.getSymbol() + " (" + fmtPct(top.getChangePct()) + ")" : "";
            return NewspaperTextSanitizer.smartTruncate(heroWire.getSummary(), 200) + moverPart;
        }
        if (top == null) {
            return "Synthèse matinale complète des faits marquants des 24 heures d'hier (" + yest + ").";
        }
        return String.format("Édition revenant sur l'événement majeur des 24 heures d'hier (%s) : %s (%s) en tête des variations.",
                yest, top.getSymbol(), fmtPct(top.getChangePct()));
    }

    private String buildFrontLeadStory(FinnhubNewsItemDto heroWire, NewspaperPriceDriverDto top, LocalDate coverageDate) {
        String yest = formatFrenchDateShort(coverageDate);
        if (heroWire != null && hasText(heroWire.getHeadline())) {
            String summary = hasText(heroWire.getSummary())
                    ? NewspaperTextSanitizer.smartTruncate(heroWire.getSummary(), 360) + "\n\n"
                    : "";
            String impactText = "Par son poids macroéconomique et sectoriel sur la séance des dernières 24 heures (" + yest + "), ce catalyseur guide aujourd'hui l'appétit au risque entre Actions, Taux obligataires, Devises et Crypto.";
            if (top != null) {
                impactText += " Mouvement phare relevé : " + top.getSymbol() + " (" + fmtPct(top.getChangePct()) + ").";
            }
            return summary + impactText;
        }
        return "Chaque édition datée d'aujourd'hui compile les dépêches et mouvements les plus décisifs des 24 heures d'hier (" + yest + ").";
    }

    private String buildOpeningArticleBody(List<NewspaperPriceDriverDto> drivers, FinnhubNewsItemDto wire, String yesterdayFr) {
        return buildExtendedWireBody(wire, yesterdayFr,
                "Au fil des 24 heures d'hier (" + yesterdayFr + "), de New York à Francfort et sur les marchés crypto 24/7, la séance a rappelé l'interconnexion des classes d'actifs : les Actions suivent les révisions bénéficiaires ; les Obligations réagissent aux attentes d'inflation ; les Devises arbitrent les écarts de taux ; et les Crypto-actifs reflètent immédiatement la liquidité globale.");
    }

    private String buildExtendedWireBody(FinnhubNewsItemDto wire, String yesterdayFr, String marketContextNote) {
        String base = (wire != null && hasText(wire.getSummary()))
                ? NewspaperTextSanitizer.sanitize(wire.getSummary()) + "\n\n"
                : "";
        return base + marketContextNote;
    }

    private String buildWhyMovedFromWireOrDriver(FinnhubNewsItemDto wire, NewspaperPriceDriverDto driver, String fallback) {
        if (driver != null) {
            return driver.getSymbol() + " (" + fmtPct(driver.getChangePct()) + ") : " + driver.getCausalExplanation();
        }
        return fallback;
    }

    private LocalDateTime resolvePublishedAt(FinnhubNewsItemDto wire, LocalDateTime fallback) {
        if (wire != null && wire.getDatetime() != null && wire.getDatetime() > 0) {
            return LocalDateTime.ofInstant(Instant.ofEpochSecond(wire.getDatetime()), ZoneOffset.UTC);
        }
        return fallback;
    }

    private FinnhubNewsItemDto toWireDto(NewsArticle a) {
        long epoch = a.getPublishedAt() != null
                ? a.getPublishedAt().toEpochSecond(ZoneOffset.UTC)
                : Instant.now().getEpochSecond();
        return FinnhubNewsItemDto.builder()
                .headline(NewspaperTextSanitizer.sanitize(a.getHeadline()))
                .summary(NewspaperTextSanitizer.sanitize(a.getSummary()))
                .source(a.getSource())
                .url(a.getUrl())
                .image(a.getImageUrl())
                .datetime(epoch)
                .build();
    }

    private String pickSpotlightTicker(LocalDate coverageDate, int offset) {
        int idx = Math.floorMod((int) (coverageDate.toEpochDay() + offset), EQUITY_SPOTLIGHT_POOL.size());
        return EQUITY_SPOTLIGHT_POOL.get(idx);
    }

    private List<FinnhubNewsItemDto> mergeLists(List<FinnhubNewsItemDto> a, List<FinnhubNewsItemDto> b) {
        List<FinnhubNewsItemDto> combined = new ArrayList<>();
        if (a != null) combined.addAll(a);
        if (b != null) combined.addAll(b);
        return combined;
    }

    private FinnhubNewsItemDto pickUnusedWire(List<FinnhubNewsItemDto> pool, Set<String> usedHeadlines) {
        if (pool == null || pool.isEmpty()) return null;
        for (FinnhubNewsItemDto item : pool) {
            if (item == null || !hasText(item.getHeadline())) continue;
            String key = item.getHeadline().trim().toLowerCase(Locale.ROOT);
            if (!usedHeadlines.contains(key)) {
                usedHeadlines.add(key);
                return item;
            }
        }
        return null;
    }

    private String wireSource(FinnhubNewsItemDto wire, String fallback) {
        return (wire != null && hasText(wire.getSource())) ? NewspaperTextSanitizer.sanitize(wire.getSource()) : fallback;
    }

    private String inferRelatedSymbols(FinnhubNewsItemDto wire, String fallback) {
        if (wire == null) return fallback;
        String text = (Objects.toString(wire.getHeadline(), "") + " " + Objects.toString(wire.getSummary(), "") + " " + Objects.toString(wire.getRelated(), ""))
                .toUpperCase(Locale.ROOT);
        List<String> matched = new ArrayList<>();
        if (text.contains("NVDA") || text.contains("NVIDIA")) matched.add("NVDA");
        if (text.contains("AAPL") || text.contains("APPLE")) matched.add("AAPL");
        if (text.contains("MSFT") || text.contains("MICROSOFT")) matched.add("MSFT");
        if (text.contains("TSLA") || text.contains("TESLA")) matched.add("TSLA");
        if (text.contains("META")) matched.add("META");
        if (text.contains("BTC") || text.contains("BITCOIN")) matched.add("BINANCE:BTCUSDT");
        if (text.contains("ETH") || text.contains("ETHEREUM")) matched.add("BINANCE:ETHUSDT");
        if (text.contains("YIELD") || text.contains("TREASURY") || text.contains("BOND")) matched.add("TLT");
        if (text.contains("GOLD") || text.contains("COPPER") || text.contains("OIL")) matched.add("GLD");
        if (text.contains("EURO") || text.contains("DOLLAR") || text.contains("EUR/USD") || text.contains("JOBLESS")) matched.add("EUR/USD");
        return matched.isEmpty() ? fallback : String.join(",", matched.subList(0, Math.min(4, matched.size())));
    }

    private String inferAssetClasses(FinnhubNewsItemDto wire, String fallback) {
        if (wire == null) return fallback;
        String text = (Objects.toString(wire.getHeadline(), "") + " " + Objects.toString(wire.getSummary(), "")).toLowerCase(Locale.ROOT);
        Set<String> classes = new LinkedHashSet<>();
        if (text.contains("bitcoin") || text.contains("crypto") || text.contains("btc") || text.contains("ethereum")) classes.add("CRYPTO");
        if (text.contains("yield") || text.contains("treasury") || text.contains("bond")) classes.add("BOND");
        if (text.contains("euro") || text.contains("dollar") || text.contains("forex") || text.contains("jobless")) classes.add("FOREX");
        if (text.contains("oil") || text.contains("gold") || text.contains("copper") || text.contains("energy")) classes.add("COMMODITY");
        if (text.contains("stock") || text.contains("nasdaq") || text.contains("dow") || text.contains("nvidia") || text.contains("shares") || classes.isEmpty()) {
            classes.add("EQUITY");
        }
        return String.join(",", classes);
    }

    private String resolveWirePhoto(FinnhubNewsItemDto wire) {
        if (wire == null) return null;
        if (NewspaperTextSanitizer.isValidRealPhotoUrl(wire.getImage())) {
            return wire.getImage().trim();
        }
        return null;
    }

    private <T> List<T> safeFetch(java.util.function.Supplier<List<T>> supplier) {
        try {
            List<T> res = supplier.get();
            return res != null ? res : Collections.emptyList();
        } catch (Exception ex) {
            log.debug("[NEWSPAPER FETCH FALLBACK] {}", ex.getMessage());
            return Collections.emptyList();
        }
    }

    private NewspaperPriceDriverDto findDriver(List<NewspaperPriceDriverDto> drivers, String primary, String secondary) {
        return drivers.stream()
                .filter(d -> d.getSymbol().equalsIgnoreCase(primary) || d.getSymbol().equalsIgnoreCase(secondary))
                .findFirst()
                .orElse(null);
    }

    private SentimentScore inferQuickSentiment(BigDecimal pct) {
        if (pct == null || pct.abs().compareTo(new BigDecimal("0.20")) < 0) {
            return SentimentScore.of("NEUTRAL", "0.5600");
        }
        return pct.compareTo(BigDecimal.ZERO) > 0
                ? SentimentScore.of("POSITIVE", "0.7700")
                : SentimentScore.of("NEGATIVE", "0.7300");
    }

    private SentimentScore inferWireSentiment(FinnhubNewsItemDto wire, BigDecimal fallbackPct) {
        if (wire == null || !hasText(wire.getHeadline())) {
            return inferQuickSentiment(fallbackPct);
        }
        String text = (wire.getHeadline() + " " + Objects.toString(wire.getSummary(), "")).toLowerCase(Locale.ROOT);
        long bull = BULLISH_WORDS.stream().filter(text::contains).count();
        long bear = BEARISH_WORDS.stream().filter(text::contains).count();
        if (bull > bear) return SentimentScore.of("POSITIVE", "0.7900");
        if (bear > bull) return SentimentScore.of("NEGATIVE", "0.7600");
        return inferQuickSentiment(fallbackPct);
    }

    private String inferImpactDirection(FinnhubNewsItemDto wire, BigDecimal fallbackPct) {
        SentimentScore sc = inferWireSentiment(wire, fallbackPct);
        return switch (sc.label()) {
            case "POSITIVE" -> "POSITIVE";
            case "NEGATIVE" -> "NEGATIVE";
            default -> "MIXED";
        };
    }

    private String cleanHeadline(String raw, String fallback) {
        String sanitized = NewspaperTextSanitizer.sanitize(raw);
        if (!hasText(sanitized)) return fallback;
        String trunc = NewspaperTextSanitizer.smartTruncate(sanitized, 180);
        return trunc.toUpperCase(Locale.ROOT);
    }

    private boolean hasText(String s) {
        return s != null && !s.isBlank();
    }

    private String fmtPct(BigDecimal pct) {
        if (pct == null) return "0.00%";
        return (pct.compareTo(BigDecimal.ZERO) >= 0 ? "+" : "") + pct.setScale(2, RoundingMode.HALF_UP) + "%";
    }

    private String categoryForAssetClass(AssetClass ac) {
        return switch (ac) {
            case EQUITY -> "STOCKS";
            case CRYPTO -> "CRYPTO";
            case FOREX -> "FOREX";
            case BOND -> "BONDS";
            case COMMODITY -> "COMMODITIES";
        };
    }

    private NewspaperArticle article(
            DailyNewspaperEdition edition, int page, String slot, String category,
            String headline, String kicker, String summary, String body, String whyPriceMoved,
            String politicalImpact, String politicalActor, SentimentScore sentiment,
            String sourceName, String sourceType, String twitterHandle, String originalTweet,
            String relatedSymbols, String assetClasses, BigDecimal movePct,
            String imageUrl, String externalUrl, LocalDateTime publishedAt, int sortOrder
    ) {
        String validImage = NewspaperTextSanitizer.isValidRealPhotoUrl(imageUrl) ? imageUrl.trim() : null;
        return NewspaperArticle.builder()
                .edition(edition)
                .pageNumber(page)
                .columnSlot(slot)
                .category(category)
                .headline(NewspaperTextSanitizer.smartTruncate(headline, 250))
                .kicker(NewspaperTextSanitizer.smartTruncate(kicker, 155))
                .summary(NewspaperTextSanitizer.sanitize(summary))
                .body(NewspaperTextSanitizer.sanitize(body))
                .whyPriceMoved(NewspaperTextSanitizer.sanitize(whyPriceMoved))
                .politicalImpact(politicalImpact)
                .politicalActor(NewspaperTextSanitizer.smartTruncate(politicalActor, 125))
                .sentimentLabel(sentiment.label())
                .sentimentScore(sentiment.score())
                .sourceName(NewspaperTextSanitizer.smartTruncate(sourceName, 125))
                .sourceType(sourceType)
                .twitterHandle(twitterHandle)
                .originalTweetExcerpt(NewspaperTextSanitizer.smartTruncate(originalTweet, 500))
                .relatedSymbols(relatedSymbols)
                .affectedAssetClasses(assetClasses)
                .priceMovePct(movePct)
                .imageUrl(validImage)
                .externalUrl(externalUrl)
                .publishedAt(publishedAt)
                .sortOrder(sortOrder)
                .build();
    }

    private String serializeDrivers(List<NewspaperPriceDriverDto> drivers) {
        try {
            return objectMapper.writeValueAsString(drivers);
        } catch (Exception e) {
            return "[]";
        }
    }

    private List<NewspaperPriceDriverDto> deserializeDrivers(String json) {
        if (json == null || json.isBlank()) return Collections.emptyList();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return Collections.emptyList();
        }
    }

    private List<String> splitCsv(String csv) {
        if (csv == null || csv.isBlank()) return Collections.emptyList();
        return Arrays.stream(csv.split(","))
                .map(String::trim)
                .filter(s -> !s.isBlank())
                .collect(Collectors.toList());
    }

    private record YesterdayWireBundle(
            List<FinnhubNewsItemDto> general,
            List<FinnhubNewsItemDto> equity,
            List<FinnhubNewsItemDto> forex,
            List<FinnhubNewsItemDto> crypto,
            List<FinnhubNewsItemDto> bonds,
            List<FinnhubNewsItemDto> commodities,
            List<FinnhubNewsItemDto> politics,
            List<FinnhubNewsItemDto> flashes
    ) {}

    private record SentimentScore(String label, BigDecimal score) {
        static SentimentScore of(String label, String score) {
            return new SentimentScore(label, new BigDecimal(score));
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record LocalizedArticlePack(
            int index,
            String headline,
            String kicker,
            String summary,
            String body,
            String whyPriceMoved,
            String politicalActor,
            String sourceName,
            String originalTweetExcerpt
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record LocalizedEditionPack(
            int version,
            String mastheadTitle,
            String bannerKicker,
            String frontHeadline,
            String frontSubheadline,
            String frontLeadStory,
            List<String> driverExplanations,
            List<LocalizedArticlePack> articles
    ) {}
}

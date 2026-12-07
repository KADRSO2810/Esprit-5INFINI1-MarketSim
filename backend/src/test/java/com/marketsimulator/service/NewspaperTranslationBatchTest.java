package com.marketsimulator.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

class NewspaperTranslationBatchTest {

    @Test
    void prepareForNmt_deShoutsAllCapsWhilePreservingFinancialAcronyms() {
        String raw = "STOCK MARKET TODAY: S&P 500 FUTURES TRADE MIXED AS FED & NVDA REACT TO US GDP";
        String prepped = NewspaperTranslationService.prepareForNmt(raw);

        assertThat(prepped).contains("S&P");
        assertThat(prepped).contains("FED");
        assertThat(prepped).contains("NVDA");
        assertThat(prepped).contains("US");
        assertThat(prepped).contains("GDP");
        assertThat(prepped).doesNotContain("FUTURES TRADE MIXED");
        assertThat(prepped).contains("futures trade mixed");
    }

    @Test
    void translateAll_batchesMultipleTextsIntoCompactHttpCallsAndSplitsMixedParagraphs() {
        AtomicInteger httpCalls = new AtomicInteger(0);

        NewspaperTranslationService stubService = new NewspaperTranslationService(new ObjectMapper()) {
            @Override
            protected String fetchGoogleTranslation(String text, String sourceLang, String targetLang) {
                httpCalls.incrementAndGet();
                if (!"ar".equals(targetLang)) return text;
                // Simulate Google preserving [[k]] markers and returning Arabic text
                String[] lines = text.split("\n");
                StringBuilder out = new StringBuilder();
                for (int i = 0; i < lines.length; i++) {
                    if (i > 0) out.append("\n");
                    String line = lines[i];
                    if (line.startsWith("[[")) {
                        int close = line.indexOf("]]");
                        String prefix = line.substring(0, close + 2);
                        out.append(prefix).append(" ترجمة عربية للسوق المالي ").append(i);
                    } else {
                        out.append("ترجمة عربية للسوق المالي");
                    }
                }
                return out.toString();
            }

            @Override
            protected String fetchClients5Translation(String text, String sourceLang, String targetLang) {
                return null;
            }

            @Override
            protected String fetchMyMemoryTranslation(String text, String sourceLang, String targetLang) {
                return null;
            }
        };

        List<String> inputs = List.of(
                "STOCK MARKET TODAY: DOW AND NASDAQ FUTURES MIXED",
                "FED SIGNALS RATE PATH AS TREASURY YIELDS RISE",
                "BITCOIN SURGES ON INSTITUTIONAL ETF INFLOWS",
                "US non-farm payrolls missed consensus estimates.\n\nSur les marchés hier, les taux obligataires ont guidé la séance.",
                "CAHIER ACTIONS · HIER (4 DÉC. 2026)",
                "GÉOPOLITIQUE & DÉCISIONS PUBLIQUES · EFFET MIXTE"
        );

        Map<String, String> translated = stubService.translateAll(inputs, "ar");

        // 7 distinct paragraphs split across EN + FR buckets -> only 2 compact batch HTTP calls (instead of 7+)
        assertThat(httpCalls.get()).isLessThanOrEqualTo(3);

        for (String input : inputs) {
            String out = translated.get(input);
            assertThat(out).isNotBlank();
            assertThat(NewspaperTranslationService.containsArabicScript(out)).isTrue();
            assertThat(out).doesNotContain("[[0]]", "[[1]]", "[[2]]");
        }
        // Mixed paragraph input must keep its two-paragraph structure with both halves translated to Arabic
        String mixedOut = translated.get(inputs.get(3));
        assertThat(mixedOut).contains("\n\n");
    }

    @Test
    void translateAll_doesNotPoisonCacheWhenProviderFailsForArabic() {
        AtomicInteger attempt = new AtomicInteger(0);
        NewspaperTranslationService flakyService = new NewspaperTranslationService(new ObjectMapper()) {
            @Override
            protected String fetchGoogleTranslation(String text, String sourceLang, String targetLang) {
                if (attempt.incrementAndGet() == 1) {
                    return null; // Simulate transient 429 rate-limit on first try
                }
                return "سوق الأسهم اليوم: بيانات الوظائف الأمريكية";
            }

            @Override
            protected String fetchClients5Translation(String text, String sourceLang, String targetLang) {
                return null;
            }

            @Override
            protected String fetchMyMemoryTranslation(String text, String sourceLang, String targetLang) {
                return null;
            }
        };

        String first = flakyService.translate("Stock market today: US payrolls report", "ar");
        assertThat(NewspaperTranslationService.containsArabicScript(first)).isFalse();

        // Second call must retry (NOT serve poisoned English cache) and succeed in Arabic!
        String second = flakyService.translate("Stock market today: US payrolls report", "ar");
        assertThat(NewspaperTranslationService.containsArabicScript(second)).isTrue();
    }

    @Test
    void translate_fallsBackFromGoogleGtxToClients5AndMyMemoryChunked() {
        AtomicInteger gtxCalls = new AtomicInteger(0);
        AtomicInteger c5Calls = new AtomicInteger(0);
        AtomicInteger myMemCalls = new AtomicInteger(0);

        NewspaperTranslationService fallbackService = new NewspaperTranslationService(new ObjectMapper()) {
            @Override
            protected String fetchGoogleTranslation(String text, String sourceLang, String targetLang) {
                gtxCalls.incrementAndGet();
                return null; // Simulate Google GTX HTTP 429
            }

            @Override
            protected String fetchClients5Translation(String text, String sourceLang, String targetLang) {
                c5Calls.incrementAndGet();
                if (text.contains("Treasury yields")) {
                    return "تراجع عوائد سندات الخزانة الأمريكية مع ترقب بيانات الوظائف";
                }
                return null; // Force MyMemory chunked fallback for long text
            }

            @Override
            protected String fetchMyMemoryTranslation(String text, String sourceLang, String targetLang) {
                myMemCalls.incrementAndGet();
                return "ترجمة موثوقة للأخبار المالية العالمية.";
            }
        };

        // 1. Google GTX -> Clients5 fallback
        String viaClients5 = fallbackService.translate("Treasury yields move lower ahead of jobs data", "ar");
        assertThat(NewspaperTranslationService.isPredominantlyArabic(viaClients5)).isTrue();
        assertThat(c5Calls.get()).isGreaterThanOrEqualTo(1);

        // 2. Google GTX -> Clients5 -> MyMemory chunked fallback for > 410-char summary
        String longEnglish = "US non-farm payrolls missed consensus estimates sharply on Friday morning. ".repeat(8);
        List<String> chunks = NewspaperTranslationService.splitIntoChunks(longEnglish, 410);
        assertThat(chunks.size()).isGreaterThanOrEqualTo(2);
        assertThat(chunks).allSatisfy(c -> assertThat(c.length()).isLessThanOrEqualTo(410));

        String viaMyMemory = fallbackService.translate(longEnglish, "ar");
        assertThat(NewspaperTranslationService.isPredominantlyArabic(viaMyMemory)).isTrue();
        assertThat(myMemCalls.get()).isGreaterThanOrEqualTo(2);
        assertThat(gtxCalls.get()).isGreaterThanOrEqualTo(2);
    }

    @Test
    void localizedTemplates_producePureFrEnArAndSplitLegacyMixedBodies() {
        LocalDate cov = LocalDate.of(2026, 12, 4);

        // Kickers must be 100% pure target language
        String arKicker = NewspaperLocalizedTemplates.localizeKicker("STOCKS", "LEAD", "NEUTRAL", cov, "Benzinga", "ar");
        String enKicker = NewspaperLocalizedTemplates.localizeKicker("STOCKS", "LEAD", "NEUTRAL", cov, "Benzinga", "en");
        String frKicker = NewspaperLocalizedTemplates.localizeKicker("STOCKS", "LEAD", "NEUTRAL", cov, "Benzinga", "fr");
        assertThat(NewspaperTranslationService.isPredominantlyArabic(arKicker)).isTrue();
        assertThat(enKicker).contains("EQUITIES DESK").doesNotContain("CAHIER");
        assertThat(frKicker).contains("CAHIER ACTIONS");

        // Editorial & wire source names
        assertThat(NewspaperLocalizedTemplates.localizeEditorialLabel("Benzinga (4 déc. 2026)", "ar")).isEqualTo("بنزينغا");
        assertThat(NewspaperLocalizedTemplates.localizeEditorialLabel("Secteur Actions & Tech US", "en")).isEqualTo("US Equities & Tech Sector");
        assertThat(NewspaperLocalizedTemplates.localizeEditorialLabel("Secteur Actions & Tech US", "ar")).isEqualTo("قطاع الأسهم والتكنولوجيا الأمريكية");

        // Template whyPriceMoved
        String whyAr = NewspaperLocalizedTemplates.localizeWhyMovedIfTemplate(
                "NVDA (-5.47%) : Prises de bénéfices sur les multiples élevés et prudence avant les indicateurs macro.",
                "NEGATIVE", "ar"
        );
        String whyEn = NewspaperLocalizedTemplates.localizeWhyMovedIfTemplate(
                "NVDA (-5.47%) : Prises de bénéfices sur les multiples élevés et prudence avant les indicateurs macro.",
                "NEGATIVE", "en"
        );
        assertThat(whyAr).startsWith("NVDA (-5.47%): ").satisfies(s -> assertThat(NewspaperTranslationService.containsArabicScript(s)).isTrue());
        assertThat(whyEn).startsWith("NVDA (-5.47%): Profit-taking");

        // Legacy single-space mixed English + French body cleanly separated
        String legacyMixed = "U.S. stock futures fell on Friday following Thursday's close. Hier sur les parquets de New York (4 déc. 2026), les investisseurs ont arbitré.";
        NewspaperLocalizedTemplates.BodySplit split = NewspaperLocalizedTemplates.splitFrenchContextSuffix(legacyMixed);
        assertThat(split.hadFrenchContextNote()).isTrue();
        assertThat(split.wirePart()).isEqualTo("U.S. stock futures fell on Friday following Thursday's close.");
    }
}

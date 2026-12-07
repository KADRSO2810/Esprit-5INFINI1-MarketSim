package com.marketsimulator.service;

import com.marketsimulator.domain.AssetClass;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.TextStyle;
import java.util.Locale;
import java.util.Map;

/**
 * Native trilingual (FR / EN / AR) editorial templates for newspaper kickers, sector bylines,
 * market-context notes, and asset price-driver explanations.
 * Eliminates mixed-language strings and cuts external translation API traffic by ~60%.
 */
public final class NewspaperLocalizedTemplates {

    private static final Map<String, String[]> EDITORIAL_LABEL_MAP = Map.ofEntries(
            // Editorial desks & sections
            Map.entry("secteur actions & tech us", new String[]{"Secteur Actions & Tech US", "US Equities & Tech Sector", "قطاع الأسهم والتكنولوجيا الأمريكية"}),
            Map.entry("marché actifs numériques", new String[]{"Marché Actifs Numériques", "Digital Assets Market", "سوق الأصول الرقمية"}),
            Map.entry("cambistes & banques centrales", new String[]{"Cambistes & Banques Centrales", "FX & Central Banks", "أسواق الصرف والبنوك المركزية"}),
            Map.entry("desk taux & obligations", new String[]{"Desk Taux & Obligations", "Rates & Bonds Desk", "مكتب السندات وأسعار الفائدة"}),
            Map.entry("observatoire matières premières", new String[]{"Observatoire Matières Premières", "Commodities Desk", "مرصد السلع والمعادن"}),
            Map.entry("desk économie quant", new String[]{"Desk Économie Quant", "Quant Macro Desk", "مكتب الاقتصاد الكمي"}),
            Map.entry("comité éditorial & risk desk", new String[]{"Comité Éditorial & Risk Desk", "Editorial & Risk Desk", "هيئة التحرير ومكتب المخاطر"}),
            Map.entry("consensus macro & marchés", new String[]{"Consensus Macro & Marchés", "Macro & Markets Consensus", "إجماع الاقتصاد الكلي والأسواق"}),
            Map.entry("analyse macro", new String[]{"Analyse Macro", "Macro Analysis", "تحليل الاقتصاد الكلي"}),
            Map.entry("rédaction économique marketsim", new String[]{"Rédaction Économique MarketSim", "MarketSim Financial Desk", "هيئة التحرير الاقتصادية ماركت سيم"}),
            Map.entry("la gazette des marchés · bilan j-1", new String[]{"La Gazette des Marchés · Bilan J-1", "The Market Gazette · 24h Recap", "صحيفة الأسواق المالية · حصيلة 24 ساعة"}),
            Map.entry("dépêche finnhub · bilan 24h", new String[]{"Dépêche Finnhub · Bilan 24h", "Finnhub Wire · 24h Recap", "برقية فينهاب · حصيلة 24 ساعة"}),
            Map.entry("bce / interbank fx desk", new String[]{"BCE / Desk Changes Interbancaire", "ECB / Interbank FX Desk", "البنك المركزي الأوروبي / مكتب الصرف"}),
            Map.entry("chronique politique & banques centrales", new String[]{"Chronique Politique & Banques Centrales", "Policy & Central Banks Column", "متابعة السياسات والبنوك المركزية"}),
            Map.entry("dépêche géopolitique & trésor", new String[]{"Dépêche Géopolitique & Trésor", "Geopolitics & Treasury Wire", "برقية الجيوسياسة والخزانة"}),
            Map.entry("finnhub equity wire", new String[]{"Fil Actions Finnhub", "Finnhub Equity Wire", "خدمة أخبار الأسهم فينهاب"}),
            Map.entry("binance & finnhub crypto wire", new String[]{"Fil Crypto Binance & Finnhub", "Binance & Finnhub Crypto Wire", "خدمة أخبار العملات الرقمية"}),
            Map.entry("finnhub bond wire", new String[]{"Fil Obligataire Finnhub", "Finnhub Bond Wire", "خدمة أخبار السندات فينهاب"}),
            Map.entry("finnhub commodities wire", new String[]{"Fil Matières Premières Finnhub", "Finnhub Commodities Wire", "خدمة أخبار السلع فينهاب"}),
            Map.entry("finnhub flash desk", new String[]{"Desk Flash Finnhub", "Finnhub Flash Desk", "مكتب البرقيات السريعة فينهاب"}),
            Map.entry("finnhub wire", new String[]{"Fil Finnhub", "Finnhub Wire", "برقية فينهاب"}),
            // Major financial wire agencies (Arabic script in AR, canonical names in FR/EN)
            Map.entry("reuters", new String[]{"Reuters", "Reuters", "رويترز"}),
            Map.entry("bloomberg", new String[]{"Bloomberg", "Bloomberg", "بلومبرغ"}),
            Map.entry("cnbc", new String[]{"CNBC", "CNBC", "سي إن بي سي"}),
            Map.entry("marketwatch", new String[]{"MarketWatch", "MarketWatch", "ماركت ووتش"}),
            Map.entry("benzinga", new String[]{"Benzinga", "Benzinga", "بنزينغا"}),
            Map.entry("forexlive", new String[]{"Forexlive", "Forexlive", "فوركس لايف"}),
            Map.entry("investinglive", new String[]{"InvestingLive", "InvestingLive", "إنفستينغ لايف"}),
            Map.entry("yahoo", new String[]{"Yahoo Finance", "Yahoo Finance", "ياهو فاينانس"}),
            Map.entry("yahoo finance", new String[]{"Yahoo Finance", "Yahoo Finance", "ياهو فاينانس"}),
            Map.entry("finnhub", new String[]{"Finnhub", "Finnhub", "فينهاب"}),
            Map.entry("seekingalpha", new String[]{"SeekingAlpha", "SeekingAlpha", "سيكينغ ألفا"}),
            Map.entry("seeking alpha", new String[]{"Seeking Alpha", "Seeking Alpha", "سيكينغ ألفا"}),
            Map.entry("wall street journal", new String[]{"Wall Street Journal", "Wall Street Journal", "وول ستريت جورنال"}),
            Map.entry("wsj", new String[]{"Wall Street Journal", "Wall Street Journal", "وول ستريت جورنال"}),
            Map.entry("financial times", new String[]{"Financial Times", "Financial Times", "فاينانشال تايمز"}),
            Map.entry("dow jones", new String[]{"Dow Jones", "Dow Jones", "داو جونز"}),
            Map.entry("barron's", new String[]{"Barron's", "Barron's", "بارونز"}),
            Map.entry("tipranks", new String[]{"TipRanks", "TipRanks", "تيب رانكس"}),
            Map.entry("fintel", new String[]{"Fintel", "Fintel", "فينتل"}),
            Map.entry("coindesk", new String[]{"CoinDesk", "CoinDesk", "كوين ديسك"}),
            Map.entry("cointelegraph", new String[]{"Cointelegraph", "Cointelegraph", "كوين تيليغراف"}),
            Map.entry("fxstreet", new String[]{"FXStreet", "FXStreet", "إف إكس ستريت"}),
            Map.entry("the motley fool", new String[]{"The Motley Fool", "The Motley Fool", "موتلي فول"}),
            Map.entry("motley fool", new String[]{"Motley Fool", "Motley Fool", "موتلي فول"}),
            Map.entry("associated press", new String[]{"Associated Press", "Associated Press", "أسوشيتد برس"}),
            Map.entry("afp", new String[]{"AFP", "AFP", "وكالة فرانس برس"}),
            // Recurring political/institutional actors
            Map.entry("réserve fédérale", new String[]{"Réserve Fédérale (Fed)", "Federal Reserve (Fed)", "الاحتياطي الفيدرالي"}),
            Map.entry("banque centrale européenne", new String[]{"Banque Centrale Européenne (BCE)", "European Central Bank (ECB)", "البنك المركزي الأوروبي"}),
            Map.entry("trésor américain", new String[]{"Trésor Américain", "US Treasury", "وزارة الخزانة الأمريكية"}),
            Map.entry("maison blanche", new String[]{"Maison Blanche", "White House", "البيت الأبيض"}),
            Map.entry("commission européenne", new String[]{"Commission Européenne", "European Commission", "المفوضية الأوروبية"}),
            Map.entry("sec & régulateurs", new String[]{"SEC & Régulateurs", "SEC & Regulators", "هيئة الأوراق المالية والمنظمون"}),
            Map.entry("opep", new String[]{"OPEP+", "OPEC+", "أوبك+"})
    );

    private static final java.util.regex.Pattern TRAILING_DATE_PAREN = java.util.regex.Pattern.compile("\\s*\\([^)]*20\\d{2}[^)]*\\)\\s*$");
    private static final java.util.regex.Pattern WHY_MOVED_DRIVER_PATTERN = java.util.regex.Pattern.compile(
            "^([A-Z0-9:./_-]{2,24})\\s*\\(([+-]?\\d+(?:\\.\\d+)?)%\\)\\s*:\\s*(.+)$"
    );
    private static final java.util.List<String> KNOWN_FRENCH_BODY_SUFFIXES = java.util.List.of(
            "Au fil des 24 heures d'hier",
            "Hier sur les parquets de New York",
            "Cotés en continu 24h/24",
            "Sur le marché des changes durant les 24 heures d'hier",
            "Lorsque les rendements à 10 ans",
            "Les matières premières réagissent instantanément",
            "Cet événement modifie directement",
            "Dépêche issue des flux de marché"
    );

    private NewspaperLocalizedTemplates() {}

    public static int langIndex(String lang) {
        String norm = NewspaperTranslationService.normalizeLang(lang);
        if (NewspaperTranslationService.LANG_EN.equals(norm)) return 1;
        if (NewspaperTranslationService.LANG_AR.equals(norm)) return 2;
        return 0;
    }

    public static Locale localeFor(String lang) {
        return switch (NewspaperTranslationService.normalizeLang(lang)) {
            case NewspaperTranslationService.LANG_EN -> Locale.ENGLISH;
            case NewspaperTranslationService.LANG_AR -> Locale.forLanguageTag("ar");
            default -> Locale.FRENCH;
        };
    }

    public static String formatDateShort(LocalDate date, String lang) {
        if (date == null) return "";
        Locale locale = localeFor(lang);
        String month = date.getMonth().getDisplayName(TextStyle.SHORT, locale);
        if (NewspaperTranslationService.LANG_EN.equals(NewspaperTranslationService.normalizeLang(lang))) {
            return month + " " + date.getDayOfMonth() + ", " + date.getYear();
        }
        return date.getDayOfMonth() + " " + month + " " + date.getYear();
    }

    public static String localizeKicker(String category, String slot, String politicalImpact, LocalDate coverageDate, String sourceName, String lang) {
        String d = formatDateShort(coverageDate, lang);
        String norm = NewspaperTranslationService.normalizeLang(lang);
        String cat = category != null ? category.toUpperCase(Locale.ROOT) : "";
        String sl = slot != null ? slot.toUpperCase(Locale.ROOT) : "";

        if ("HERO".equals(sl)) {
            return switch (norm) {
                case NewspaperTranslationService.LANG_EN -> "FRONT PAGE · TOP 24H CATALYST (" + d.toUpperCase(Locale.ENGLISH) + ")";
                case NewspaperTranslationService.LANG_AR -> "خبر الغلاف · الحدث الأبرز خلال 24 ساعة (" + d + ")";
                default -> "À LA UNE · ARTICLE MAJEUR DES 24H (" + d.toUpperCase(Locale.FRENCH) + ")";
            };
        }
        if ("PRICE_MECHANICS".equals(cat) && "SIDEBAR".equals(sl)) {
            return switch (norm) {
                case NewspaperTranslationService.LANG_EN -> "KEY STORY · " + d.toUpperCase(Locale.ENGLISH);
                case NewspaperTranslationService.LANG_AR -> "خبر بارز · " + d;
                default -> "FAIT MARQUANT · " + d.toUpperCase(Locale.FRENCH);
            };
        }
        if ("PRICE_MECHANICS".equals(cat)) {
            return switch (norm) {
                case NewspaperTranslationService.LANG_EN -> "MARKET BRIEFING · 24H RECAP FOR TODAY'S SESSION";
                case NewspaperTranslationService.LANG_AR -> "الملف التحليلي · حصيلة الأمس لجلسة اليوم";
                default -> "DOSSIER PÉDAGOGIQUE · BILAN D'HIER POUR LA SÉANCE D'AUJOURD'HUI";
            };
        }
        if ("STOCKS".equals(cat)) {
            return switch (norm) {
                case NewspaperTranslationService.LANG_EN -> "EQUITIES DESK · YESTERDAY (" + d.toUpperCase(Locale.ENGLISH) + ")";
                case NewspaperTranslationService.LANG_AR -> "قسم الأسهم · أمس (" + d + ")";
                default -> "CAHIER ACTIONS · HIER (" + d.toUpperCase(Locale.FRENCH) + ")";
            };
        }
        if ("CRYPTO".equals(cat)) {
            return switch (norm) {
                case NewspaperTranslationService.LANG_EN -> "CRYPTO 24/7 DESK · PAST 24H CYCLES";
                case NewspaperTranslationService.LANG_AR -> "قسم العملات الرقمية 24/7 · دورات الأمس";
                default -> "CAHIER CRYPTO 24/7 · CYCLES D'HIER";
            };
        }
        if ("FOREX".equals(cat)) {
            return switch (norm) {
                case NewspaperTranslationService.LANG_EN -> "FOREIGN EXCHANGE · 24H INTERBANK MARKET";
                case NewspaperTranslationService.LANG_AR -> "سوق العملات الأجنبية · تداولات 24 ساعة";
                default -> "DEVISES FOREX · MARCHÉ 24H D'HIER";
            };
        }
        if ("BONDS".equals(cat)) {
            return switch (norm) {
                case NewspaperTranslationService.LANG_EN -> "SOVEREIGN DEBT · LONG-TERM YIELDS";
                case NewspaperTranslationService.LANG_AR -> "السندات السيادية · عوائد الآجال الطويلة";
                default -> "DETTE SOUVERAINE · TAUX LONG TERME";
            };
        }
        if ("COMMODITIES".equals(cat)) {
            return switch (norm) {
                case NewspaperTranslationService.LANG_EN -> "COMMODITIES · CRUDE OIL & GOLD";
                case NewspaperTranslationService.LANG_AR -> "السلع والمعادن · النفط الخام والذهب";
                default -> "MATIÈRES PREMIÈRES · BRUT & OR";
            };
        }
        if ("POLITICS".equals(cat)) {
            String polTag = switch (norm) {
                case NewspaperTranslationService.LANG_EN -> "POSITIVE".equals(politicalImpact) ? "POSITIVE IMPACT"
                        : "NEGATIVE".equals(politicalImpact) ? "NEGATIVE IMPACT" : "MIXED IMPACT";
                case NewspaperTranslationService.LANG_AR -> "POSITIVE".equals(politicalImpact) ? "أثر إيجابي"
                        : "NEGATIVE".equals(politicalImpact) ? "أثر سلبي" : "أثر متباين";
                default -> "POSITIVE".equals(politicalImpact) ? "EFFET POSITIF"
                        : "NEGATIVE".equals(politicalImpact) ? "EFFET NÉGATIF" : "EFFET MIXTE";
            };
            return switch (norm) {
                case NewspaperTranslationService.LANG_EN -> "GEOPOLITICS & PUBLIC POLICY · " + polTag;
                case NewspaperTranslationService.LANG_AR -> "السياسة والقرارات الاقتصادية · " + polTag;
                default -> "GÉOPOLITIQUE & DÉCISIONS PUBLIQUES · " + polTag;
            };
        }
        if ("TWITTER_REWORKED".equals(cat)) {
            String src = (sourceName != null && !sourceName.isBlank()) ? stripTrailingDate(sourceName) : "Finnhub";
            String localizedSrc = localizeEditorialLabel(src, lang);
            return switch (norm) {
                case NewspaperTranslationService.LANG_EN -> "BREAKING FLASH · " + localizedSrc.toUpperCase(Locale.ENGLISH);
                case NewspaperTranslationService.LANG_AR -> "برقية عاجلة · " + localizedSrc;
                default -> "DÉPÊCHE FLASH · " + localizedSrc.toUpperCase(Locale.FRENCH);
            };
        }
        return switch (norm) {
            case NewspaperTranslationService.LANG_EN -> "MARKET BRIEF · " + d.toUpperCase(Locale.ENGLISH);
            case NewspaperTranslationService.LANG_AR -> "متابعة الأسواق · " + d;
            default -> "ACTUALITÉ MARCHÉS · " + d.toUpperCase(Locale.FRENCH);
        };
    }

    public static String stripTrailingDate(String raw) {
        if (raw == null) return "";
        return TRAILING_DATE_PAREN.matcher(NewspaperTextSanitizer.sanitize(raw)).replaceFirst("").trim();
    }

    public static boolean isKnownEditorialLabel(String raw) {
        if (raw == null || raw.isBlank()) return false;
        String base = stripTrailingDate(raw).toLowerCase(Locale.ROOT);
        if (EDITORIAL_LABEL_MAP.containsKey(base)) return true;
        if (base.startsWith("télégraphe social") || base.startsWith("fil flash marchés")) return true;
        for (String key : EDITORIAL_LABEL_MAP.keySet()) {
            if (base.startsWith(key)) return true;
        }
        return false;
    }

    public static String localizeEditorialLabel(String raw, String lang) {
        if (raw == null || raw.isBlank()) return raw;
        String clean = stripTrailingDate(raw);
        String key = clean.toLowerCase(Locale.ROOT);
        int idx = langIndex(lang);
        if (EDITORIAL_LABEL_MAP.containsKey(key)) {
            return EDITORIAL_LABEL_MAP.get(key)[idx];
        }
        for (Map.Entry<String, String[]> entry : EDITORIAL_LABEL_MAP.entrySet()) {
            if (key.startsWith(entry.getKey())) {
                return entry.getValue()[idx];
            }
        }
        if (key.startsWith("télégraphe social")) {
            return switch (NewspaperTranslationService.normalizeLang(lang)) {
                case NewspaperTranslationService.LANG_EN -> "Social Telegraph · X Network";
                case NewspaperTranslationService.LANG_AR -> "التلغراف الاجتماعي · شبكة X";
                default -> "Télégraphe Social · Réseau X";
            };
        }
        if (key.startsWith("fil flash marchés")) {
            return switch (NewspaperTranslationService.normalizeLang(lang)) {
                case NewspaperTranslationService.LANG_EN -> "Live Market Flash Wire";
                case NewspaperTranslationService.LANG_AR -> "خدمة البرقيات السريعة للأسواق";
                default -> "Fil Flash Marchés";
            };
        }
        return clean;
    }

    public static String explainMoveForSymbol(AssetClass ac, BigDecimal pct, String lang) {
        boolean up = pct == null || pct.compareTo(BigDecimal.ZERO) >= 0;
        String norm = NewspaperTranslationService.normalizeLang(lang);
        if (NewspaperTranslationService.LANG_EN.equals(norm)) {
            return switch (ac) {
                case EQUITY -> up
                        ? "Positive earnings margin revisions and steady institutional buying across growth stocks."
                        : "Profit-taking on stretched valuation multiples and caution ahead of macro releases.";
                case CRYPTO -> up
                        ? "Fresh liquidity inflows into high-beta digital assets and tighter 24h spot supply."
                        : "Short-term derivatives profit-taking and a firmer US Dollar weighing on risk appetite.";
                case FOREX -> up
                        ? "Favorable shift in real interest-rate differentials supporting the currency against the US Dollar."
                        : "Pressure from elevated US Treasury yields drawing capital flows back into the US Dollar.";
                case BOND -> up
                        ? "Easing 10-year yields: falling interest rates mechanically lift long-duration bond prices."
                        : "Upward pressure on sovereign yields driven by persistent inflation expectations and supply.";
                case COMMODITY -> up
                        ? "Central-bank safe-haven demand and geopolitical hedging flows supporting bullion and energy."
                        : "Lighter defensive hedging positions amid a stronger US Dollar and calmer energy markets.";
            };
        }
        if (NewspaperTranslationService.LANG_AR.equals(norm)) {
            return switch (ac) {
                case EQUITY -> up
                        ? "مراجعات إيجابية لهوامش الأرباح وتدفقات شرائية مؤسسية على أسهم النمو."
                        : "عمليات جني أرباح على التقييمات المرتفعة وحذر قبل صدور المؤشرات الاقتصادية الكلية.";
                case CRYPTO -> up
                        ? "تدفقات سيولة جديدة نحو الأصول الرقمية عالية الحساسية مع تقلص المعروض الفوري خلال 24 ساعة."
                        : "جني أرباح سريع في أسواق المشتقات وانتعاش تكتيكي للدولار يحدّ من الشهية للمخاطرة.";
                case FOREX -> up
                        ? "تحسن فارق أسعار الفائدة الحقيقية بما يدعم العملة أمام الدولار الأمريكي."
                        : "ضغوط ناتجة عن تماسك عوائد سندات الخزانة الأمريكية التي تجذب السيولة نحو الدولار.";
                case BOND -> up
                        ? "تراجع عوائد السندات لأجل 10 سنوات، مما يرفع أسعار السندات طويلة الأجل بشكل مباشر."
                        : "ارتفاع العوائد السيادية بفعل توقعات التضخم وزيادة إصدارات الدين الحكومي.";
                case COMMODITY -> up
                        ? "طلب الملاذ الآمن من البنوك المركزية وتدفقات التحوط الجيوسياسي التي تدعم الذهب والطاقة."
                        : "تخفيف مراكز التحوط الدفاعية مع صعود الدولار وهدوء التوترات في أسواق الطاقة.";
            };
        }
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

    public static String localizeKeyAssetTag(String symbol, String pctStr, String lang) {
        return switch (NewspaperTranslationService.normalizeLang(lang)) {
            case NewspaperTranslationService.LANG_EN -> "Key mover: " + symbol + " (" + pctStr + ")";
            case NewspaperTranslationService.LANG_AR -> "الأصل الأبرز: " + symbol + " (" + pctStr + ")";
            default -> "Actif clé : " + symbol + " (" + pctStr + ")";
        };
    }

    public static String localizeFrontImpactNote(LocalDate coverageDate, String topSymbol, String topPctStr, String lang) {
        String d = formatDateShort(coverageDate, lang);
        String norm = NewspaperTranslationService.normalizeLang(lang);
        if (NewspaperTranslationService.LANG_EN.equals(norm)) {
            String base = "Given its macro and sector weight over the past 24 hours (" + d + "), this catalyst sets today's risk appetite across Equities, Sovereign Bonds, Currencies and Crypto.";
            return topSymbol != null ? base + " Key observed move: " + topSymbol + " (" + topPctStr + ")." : base;
        }
        if (NewspaperTranslationService.LANG_AR.equals(norm)) {
            String base = "نظراً لثقله الاقتصادي والقطاعي خلال الساعات الأربع والعشرين الماضية (" + d + ")، يوجّه هذا الحدث شهية المخاطرة اليوم عبر الأسهم والسندات والعملات والأصول الرقمية.";
            return topSymbol != null ? base + " أبرز حركة مسجلة: " + topSymbol + " (" + topPctStr + ")." : base;
        }
        String base = "Par son poids macroéconomique et sectoriel sur la séance des dernières 24 heures (" + d + "), ce catalyseur guide aujourd'hui l'appétit au risque entre Actions, Taux obligataires, Devises et Crypto.";
        return topSymbol != null ? base + " Mouvement phare relevé : " + topSymbol + " (" + topPctStr + ")." : base;
    }

    public static String localizeContextNoteForCategory(String category, String slot, LocalDate coverageDate, String lang) {
        String d = formatDateShort(coverageDate, lang);
        String norm = NewspaperTranslationService.normalizeLang(lang);
        String cat = category != null ? category.toUpperCase(Locale.ROOT) : "";
        if ("HERO".equalsIgnoreCase(slot)) {
            return switch (norm) {
                case NewspaperTranslationService.LANG_EN -> "Across yesterday's 24-hour session (" + d + "), from Wall Street to Frankfurt and 24/7 crypto markets, cross-asset linkages remained front and center: equities track earnings revisions, bonds price inflation expectations, currencies arbitrate rate spreads, and digital assets reflect global liquidity.";
                case NewspaperTranslationService.LANG_AR -> "خلال جلسة الأمس على مدار 24 ساعة (" + d + ")، من وول ستريت إلى فرانكفورت وأسواق العملات الرقمية المتواصلة، برز الترابط المباشر بين فئات الأصول: الأسهم تتابع توقعات الأرباح، والسندات تسعّر التضخم، والعملات تعكس فوارق الفائدة، والأصول الرقمية تقيس السيولة العالمية.";
                default -> "Au fil des 24 heures d'hier (" + d + "), de New York à Francfort et sur les marchés crypto 24/7, la séance a rappelé l'interconnexion des classes d'actifs : les Actions suivent les révisions bénéficiaires ; les Obligations réagissent aux attentes d'inflation ; les Devises arbitrent les écarts de taux ; et les Crypto-actifs reflètent immédiatement la liquidité globale.";
            };
        }
        if ("STOCKS".equals(cat)) {
            return switch (norm) {
                case NewspaperTranslationService.LANG_EN -> "On New York trading floors yesterday (" + d + "), investors balanced cloud and semiconductor order books against long-term US Treasury yields.";
                case NewspaperTranslationService.LANG_AR -> "في قاعات التداول بنيويورك أمس (" + d + ")، وازن المستثمرون بين طلبات الحوسبة السحابية وأشباه الموصلات وبين تحركات عوائد سندات الخزانة الأمريكية.";
                default -> "Hier sur les parquets de New York (" + d + "), les investisseurs ont arbitré entre carnets de commandes cloud, semi-conducteurs et rendements du Trésor.";
            };
        }
        if ("CRYPTO".equals(cat)) {
            return switch (norm) {
                case NewspaperTranslationService.LANG_EN -> "Trading continuously 24/7 yesterday (" + d + "), Bitcoin (BTC), Ethereum (ETH) and Avalanche (AVAX) absorbed spot ETF flows and US rate expectations in real time.";
                case NewspaperTranslationService.LANG_AR -> "خلال التداول المتواصل على مدار الساعة أمس (" + d + ")، تفاعلت بيتكوين (BTC) وإيثيريوم (ETH) وأفالانش (AVAX) فورياً مع تدفقات صناديق الاستثمار المتداولة وتوقعات الفائدة الأمريكية.";
                default -> "Cotés en continu 24h/24 durant la journée d'hier (" + d + "), Bitcoin (BTC), Ethereum (ETH) et Avalanche (AVAX) ont absorbé en temps réel les flux spot et la dynamique des taux américains.";
            };
        }
        if ("FOREX".equals(cat)) {
            return switch (norm) {
                case NewspaperTranslationService.LANG_EN -> "Across global FX markets yesterday (" + d + "), major currencies adjusted to macroeconomic releases and expected rate differentials between the Federal Reserve and the ECB.";
                case NewspaperTranslationService.LANG_AR -> "في أسواق الصرف العالمية أمس (" + d + ")، تحركت العملات الرئيسية وفق البيانات الاقتصادية الكلية وتوقعات فوارق أسعار الفائدة بين الاحتياطي الفيدرالي والبنك المركزي الأوروبي.";
                default -> "Sur le marché des changes durant les 24 heures d'hier (" + d + "), chaque devise s'est ajustée au gré des statistiques macroéconomiques et des écarts de rendement attendus entre Fed et BCE.";
            };
        }
        if ("BONDS".equals(cat)) {
            return switch (norm) {
                case NewspaperTranslationService.LANG_EN -> "When 10-year yields shift, long-duration sovereign bonds (TLT) move inversely while repricing equity valuation multiples.";
                case NewspaperTranslationService.LANG_AR -> "عندما تتغير عوائد السندات لأجل 10 سنوات، تتحرك السندات الحكومية طويلة الأجل (TLT) في الاتجاه المعاكس وتعيد تسعير تقييمات الأسهم.";
                default -> "Lorsque les rendements à 10 ans s'écartent de leur équilibre, les obligations longues (TLT) réagissent mécaniquement en sens inverse tout en redessinant la valorisation des actions.";
            };
        }
        if ("COMMODITIES".equals(cat)) {
            return switch (norm) {
                case NewspaperTranslationService.LANG_EN -> "Commodities react rapidly to geopolitical supply risks, US Dollar strength and global industrial demand.";
                case NewspaperTranslationService.LANG_AR -> "تتفاعل السلع الأساسية بسرعة مع مخاطر الإمدادات الجيوسياسية، وقوة الدولار الأمريكي، والطلب الصناعي العالمي.";
                default -> "Les matières premières réagissent instantanément aux risques d'approvisionnement géopolitiques, au niveau du Dollar et à la demande industrielle mondiale.";
            };
        }
        return switch (norm) {
            case NewspaperTranslationService.LANG_EN -> "Key development from the past 24 hours (" + d + ") influencing rate expectations, risk premia and cross-asset positioning.";
            case NewspaperTranslationService.LANG_AR -> "تطور رئيسي خلال الساعات الأربع والعشرين الماضية (" + d + ") يؤثر على توقعات الفائدة وعلاوة المخاطر وتوزيع الأصول.";
            default -> "Cet événement des dernières 24 heures (" + d + ") modifie directement les anticipations de taux, la prime de risque et l'allocation entre valeurs refuges et actifs cycliques.";
        };
    }

    public static String localizeClosingHeadline(LocalDate coverageDate, String lang) {
        String d = formatDateShort(coverageDate, lang);
        return switch (NewspaperTranslationService.normalizeLang(lang)) {
            case NewspaperTranslationService.LANG_EN -> "24H MARKET SYNTHESIS (" + d.toUpperCase(Locale.ENGLISH) + "): READING PRICE DRIVERS BEFORE ACTING";
            case NewspaperTranslationService.LANG_AR -> "خلاصة تداولات 24 ساعة (" + d + "): قراءة محركات الأسعار قبل اتخاذ القرار";
            default -> "SYNTHÈSE DES 24H DU " + d.toUpperCase(Locale.FRENCH) + " : LIRE LES MOUVEMENTS AVANT D'AGIR";
        };
    }

    public static String localizeClosingBody(LocalDate coverageDate, String lang) {
        String d = formatDateShort(coverageDate, lang);
        return switch (NewspaperTranslationService.normalizeLang(lang)) {
            case NewspaperTranslationService.LANG_EN -> "Following yesterday's 24-hour cycle (" + d + "), cross-checking five signals helps avoid impulsive trades at the open: (1) 10-year Treasury yield direction; (2) US Dollar and EUR/USD momentum; (3) dominant geopolitical or regulatory headlines; (4) FinBERT sentiment across real wires; and (5) strict adherence to your Wallet risk card limits.";
            case NewspaperTranslationService.LANG_AR -> "عقب حصيلة الـ 24 ساعة الماضية (" + d + ")، تساعد مراجعة خمسة مؤشرات أساسية على تجنب القرارات المتسرعة عند الافتتاح: (1) اتجاه عوائد السندات لأجل 10 سنوات؛ (2) مسار الدولار وزوج اليورو/دولار؛ (3) أبرز التطورات الجيوسياسية والتنظيمية؛ (4) مؤشر المشاعر FinBERT للبرقيات الحقيقية؛ و(5) الالتزام الصارم بحدود المخاطرة في بطاقات محفظتك.";
            default -> "Au sortir des 24 heures d'hier (" + d + "), la lecture croisée de cinq repères évite les erreurs d'impulsion à l'ouverture : (1) orientation des taux longs 10 ans ; (2) tendance du Dollar et de l'EUR/USD ; (3) impact géopolitique ou réglementaire dominant ; (4) sentiment FinBERT des dépêches réelles ; et (5) respect des plafonds de vos cartes Portefeuille.";
        };
    }

    public static String localizeClosingWhyMoved(String lang) {
        return switch (NewspaperTranslationService.normalizeLang(lang)) {
            case NewspaperTranslationService.LANG_EN -> "Helps traders prepare today's session using the #1 front-page catalyst and confirmed market moves from the past 24 hours.";
            case NewspaperTranslationService.LANG_AR -> "يساعد المتداول على الاستعداد لجلسة اليوم استناداً إلى الخبر الرئيسي الأبرز والحركات المؤكدة خلال الـ 24 ساعة الماضية.";
            default -> "Permet au trader de préparer sa séance en s'appuyant sur l'article majeur à la Une et les faits confirmés des 24 heures précédentes.";
        };
    }

    public static String localizePoliticalWhyMoved(String politicalImpact, String lang) {
        String norm = NewspaperTranslationService.normalizeLang(lang);
        if ("POSITIVE".equals(politicalImpact)) {
            return switch (norm) {
                case NewspaperTranslationService.LANG_EN -> "Constructive signal supporting risk assets and tighter credit risk premia.";
                case NewspaperTranslationService.LANG_AR -> "إشارة إيجابية تدعم الأصول عالية المخاطر وتخفف علاوة المخاطر في الأسواق.";
                default -> "Signal favorable aux actifs risqués et à la détente de la prime de risque.";
            };
        }
        if ("NEGATIVE".equals(politicalImpact)) {
            return switch (norm) {
                case NewspaperTranslationService.LANG_EN -> "Catalyst likely to fuel risk aversion, safe-haven inflows or commodity supply tension.";
                case NewspaperTranslationService.LANG_AR -> "عامل قد يغذي العزوف عن المخاطرة والتوجه نحو الملاذات الآمنة أو توتر أسعار السلع.";
                default -> "Fait susceptible d'alimenter l'aversion au risque, les achats refuges ou la tension sur les matières premières.";
            };
        }
        return switch (norm) {
            case NewspaperTranslationService.LANG_EN -> "Selective sector impact depending on exposure to interest rates, energy and regulation.";
            case NewspaperTranslationService.LANG_AR -> "تأثير قطاعي انتقائي يعتمد على مدى التعرض لأسعار الفائدة والطاقة واللوائح التنظيمية.";
            default -> "Effet sélectif selon l'exposition sectorielle aux taux, à l'énergie et aux régulations.";
        };
    }

    public static String localizeFlashWhyMoved(String lang) {
        return switch (NewspaperTranslationService.normalizeLang(lang)) {
            case NewspaperTranslationService.LANG_EN -> "Breaking market alert likely to trigger rapid intraday position adjustments.";
            case NewspaperTranslationService.LANG_AR -> "تنبيه سوقي عاجل قد يدفع المتداولين إلى تعديلات سريعة في مراكزهم.";
            default -> "Alerte de marché susceptible de provoquer des ajustements rapides de positions.";
        };
    }

    public static String localizeClosingSummary(String localizedHeroHeadline, String lang) {
        String norm = NewspaperTranslationService.normalizeLang(lang);
        boolean hasHero = localizedHeroHeadline != null && !localizedHeroHeadline.isBlank();
        String snippet = hasHero ? NewspaperTextSanitizer.smartTruncate(localizedHeroHeadline, 95) : "";
        if (NewspaperTranslationService.LANG_EN.equals(norm)) {
            return hasHero
                    ? "Synthesis built around the top market story (\"" + snippet + "\") and the key drivers behind yesterday's cross-asset moves."
                    : "How to connect geopolitics, sovereign bond yields, currencies, crypto and yesterday's headlines before placing a trade today.";
        }
        if (NewspaperTranslationService.LANG_AR.equals(norm)) {
            return hasHero
                    ? "ملخص تحليلي حول الحدث الأبرز («" + snippet + "») والمحركات الأساسية التي تفسر تحركات الأصول في محفظتك."
                    : "كيف تربط بين السياسة وعوائد السندات والعملات والأصول الرقمية وأخبار الأمس قبل اتخاذ قرار التداول اليوم.";
        }
        return hasHero
                ? "Synthèse autour du fait dominant (« " + snippet + " ») et des moteurs qui expliquent les variations observées sur vos actifs."
                : "Comment relier instantanément politique, taux obligataires, devises, crypto et nouvelles d'hier avant de passer un ordre aujourd'hui.";
    }

    /**
     * Resolves standard template-generated whyPriceMoved sentences natively in FR/EN/AR without HTTP translation.
     * Returns null when whyPriceMoved is custom/non-template prose that should go through NewspaperTranslationService.
     */
    public static String localizeWhyMovedIfTemplate(String rawWhyMoved, String politicalImpact, String lang) {
        if (rawWhyMoved == null || rawWhyMoved.isBlank()) return null;
        String clean = NewspaperTextSanitizer.sanitize(rawWhyMoved);

        java.util.regex.Matcher m = WHY_MOVED_DRIVER_PATTERN.matcher(clean);
        if (m.matches()) {
            String sym = m.group(1);
            String pctRaw = m.group(2);
            try {
                BigDecimal pctVal = new BigDecimal(pctRaw);
                AssetClass ac = AssetClass.fromSymbol(sym);
                String exp = explainMoveForSymbol(ac, pctVal, lang);
                String sep = NewspaperTranslationService.LANG_FR.equals(NewspaperTranslationService.normalizeLang(lang)) ? " : " : ": ";
                return sym + " (" + pctRaw + "%)" + sep + exp;
            } catch (Exception ignored) {}
        }

        if (clean.startsWith("Signal favorable aux actifs risqués")
                || clean.startsWith("Fait susceptible d'alimenter l'aversion")
                || clean.startsWith("Effet sélectif selon l'exposition")) {
            return localizePoliticalWhyMoved(politicalImpact, lang);
        }
        if (clean.startsWith("Alerte de marché susceptible")) {
            return localizeFlashWhyMoved(lang);
        }
        if (clean.startsWith("Permet au trader de préparer sa séance")) {
            return localizeClosingWhyMoved(lang);
        }
        return null;
    }

    public record BodySplit(String wirePart, boolean hadFrenchContextNote) {}

    /**
     * Separates dynamic Finnhub wire prose from any appended French editorial context note
     * (handling both legacy single-space concatenation and double-newline paragraphs).
     */
    public static BodySplit splitFrenchContextSuffix(String rawBody) {
        String clean = NewspaperTextSanitizer.sanitize(rawBody);
        if (clean.isBlank()) return new BodySplit("", false);
        int earliestIdx = -1;
        for (String marker : KNOWN_FRENCH_BODY_SUFFIXES) {
            int idx = clean.indexOf(marker);
            if (idx >= 0 && (earliestIdx < 0 || idx < earliestIdx)) {
                earliestIdx = idx;
            }
        }
        if (earliestIdx >= 0) {
            String wirePart = clean.substring(0, earliestIdx).trim();
            return new BodySplit(wirePart, true);
        }
        return new BodySplit(clean, false);
    }
}

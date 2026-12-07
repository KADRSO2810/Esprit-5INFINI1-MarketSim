package com.marketsimulator.service.assistant;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.domain.NewsArticle;
import com.marketsimulator.domain.Role;
import com.marketsimulator.domain.User;
import com.marketsimulator.dto.MarketQuoteDto;
import com.marketsimulator.dto.PortfolioSummaryDto;
import com.marketsimulator.dto.PositionDto;
import com.marketsimulator.dto.assistant.AssistantDtos.*;
import com.marketsimulator.dto.learning.UserLearningProfileDto;
import com.marketsimulator.repository.NewsArticleRepository;
import com.marketsimulator.service.PortfolioService;
import com.marketsimulator.service.learning.LearningService;
import com.marketsimulator.service.market.MarketDataIngestionService;
import com.marketsimulator.service.multiasset.MultiAssetMarketService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Copilote IA MarketSim (Backend intelligent temps réel) :
 * - Tolérant aux fautes de frappe (AZERTY/QWERTY + distance de Levenshtein, ex: "zpple" -> AAPL)
 * - Prix en temps réel de toutes les actions (Finnhub Live + Watchlist), Cryptos (Binance),
 *   Forex, Matières Premières (Or, Pétrole) et Obligations
 * - Consultation directe du Portefeuille utilisateur, News FinBERT & Académie
 * - Calculateur de coût d'ordre / rendement / mathématiques financières
 * - Encyclopédie complète Finance, Quant, Risque, Bâle III/SHAP, Actuariat & Guide MarketSim
 * - Escalade vers Réclamation Admin uniquement en cas de problème / plainte
 * - Support optionnel d'un LLM externe (Gemini / OpenAI / Groq) enrichi par le contexte temps réel (RAG)
 */
@Slf4j
@Service
public class MarketSimCopilotService {

    private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();
    private static final HttpClient HTTP_CLIENT = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .build();

    @Autowired(required = false)
    private MarketDataIngestionService ingestionService;

    @Autowired(required = false)
    private MultiAssetMarketService multiAssetMarketService;

    @Autowired(required = false)
    private PortfolioService portfolioService;

    @Autowired(required = false)
    private NewsArticleRepository newsArticleRepository;

    @Autowired(required = false)
    private LearningService learningService;

    @Value("${app.finnhub.api-key:}")
    private String finnhubApiKey;

    @Value("${app.chatbot.llm-provider:none}")
    private String llmProvider;

    @Value("${app.chatbot.llm-api-key:}")
    private String llmApiKey;

    @Value("${app.chatbot.llm-model:}")
    private String llmModel;

    private record AssetDef(String symbol, String displayName, String assetClass, String currency, List<String> aliases) {}

    private static final List<AssetDef> ASSETS = List.of(
            // Actions US majeures (Watchlist + Populaires)
            new AssetDef("AAPL", "Apple Inc.", "EQUITY", "USD", List.of("apple", "aapl", "iphone", "aple")),
            new AssetDef("MSFT", "Microsoft Corp.", "EQUITY", "USD", List.of("microsoft", "msft", "windows")),
            new AssetDef("NVDA", "NVIDIA Corp.", "EQUITY", "USD", List.of("nvidia", "nvda", "nvdia")),
            new AssetDef("TSLA", "Tesla Inc.", "EQUITY", "USD", List.of("tesla", "tsla")),
            new AssetDef("AMZN", "Amazon.com Inc.", "EQUITY", "USD", List.of("amazon", "amzn", "amazone")),
            new AssetDef("GOOGL", "Alphabet Inc. (Google)", "EQUITY", "USD", List.of("google", "alphabet", "googl", "goog")),
            new AssetDef("META", "Meta Platforms", "EQUITY", "USD", List.of("meta", "facebook")),
            new AssetDef("NFLX", "Netflix Inc.", "EQUITY", "USD", List.of("netflix", "nflx")),
            new AssetDef("AMD", "Advanced Micro Devices", "EQUITY", "USD", List.of("amd")),
            new AssetDef("INTC", "Intel Corp.", "EQUITY", "USD", List.of("intel", "intc")),
            new AssetDef("JPM", "JPMorgan Chase", "EQUITY", "USD", List.of("jpmorgan", "jpm", "jp morgan")),
            new AssetDef("BABA", "Alibaba Group", "EQUITY", "USD", List.of("alibaba", "baba")),
            new AssetDef("DIS", "Walt Disney Co.", "EQUITY", "USD", List.of("disney", "dis")),
            // Actions US additionnelles (récupérées en direct via Finnhub REST)
            new AssetDef("KO", "Coca-Cola Co.", "EQUITY", "USD", List.of("coca", "cocacola", "coca-cola")),
            new AssetDef("MCD", "McDonald's Corp.", "EQUITY", "USD", List.of("mcdonalds", "mcdo", "mcd")),
            new AssetDef("NKE", "Nike Inc.", "EQUITY", "USD", List.of("nike", "nke")),
            new AssetDef("UBER", "Uber Technologies", "EQUITY", "USD", List.of("uber")),
            new AssetDef("ORCL", "Oracle Corp.", "EQUITY", "USD", List.of("oracle", "orcl")),
            new AssetDef("PLTR", "Palantir Technologies", "EQUITY", "USD", List.of("palantir", "pltr")),
            new AssetDef("COIN", "Coinbase Global", "EQUITY", "USD", List.of("coinbase")),
            new AssetDef("SPOT", "Spotify Technology", "EQUITY", "USD", List.of("spotify", "spot")),
            new AssetDef("V", "Visa Inc.", "EQUITY", "USD", List.of("visa")),
            new AssetDef("MA", "Mastercard Inc.", "EQUITY", "USD", List.of("mastercard")),
            new AssetDef("BA", "Boeing Co.", "EQUITY", "USD", List.of("boeing")),
            new AssetDef("PYPL", "PayPal Holdings", "EQUITY", "USD", List.of("paypal", "pypl")),
            new AssetDef("SPY", "S&P 500 ETF (SPY)", "EQUITY", "USD", List.of("sp500", "s&p500", "s&p", "spy")),
            new AssetDef("QQQ", "Nasdaq 100 ETF (QQQ)", "EQUITY", "USD", List.of("nasdaq", "qqq")),
            // Cryptomonnaies 24/7 (Binance)
            new AssetDef("BINANCE:BTCUSDT", "Bitcoin (BTC/USDT)", "CRYPTO", "USD", List.of("bitcoin", "btc", "btcusdt")),
            new AssetDef("BINANCE:ETHUSDT", "Ethereum (ETH/USDT)", "CRYPTO", "USD", List.of("ethereum", "ether", "eth", "ethusdt")),
            new AssetDef("BINANCE:SOLUSDT", "Solana (SOL/USDT)", "CRYPTO", "USD", List.of("solana", "sol", "solusdt")),
            new AssetDef("BINANCE:XRPUSDT", "Ripple (XRP/USDT)", "CRYPTO", "USD", List.of("ripple", "xrp", "xrpusdt")),
            new AssetDef("BINANCE:BNBUSDT", "BNB (BNB/USDT)", "CRYPTO", "USD", List.of("bnb", "bnbusdt")),
            new AssetDef("BINANCE:AVAXUSDT", "Avalanche (AVAX/USDT)", "CRYPTO", "USD", List.of("avalanche", "avax")),
            new AssetDef("BINANCE:DOGEUSDT", "Dogecoin (DOGE/USDT)", "CRYPTO", "USD", List.of("dogecoin", "doge")),
            new AssetDef("BINANCE:ADAUSDT", "Cardano (ADA/USDT)", "CRYPTO", "USD", List.of("cardano", "ada")),
            new AssetDef("BINANCE:DOTUSDT", "Polkadot (DOT/USDT)", "CRYPTO", "USD", List.of("polkadot", "dot")),
            new AssetDef("BINANCE:LINKUSDT", "Chainlink (LINK/USDT)", "CRYPTO", "USD", List.of("chainlink", "link")),
            new AssetDef("BINANCE:LTCUSDT", "Litecoin (LTC/USDT)", "CRYPTO", "USD", List.of("litecoin", "ltc")),
            // Matières premières, Forex & Obligations
            new AssetDef("XAUUSD", "Or Spot (Gold XAU/USD)", "COMMODITY", "USD", List.of("gold", "xau", "xauusd", "once d'or")),
            new AssetDef("XAGUSD", "Argent Spot (Silver XAG/USD)", "COMMODITY", "USD", List.of("silver", "xag", "xagusd")),
            new AssetDef("WTI", "Pétrole Brut WTI", "COMMODITY", "USD", List.of("petrole", "wti", "oil", "brent", "baril")),
            new AssetDef("EUR/USD", "Euro / Dollar (EUR/USD)", "FOREX", "USD", List.of("eurusd", "eur/usd", "euro dollar")),
            new AssetDef("GBP/USD", "Livre / Dollar (GBP/USD)", "FOREX", "USD", List.of("gbpusd", "gbp/usd", "livre sterling")),
            new AssetDef("USD/JPY", "Dollar / Yen (USD/JPY)", "FOREX", "JPY", List.of("usdjpy", "usd/jpy", "yen")),
            new AssetDef("US10Y", "Obligation US Treasury 10 Ans", "BOND", "USD", List.of("us10y", "treasury", "bon du tresor"))
    );

    private record KnowledgeEntry(String id, List<String> keywords, String answer, String actionLabel, String actionTo) {}

    private static final List<KnowledgeEntry> FINANCE_ENCYCLOPEDIA = List.of(
            new KnowledgeEntry("RSI", List.of("rsi", "relative strength", "surachat", "survente"),
                    "Le **RSI (Relative Strength Index)** est un oscillateur de momentum compris entre **0 et 100** (calculé généralement sur 14 périodes) :\n• **RSI > 70** : zone de **surachat** (risque de correction ou prise de profits).\n• **RSI < 30** : zone de **survente** (potentiel rebond technique).\n• **RSI ≈ 50** : équilibre neutre.\nVous pouvez le tester sur n'importe quel actif dans le **Strategy Lab** ou le **Backtesting**.",
                    "Tester RSI dans Strategy Lab", "/app/strategies"),
            new KnowledgeEntry("MACD", List.of("macd", "convergence", "divergence", "histogramme"),
                    "Le **MACD (Moving Average Convergence Divergence)** mesure la dynamique de tendance en comparant deux moyennes mobiles exponentielles (**EMA 12 - EMA 26**) avec une ligne de signal (**EMA 9**) :\n• Croisement MACD au-dessus du Signal → **signal haussier**.\n• Croisement en dessous → **signal baissier**.\n• Une divergence prix/MACD annonce souvent un essoufflement de tendance.",
                    "Backtester le MACD", "/app/backtesting"),
            new KnowledgeEntry("BOLLINGER", List.of("bollinger", "bandes", "bande", "squeeze"),
                    "Les **Bandes de Bollinger** encadrent une moyenne mobile (SMA 20) à **±2 écarts-types** :\n• **Squeeze (resserrement)** : faible volatilité annonçant souvent un breakout explosif.\n• **Contact bande supérieure/inférieure** : indique une extension de prix forte (mean-reversion ou tendance forte selon le contexte).",
                    "Ouvrir Backtesting", "/app/backtesting"),
            new KnowledgeEntry("SMA_EMA", List.of("moyenne mobile", "sma", "ema", "golden cross", "death cross"),
                    "Les **Moyennes Mobiles** lissent le bruit de prix :\n• **SMA (Simple)** : moyenne arithmétique sur N périodes.\n• **EMA (Exponentielle)** : donne plus de poids aux prix récents (réagit plus vite).\n• **Golden Cross** (SMA 50 passe au-dessus de SMA 200) → signal haussier majeur ; **Death Cross** → signal baissier.",
                    "Ouvrir Strategy Lab", "/app/strategies"),
            new KnowledgeEntry("VAR_CVAR", List.of("var", "value at risk", "cvar", "expected shortfall", "perte maximale"),
                    "La **VaR 95% (Value at Risk)** estime la perte maximale probable sur un horizon donné avec 95% de confiance (il reste 5% de chance de perdre davantage).\nLa **CVaR (Expected Shortfall)** va plus loin : elle mesure la **perte moyenne dans les 5% pires scénarios** (risque de queue extrême). MarketSim calcule ces métriques en temps réel dans votre portefeuille !",
                    "Voir mon Risque Portefeuille", "/app/wallet"),
            new KnowledgeEntry("SHARPE", List.of("sharpe", "sortino", "drawdown", "ratio de sharpe"),
                    "• **Ratio de Sharpe** = `(Rendement - Taux sans risque) / Volatilité` : mesure la performance ajustée du risque (> 1 = bon, > 2 = excellent).\n• **Max Drawdown** : la plus forte chute pic-à-creux subie par un portefeuille ou une stratégie.\n• **Sortino** : comme Sharpe, mais ne pénalise que la volatilité baissière.",
                    "Mesurer sur Backtesting", "/app/backtesting"),
            new KnowledgeEntry("STOP_LOSS_TP", List.of("stop loss", "stop-loss", "take profit", "take-profit", "trailing", "tp", "sl"),
                    "• **Stop-Loss (SL)** : seuil automatique qui coupe une position en perte pour protéger votre capital (règle pro : ne jamais risquer plus de **1% à 2%** du capital par trade).\n• **Take-Profit (TP)** : objectif qui verrouille automatiquement vos gains.\n• **Trailing Stop** : suit la hausse du cours à distance fixe pour laisser courir les gains tout en protégeant le profit.",
                    "Ouvrir Structureur Anti-Pertes", "/app/structurer"),
            new KnowledgeEntry("ORDER_TYPES", List.of("market order", "ordre limite", "ordre au marche", "limit order", "spread", "slippage", "carnet"),
                    "• **Ordre au Marché (Market)** : exécution immédiate au meilleur prix disponible (risque de *slippage* en forte volatilité).\n• **Ordre Limite (Limit)** : vous fixez le prix exact maximum (achat) ou minimum (vente), sans garantie d'exécution immédiate.\n• **Spread Bid/Ask** : écart entre le meilleur prix acheteur et vendeur dans le carnet d'ordres.",
                    "Pratiquer sur Terminal Live", "/app/"),
            new KnowledgeEntry("SHORT_LEVERAGE", List.of("short", "vente a decouvert", "levier", "leverage", "marge", "margin", "liquidation"),
                    "• **Vente à découvert (Short)** : parier sur la baisse d'un actif en le vendant d'abord pour le racheter moins cher ensuite.\n• **Effet de levier (ex. 5x)** : multiplie à la fois vos gains **et** vos pertes par 5 — une baisse de 20% entraîne une liquidation totale si non protégée par un Stop-Loss !",
                    "Tester en Flash Crash Arena", "/app/arena"),
            new KnowledgeEntry("PER_FUNDAMENTAL", List.of("per", "p/e", "pe ratio", "roe", "ebitda", "dcf", "eps", "bpa", "dividende", "market cap", "capitalisation", "bilan", "10-k", "fondamentale"),
                    "Les ratios clés d'**Analyse Fondamentale** :\n• **P/E (PER)** = `Prix / Bénéfice par action (EPS)` : indique combien d'années de bénéfices le marché paie.\n• **ROE** = `Résultat Net / Capitaux Propres` : rentabilité des capitaux (> 15% = très solide).\n• **DCF (Discounted Cash Flow)** : actualise les flux de trésorerie futurs pour estimer la valeur intrinsèque d'une action.",
                    "Ouvrir Analyse Fondamentale", "/app/fundamentals"),
            new KnowledgeEntry("MACRO", List.of("inflation", "taux d'interet", "taux interet", "fed", "bce", "stagflation", "recession", "pib", "gdp", "banque centrale"),
                    "Impact **Macroéconomique** sur les marchés :\n• **Hausse des taux (Fed/BCE)** : combat l'inflation, augmente le rendement des obligations et met souvent la pression sur les actions tech/croissance.\n• **Stagflation** : combinaison dangereuse d'inflation élevée + croissance faible/chômage en hausse.\n• Simulez ces chocs dans **AI Stress Testing** !",
                    "Simuler un choc macro", "/app/stress-testing"),
            new KnowledgeEntry("BASEL_SHAP", List.of("shap", "bale", "basel", "cet1", "npl", "stress test", "stress testing", "xai", "expected loss"),
                    "• **CET1 Ratio (Bâle III)** : ratio de fonds propres durs d'une banque (coussin anti-crise).\n• **NPL Ratio** : part des prêts non performants (défauts).\n• **SHAP (SHapley Additive exPlanations)** : décompose exactement la contribution positive (+) ou atténuante (-) de chaque variable dans la prédiction IA de perte attendue (`expected_loss`).",
                    "Ouvrir AI Stress Testing & SHAP", "/app/stress-testing"),
            new KnowledgeEntry("ACTUARY", List.of("actuariat", "actuaire", "glm", "chain-ladder", "chain ladder", "ibnr", "solvabilite", "scr", "prime pure"),
                    "En **Actuariat & Assurance** :\n• **GLM (Generalized Linear Models)** : tarification fréquence (Poisson) × sévérité (Gamma) pour calculer la prime pure.\n• **Chain-Ladder** : projection des triangles de liquidation pour estimer les provisions **IBNR**.\n• **Solvabilité II (SCR)** : capital réglementaire couvrant la ruine à 99,5% sur 1 an.",
                    "Ouvrir Laboratoire Actuariel", "/app/actuary"),
            new KnowledgeEntry("OPTIONS_DERIVATIVES", List.of("option", "call", "put", "black-scholes", "black scholes", "delta", "gamma", "vega", "theta", "etf", "obligation", "duration"),
                    "• **Option Call** : droit (pas obligation) d'acheter un actif à un prix fixé (*Strike*) avant l'échéance.\n• **Option Put** : droit de vendre à un prix fixé (idéal pour assurer un portefeuille contre un krach).\n• **ETF** : panier diversifié d'actions/obligations coté en bourse à faibles frais.\n• **Duration** : sensibilité du prix d'une obligation aux variations de taux d'intérêt.",
                    "Explorer Marchés Multi-Actifs", "/app/markets"),
            new KnowledgeEntry("DCA_DIVERSIFICATION", List.of("dca", "diversification", "markowitz", "investir", "debutant", "commencer", "conseil trading", "comment gagner"),
                    "Bonnes pratiques de trading & investissement :\n1. **DCA (Dollar Cost Averaging)** : investir régulièrement un montant fixe pour lisser son prix d'entrée.\n2. **Diversification (Markowitz)** : combiner des actifs peu corrélés (Actions Tech, Or, Obligations, Crypto modérée).\n3. **Risk Management** : toujours placer un Stop-Loss, viser un Ratio Gain/Risque ≥ 2:1 et ne jamais tout miser sur un seul trade.",
                    "Explorer l'Académie Financière", "/app/academy"),
            new KnowledgeEntry("CRYPTO", List.of("blockchain", "halving", "stablecoin", "usdt", "defi", "wallet crypto", "crypto"),
                    "Les marchés **Crypto** (BTC, ETH, SOL...) fonctionnent **24h/24 et 7j/7** avec une volatilité bien plus forte que les actions :\n• **USDT** : stablecoin indexé 1:1 sur le dollar américain.\n• **Halving Bitcoin** : division par 2 de l'émission de nouveaux BTC tous les ~4 ans.\nSur MarketSim, les flux **Binance 24/7** vous permettent de trader les cryptos en direct même quand le NYSE est fermé !",
                    "Trader les Cryptos 24/7", "/app")
    );

    private static final List<KnowledgeEntry> APP_MODULES = List.of(
            new KnowledgeEntry("MOD_TERMINAL", List.of("terminal", "passer un ordre", "comment acheter", "comment vendre"),
                    "Dans **Terminal Live** (`/app`), choisissez un actif dans la watchlist (Actions US & Cryptos 24/7), observez les chandeliers OHLC en direct, puis choisissez **BUY** ou **SELL**, la quantité et le type d'ordre (Market/Limit).",
                    "Ouvrir Terminal Live", "/app"),
            new KnowledgeEntry("MOD_STRATEGY", List.of("strategy lab", "strategie", "agent", "recommandee"),
                    "Le **Strategy Lab** évalue les actifs réels de votre portefeuille avec plusieurs stratégies solides (SMA Cross, RSI, Breakout, Momentum, FinBERT Hybride) et met en avant la **stratégie recommandée** pour savoir si vous devez **HOLD, BUY ou SELL**.",
                    "Ouvrir Strategy Lab", "/app/strategies"),
            new KnowledgeEntry("MOD_ACADEMY", List.of("academie", "cours", "pdf", "video", "certif", "certification", "quiz", "qcm", "reward", "recompense", "diplome"),
                    "Dans l'**Académie Financière**, chaque module inclut un **cours hyper-complet téléchargeable en PDF**, des **vidéos intégrées** et un examen QCM (≥ 75%). Une fois validé, votre certificat PDF officiel est débloqué (et envoyé par email) et l'Admin peut vous attribuer un **Pack Reward** (Bonus Cash, XP, Mention & VIP).",
                    "Ouvrir l'Académie", "/app/academy"),
            new KnowledgeEntry("MOD_DUELS", List.of("duel", "1v1", "defi", "adversaire", "supprimer duel", "blind replay", "ia debutant", "ia intermediaire"),
                    "Dans **Duels 1v1 Blind Replay**, retrouvez **Défis de l'Admin** et **Mes Duels**. Vous pouvez affronter une IA au niveau choisi (**Débutant**, **Moyen** ou **Intermédiaire**), inviter un ami via son `@pseudo`, ou supprimer vos duels.",
                    "Ouvrir Duels 1v1", "/app/duels"),
            new KnowledgeEntry("MOD_MESSAGING", List.of("messagerie", "ami", "amis", "pseudo", "vocal", "audio", "emoji", "chat interne"),
                    "Dans **Messagerie & Amis**, ajoutez des traders avec leur **`@pseudo` unique** et envoyez textes, émojis et **messages vocaux**. La bulle bleue en bas à droite vous notifie instantanément à chaque réponse !",
                    "Ouvrir Messagerie & Amis", "/app/messages"),
            new KnowledgeEntry("MOD_PASSWORD", List.of("mot de passe", "password", "reset", "oublie", "google", "mailer", "boite mail", "verifier email"),
                    "• **Changer votre mot de passe (connecté)** : cliquez sur **Mot de passe** en bas de la barre latérale (mot de passe actuel + nouveau + confirmation).\n• **Mot de passe oublié** : utilisez **Mot de passe oublié ?** sur la page de connexion pour recevoir un code à 6 chiffres et un lien par mail.\n• **Boîte Mail MarketSim** : cliquez sur **Mail MarketSim** dans la barre latérale pour lire tous vos emails officiels.",
                    null, null),
            new KnowledgeEntry("MOD_JOURNAL", List.of("journal", "presse", "quotidien", "arabe", "anglais", "francais"),
                    "Le **Journal des Marchés** publie une édition quotidienne complète traduite intégralement en **Français**, **Anglais** ou **Arabe** selon votre choix de langue.",
                    "Lire le Journal", "/app/journal")
    );

    private static final List<String> PROBLEM_SIGNALS = List.of(
            "bug", "erreur", "error", "marche pas", "ne marche", "bloque", "plainte",
            "reclamation", "crash", "plante", "triche", "signaler", "contacter admin",
            "contacter l'admin", "parler a l'admin", "parler admin", "probleme technique",
            "j'ai un probleme", "jai un probleme", "un probleme", "issue", "complaint",
            "مشكلة", "شكوى"
    );

    public AssistantChatResponse chat(User user, AssistantChatRequest request) {
        String rawMsg = request != null && request.getMessage() != null ? request.getMessage().trim() : "";
        if (rawMsg.isEmpty()) {
            return AssistantChatResponse.builder()
                    .reply("Bonjour ! Posez-moi n'importe quelle question : prix d'une action ou crypto en direct (ex: *prix action Apple*, *cours Bitcoin*), votre portefeuille, actualités, concepts de trading/finance, calculs ou aide sur MarketSim !")
                    .category("GENERAL")
                    .quoteCards(List.of())
                    .actions(List.of())
                    .suggestReclamation(false)
                    .poweredBy("MarketSim AI Copilot")
                    .build();
        }

        boolean isAdmin = user != null && user.getRole() == Role.ADMIN;
        String norm = normalize(rawMsg);
        List<String> tokens = tokenize(norm);

        // 1. Détection d'actifs mentionnés (avec tolérance aux fautes AZERTY/Levenshtein : ex "zpple" -> AAPL)
        List<AssetDef> detectedAssets = detectAssets(norm, tokens);

        // 2. Enrichissement temps réel si des actifs sont détectés
        List<QuoteCardDto> liveCards = new ArrayList<>();
        for (AssetDef asset : detectedAssets) {
            QuoteCardDto card = fetchLiveQuoteCard(asset);
            if (card != null) {
                liveCards.add(card);
            }
        }

        // 3. Détection explicite de problème / plainte / demande de réclamation Admin
        if (!isAdmin && isProblemOrComplaint(norm, detectedAssets)) {
            return AssistantChatResponse.builder()
                    .reply("Je comprends que vous rencontrez un souci ou souhaitez contacter l'équipe. Vous pouvez transmettre immédiatement votre dossier dans une **conversation de réclamation directe avec l'Administrateur** — il recevra une bulle d'alerte instantanée pour vous répondre !")
                    .category("PROBLEM_ESCALATION")
                    .quoteCards(List.of())
                    .actions(List.of())
                    .suggestReclamation(true)
                    .escalationSeed(rawMsg)
                    .poweredBy("MarketSim AI Copilot")
                    .build();
        }

        // 4. Si un LLM externe (Gemini / OpenAI / Groq) est configuré, lui fournir tout le contexte temps réel (RAG) !
        if (isExternalLlmConfigured()) {
            String llmReply = callExternalLlmWithContext(user, rawMsg, request.getHistory(), liveCards);
            if (llmReply != null && !llmReply.isBlank()) {
                List<AssistantActionDto> actions = new ArrayList<>();
                if (!liveCards.isEmpty()) {
                    actions.add(new AssistantActionDto("Ouvrir dans Terminal Live", "/app"));
                }
                return AssistantChatResponse.builder()
                        .reply(llmReply)
                        .category(liveCards.isEmpty() ? "LLM_COPILOT" : "LIVE_QUOTE")
                        .quoteCards(liveCards)
                        .actions(actions)
                        .suggestReclamation(false)
                        .poweredBy("MarketSim Copilot (" + llmProvider.toUpperCase(Locale.ROOT) + ")")
                        .build();
            }
        }

        // 5. Question sur le prix / cours / comparaison / achat d'un ou plusieurs actifs détectés
        if (!detectedAssets.isEmpty()) {
            // Si la question porte spécifiquement sur les NEWS de cet actif
            if (containsAnyFuzzy(norm, tokens, List.of("news", "actualite", "actualites", "info", "infos", "article", "sentiment"))) {
                return buildNewsResponse(detectedAssets.get(0), liveCards);
            }
            return buildLiveAssetResponse(user, rawMsg, norm, detectedAssets, liveCards);
        }

        // 6. Question sur le Portefeuille / Solde / Positions / PnL personnel
        if (user != null && containsAnyFuzzy(norm, tokens, List.of(
                "portefeuille", "portfolio", "solde", "combien j'ai", "mon argent", "mon cash",
                "mes positions", "mes actions", "mon pnl", "mes gains", "mes pertes", "mon equity", "hold ou vendre"
        ))) {
            return buildPortfolioResponse(user);
        }

        // 7. Vue globale du marché / Top Hausses / Top Baisses / Quoi acheter
        if (containsAnyFuzzy(norm, tokens, List.of(
                "marche aujourd", "top hausse", "top baisse", "meilleure action", "quelles actions",
                "quoi acheter", "tendance marche", "cours crypto", "prix crypto", "actifs montent", "gainers", "losers"
        ))) {
            return buildMarketOverviewResponse();
        }

        // 8. Actualités financières / FinBERT / Sentiment du marché
        if (containsAnyFuzzy(norm, tokens, List.of("news", "actualite", "actualites", "finbert", "sentiment du marche", "derniere nouvelle"))) {
            return buildNewsResponse(null, List.of());
        }

        // 9. Progression Académie / Certificats / Rewards personnels
        if (user != null && containsAnyFuzzy(norm, tokens, List.of("mes certificats", "ma progression", "mes badges", "mes recompenses", "mes rewards"))) {
            return buildAcademyProgressResponse(user);
        }

        // 10. Calculatrice financière / mathématique directe (ex: "150 * 12", "(250 - 180) / 180 * 100")
        Optional<String> mathResult = tryEvaluateMathOrGain(rawMsg, norm);
        if (mathResult.isPresent()) {
            return AssistantChatResponse.builder()
                    .reply(mathResult.get())
                    .category("CALCULATOR")
                    .quoteCards(List.of())
                    .actions(List.of())
                    .suggestReclamation(false)
                    .poweredBy("MarketSim AI Copilot")
                    .build();
        }

        // 11. Encyclopédie Finance, Trading, Quant, Risque, Macro, Bâle III, SHAP & Actuariat
        KnowledgeEntry bestFinance = findBestKnowledgeMatch(FINANCE_ENCYCLOPEDIA, norm, tokens);
        if (bestFinance != null) {
            List<AssistantActionDto> actions = bestFinance.actionTo() != null
                    ? List.of(new AssistantActionDto(bestFinance.actionLabel(), bestFinance.actionTo()))
                    : List.of();
            return AssistantChatResponse.builder()
                    .reply(bestFinance.answer())
                    .category("FINANCE_QA")
                    .quoteCards(List.of())
                    .actions(actions)
                    .suggestReclamation(false)
                    .poweredBy("MarketSim AI Copilot")
                    .build();
        }

        // 12. Aide à l'utilisation des modules MarketSim
        KnowledgeEntry bestApp = findBestKnowledgeMatch(APP_MODULES, norm, tokens);
        if (bestApp != null) {
            List<AssistantActionDto> actions = bestApp.actionTo() != null
                    ? List.of(new AssistantActionDto(bestApp.actionLabel(), bestApp.actionTo()))
                    : List.of();
            return AssistantChatResponse.builder()
                    .reply(bestApp.answer())
                    .category("APP_GUIDE")
                    .quoteCards(List.of())
                    .actions(actions)
                    .suggestReclamation(false)
                    .poweredBy("MarketSim AI Copilot")
                    .build();
        }

        // 13. Salutations, heure/date, conversation générale
        Optional<String> smallTalk = trySmallTalk(user, norm, tokens);
        if (smallTalk.isPresent()) {
            return AssistantChatResponse.builder()
                    .reply(smallTalk.get())
                    .category("GENERAL")
                    .quoteCards(List.of())
                    .actions(List.of())
                    .suggestReclamation(false)
                    .poweredBy("MarketSim AI Copilot")
                    .build();
        }

        // 14. Tentative dynamique de résolution d'un ticker boursier US inconnu si l'utilisateur demande "prix ..."
        if (containsAnyFuzzy(norm, tokens, List.of("prix", "cours", "combien", "valeur", "action", "price", "quote", "cotation", "سعر"))) {
            Optional<QuoteCardDto> dynamicQuote = tryDynamicTickerLookup(rawMsg, tokens);
            if (dynamicQuote.isPresent()) {
                QuoteCardDto card = dynamicQuote.get();
                return AssistantChatResponse.builder()
                        .reply(String.format(Locale.US,
                                "Voici le cours en direct pour **%s** : **$%,.2f**%s (source : %s).",
                                card.getDisplayName(),
                                card.getPrice(),
                                formatChangeInline(card.getChangePct()),
                                card.getSource()))
                        .category("LIVE_QUOTE")
                        .quoteCards(List.of(card))
                        .actions(List.of(new AssistantActionDto("Ouvrir Terminal Live", "/app")))
                        .suggestReclamation(false)
                        .poweredBy("MarketSim Live Market Data")
                        .build();
            }
        }

        // 15. Fallback intelligent & constructif
        return AssistantChatResponse.builder()
                .reply("Voici ce que je peux faire pour vous instantanément :\n"
                        + "• **Prix en direct** de n'importe quelle action, crypto, devise ou matière première *(ex: « prix action Apple », « cours Bitcoin et Ethereum », « prix de l'or »)*\n"
                        + "• **Votre Portefeuille en temps réel** *(ex: « quel est mon solde ? », « mes positions et PnL »)*\n"
                        + "• **Actualités & Top du marché** *(ex: « quelles actions montent aujourd'hui ? », « news Tesla »)*\n"
                        + "• **Questions Finance, Quant, Risque & Actuariat** *(ex: « c'est quoi le RSI ? », « expliquer la VaR 95% », « différence P/E et ROE », « calcul 15 * 225 »)*\n"
                        + "• **Aide MarketSim** ou **réclamation directe avec l'Admin** en cas de problème !")
                .category("GENERAL")
                .quoteCards(List.of())
                .actions(List.of(
                        new AssistantActionDto("Terminal Live", "/app"),
                        new AssistantActionDto("Mon Portefeuille", "/app/wallet")
                ))
                .suggestReclamation(false)
                .poweredBy("MarketSim AI Copilot")
                .build();
    }

    private AssistantChatResponse buildLiveAssetResponse(
            User user,
            String rawMsg,
            String norm,
            List<AssetDef> detected,
            List<QuoteCardDto> cards
    ) {
        if (cards.isEmpty()) {
            AssetDef first = detected.get(0);
            return AssistantChatResponse.builder()
                    .reply("Je n'ai pas pu récupérer de cotation en direct pour **" + first.displayName() + " (" + first.symbol()
                            + ")** à cet instant (marché fermé ou flux en cours d'initialisation). Vous pouvez consulter le graphique et le carnet directement dans le **Terminal Live**.")
                    .category("LIVE_QUOTE")
                    .quoteCards(List.of())
                    .actions(List.of(new AssistantActionDto("Ouvrir Terminal Live", "/app")))
                    .suggestReclamation(false)
                    .poweredBy("MarketSim Live Market Data")
                    .build();
        }

        StringBuilder sb = new StringBuilder();
        if (cards.size() == 1) {
            QuoteCardDto c = cards.get(0);
            sb.append(String.format(Locale.US,
                    "Le cours actuel de **%s (%s)** est de **$%s**%s.",
                    c.getDisplayName(),
                    c.getSymbol().replace("BINANCE:", ""),
                    formatPrice(c.getPrice()),
                    formatChangeInline(c.getChangePct())));

            if (c.getPreviousClose() != null && c.getPreviousClose().compareTo(BigDecimal.ZERO) > 0) {
                sb.append(String.format(Locale.US, "\n• Clôture précédente : **$%s**", formatPrice(c.getPreviousClose())));
            }

            // Calcul automatique si l'utilisateur mentionne une quantité (ex: "combien coûtent 10 actions apple ?")
            Optional<BigDecimal> qtyOpt = extractQuantityForTrade(rawMsg);
            if (qtyOpt.isPresent()) {
                BigDecimal qty = qtyOpt.get();
                BigDecimal total = c.getPrice().multiply(qty).setScale(2, RoundingMode.HALF_UP);
                sb.append(String.format(Locale.US,
                        "\n• Coût estimé pour **%s unité(s)** : **$%,.2f**",
                        qty.stripTrailingZeros().toPlainString(), total));
                if (user != null && portfolioService != null) {
                    try {
                        PortfolioSummaryDto sum = portfolioService.getSummary(user.getId());
                        boolean affordable = sum.getCash().compareTo(total) >= 0;
                        sb.append(String.format(Locale.US,
                                " (%s avec votre cash disponible de $%,.2f)",
                                affordable ? "finançable" : "insuffisant", sum.getCash()));
                    } catch (Exception ignored) {}
                }
            }

            // Vérifier si l'utilisateur détient cet actif dans son portefeuille
            if (user != null && portfolioService != null) {
                try {
                    List<PositionDto> positions = portfolioService.listPositions(user.getId());
                    for (PositionDto pos : positions) {
                        if (pos.getSymbol().equalsIgnoreCase(c.getSymbol())
                                || pos.getSymbol().equalsIgnoreCase(c.getSymbol().replace("BINANCE:", ""))) {
                            sb.append(String.format(Locale.US,
                                    "\n• **Dans votre portefeuille** : %s unité(s) (PRU $%s) · PnL latent **%s$%,.2f (%s%%)**",
                                    pos.getQuantity().stripTrailingZeros().toPlainString(),
                                    formatPrice(pos.getAvgPrice()),
                                    pos.getUnrealizedPnl().compareTo(BigDecimal.ZERO) >= 0 ? "+" : "",
                                    pos.getUnrealizedPnl(),
                                    pos.getUnrealizedPnlPercent().toPlainString()));
                            break;
                        }
                    }
                } catch (Exception ignored) {}
            }
        } else {
            sb.append("Voici les cours en direct des actifs demandés :\n");
            for (QuoteCardDto c : cards) {
                sb.append(String.format(Locale.US,
                        "• **%s (%s)** : **$%s**%s\n",
                        c.getDisplayName(),
                        c.getSymbol().replace("BINANCE:", ""),
                        formatPrice(c.getPrice()),
                        formatChangeInline(c.getChangePct())));
            }
        }

        List<AssistantActionDto> actions = new ArrayList<>();
        String firstClass = cards.get(0).getAssetClass();
        if ("FOREX".equals(firstClass) || "COMMODITY".equals(firstClass) || "BOND".equals(firstClass)) {
            actions.add(new AssistantActionDto("Ouvrir Marchés Multi-Actifs", "/app/markets"));
        } else {
            actions.add(new AssistantActionDto("Trader sur Terminal Live", "/app"));
            if ("EQUITY".equals(firstClass)) {
                actions.add(new AssistantActionDto("Analyse Fondamentale", "/app/fundamentals"));
            }
        }

        return AssistantChatResponse.builder()
                .reply(sb.toString().trim())
                .category("LIVE_QUOTE")
                .quoteCards(cards)
                .actions(actions)
                .suggestReclamation(false)
                .poweredBy("MarketSim Live Market Data")
                .build();
    }

    private AssistantChatResponse buildPortfolioResponse(User user) {
        if (portfolioService == null) {
            return AssistantChatResponse.builder()
                    .reply("Consultez votre solde, vos positions ouvertes et votre PnL détaillé dans **Mon Portefeuille**.")
                    .category("PORTFOLIO")
                    .quoteCards(List.of())
                    .actions(List.of(new AssistantActionDto("Ouvrir Mon Portefeuille", "/app/wallet")))
                    .suggestReclamation(false)
                    .poweredBy("MarketSim AI Copilot")
                    .build();
        }
        try {
            PortfolioSummaryDto summary = portfolioService.getSummary(user.getId());
            List<PositionDto> positions = portfolioService.listPositions(user.getId());

            StringBuilder sb = new StringBuilder();
            sb.append(String.format(Locale.US,
                    "Voici la situation en temps réel de votre portefeuille (@%s) :\n"
                            + "• **Valeur Totale (Equity)** : **$%,.2f**\n"
                            + "• **Cash disponible** : **$%,.2f**\n"
                            + "• **PnL Latent** : **%s$%,.2f** · **PnL Réalisé** : **%s$%,.2f**\n",
                    user.getPseudo(),
                    summary.getEquity(),
                    summary.getCash(),
                    summary.getUnrealizedPnl().compareTo(BigDecimal.ZERO) >= 0 ? "+" : "",
                    summary.getUnrealizedPnl(),
                    summary.getRealizedPnl().compareTo(BigDecimal.ZERO) >= 0 ? "+" : "",
                    summary.getRealizedPnl()));

            if (positions.isEmpty()) {
                sb.append("\nVous n'avez aucune position ouverte pour le moment. Ouvrez le **Terminal Live** pour acheter vos premières actions ou cryptos !");
            } else {
                sb.append("\n**Positions ouvertes (").append(positions.size()).append(")** :\n");
                for (PositionDto p : positions.stream().limit(6).toList()) {
                    sb.append(String.format(Locale.US,
                            "• **%s** : %s unités @ $%s → Valeur $%,.2f (**%s%s%%**)\n",
                            p.getSymbol().replace("BINANCE:", ""),
                            p.getQuantity().stripTrailingZeros().toPlainString(),
                            formatPrice(p.getLastPrice()),
                            p.getMarketValue(),
                            p.getUnrealizedPnlPercent().compareTo(BigDecimal.ZERO) >= 0 ? "+" : "",
                            p.getUnrealizedPnlPercent().toPlainString()));
                }
                sb.append("\nAstuce : ouvrez le **Strategy Lab** pour recevoir des signaux **HOLD / BUY / SELL** personnalisés sur ces positions.");
            }

            return AssistantChatResponse.builder()
                    .reply(sb.toString().trim())
                    .category("PORTFOLIO")
                    .quoteCards(List.of())
                    .actions(List.of(
                            new AssistantActionDto("Voir Mon Portefeuille", "/app/wallet"),
                            new AssistantActionDto("Analyser dans Strategy Lab", "/app/strategies")
                    ))
                    .suggestReclamation(false)
                    .poweredBy("MarketSim Live Portfolio")
                    .build();
        } catch (Exception ex) {
            log.warn("Erreur lecture portefeuille Copilot: {}", ex.getMessage());
            return AssistantChatResponse.builder()
                    .reply("Consultez vos soldes et positions directement dans **Mon Portefeuille** (`/app/wallet`).")
                    .category("PORTFOLIO")
                    .quoteCards(List.of())
                    .actions(List.of(new AssistantActionDto("Ouvrir Mon Portefeuille", "/app/wallet")))
                    .suggestReclamation(false)
                    .poweredBy("MarketSim AI Copilot")
                    .build();
        }
    }

    private AssistantChatResponse buildMarketOverviewResponse() {
        List<MarketQuoteDto> allQuotes = ingestionService != null ? ingestionService.getLastQuotes() : List.of();
        List<MarketQuoteDto> withChange = allQuotes.stream()
                .filter(q -> q.getPrice() != null && q.getChange24hPct() != null)
                .toList();

        if (withChange.isEmpty()) {
            return AssistantChatResponse.builder()
                    .reply("Les flux de marché en direct (Actions US Finnhub & Cryptos Binance 24/7) sont visibles en temps réel sur le **Terminal Live** et dans **Signaux Experts (VIP)**.")
                    .category("MARKET_OVERVIEW")
                    .quoteCards(List.of())
                    .actions(List.of(
                            new AssistantActionDto("Terminal Live", "/app"),
                            new AssistantActionDto("Signaux Experts (VIP)", "/app/signals")
                    ))
                    .suggestReclamation(false)
                    .poweredBy("MarketSim AI Copilot")
                    .build();
        }

        List<MarketQuoteDto> gainers = withChange.stream()
                .sorted(Comparator.comparing(MarketQuoteDto::getChange24hPct).reversed())
                .limit(3)
                .toList();
        List<MarketQuoteDto> losers = withChange.stream()
                .sorted(Comparator.comparing(MarketQuoteDto::getChange24hPct))
                .limit(3)
                .toList();

        StringBuilder sb = new StringBuilder("Voici le **pouls du marché en temps réel** sur MarketSim :\n\n**Top Hausses** :\n");
        for (MarketQuoteDto g : gainers) {
            sb.append(String.format(Locale.US, "• **%s** : $%s (%s)\n",
                    g.getSymbol().replace("BINANCE:", ""), formatPrice(g.getPrice()), formatPct(g.getChange24hPct())));
        }
        sb.append("\n**Top Baisses** :\n");
        for (MarketQuoteDto l : losers) {
            sb.append(String.format(Locale.US, "• **%s** : $%s (%s)\n",
                    l.getSymbol().replace("BINANCE:", ""), formatPrice(l.getPrice()), formatPct(l.getChange24hPct())));
        }

        List<QuoteCardDto> cards = gainers.stream()
                .map(q -> QuoteCardDto.builder()
                        .symbol(q.getSymbol())
                        .displayName(q.getSymbol().replace("BINANCE:", ""))
                        .price(q.getPrice())
                        .changePct(q.getChange24hPct())
                        .previousClose(q.getPreviousClose())
                        .source(q.getSource() != null ? q.getSource() : "LIVE")
                        .assetClass(q.getSymbol().contains("USDT") ? "CRYPTO" : "EQUITY")
                        .currency("USD")
                        .build())
                .toList();

        return AssistantChatResponse.builder()
                .reply(sb.toString().trim())
                .category("MARKET_OVERVIEW")
                .quoteCards(cards)
                .actions(List.of(
                        new AssistantActionDto("Signaux Experts (VIP)", "/app/signals"),
                        new AssistantActionDto("Terminal Live", "/app")
                ))
                .suggestReclamation(false)
                .poweredBy("MarketSim Live Market Data")
                .build();
    }

    private AssistantChatResponse buildNewsResponse(AssetDef asset, List<QuoteCardDto> cards) {
        if (newsArticleRepository != null) {
            try {
                LocalDateTime now = LocalDateTime.now();
                LocalDateTime from = now.minusDays(7);
                List<NewsArticle> articles = asset != null
                        ? newsArticleRepository.findBySymbolAndPublishedAtBetweenOrderByPublishedAtDesc(
                                asset.symbol().replace("BINANCE:", ""), from, now)
                        : newsArticleRepository.findByPublishedAtBetweenOrderByPublishedAtDesc(from, now);

                if (!articles.isEmpty()) {
                    StringBuilder sb = new StringBuilder();
                    sb.append(asset != null
                            ? "Dernières actualités enregistrées pour **" + asset.displayName() + "** :\n"
                            : "Dernières actualités financières sur MarketSim :\n");
                    for (NewsArticle a : articles.stream().limit(4).toList()) {
                        sb.append("• **").append(a.getHeadline()).append("**");
                        if (a.getSource() != null && !a.getSource().isBlank()) {
                            sb.append(" _(").append(a.getSource()).append(")_");
                        }
                        sb.append("\n");
                    }
                    return AssistantChatResponse.builder()
                            .reply(sb.toString().trim())
                            .category("NEWS")
                            .quoteCards(cards)
                            .actions(List.of(
                                    new AssistantActionDto("Ouvrir News & FinBERT", "/app/news"),
                                    new AssistantActionDto("Journal des Marchés", "/app/journal")
                            ))
                            .suggestReclamation(false)
                            .poweredBy("MarketSim News & FinBERT")
                            .build();
                }
            } catch (Exception ex) {
                log.debug("Lookup news Copilot ignoré: {}", ex.getMessage());
            }
        }

        return AssistantChatResponse.builder()
                .reply("Consultez les dernières dépêches financées scorées par IA FinBERT dans **News & FinBERT**, ou la synthèse quotidienne complète en Français/Anglais/Arabe dans le **Journal des Marchés**.")
                .category("NEWS")
                .quoteCards(cards)
                .actions(List.of(
                        new AssistantActionDto("News & FinBERT", "/app/news"),
                        new AssistantActionDto("Journal des Marchés", "/app/journal")
                ))
                .suggestReclamation(false)
                .poweredBy("MarketSim AI Copilot")
                .build();
    }

    private AssistantChatResponse buildAcademyProgressResponse(User user) {
        if (learningService != null) {
            try {
                UserLearningProfileDto profile = learningService.getUserLearningProfile(user);
                String reply = String.format(Locale.US,
                        "Voici votre progression actuelle à l'**Académie Financière** :\n"
                                + "• **Grade** : **%s** (%s%% global)\n"
                                + "• **Leçons terminées** : %d / %d · **Quiz validés** : %d / %d\n"
                                + "• **Certifications obtenues** : **%d**\n"
                                + "• **Récompenses Admin reçues** : **+$%,.2f** Cash Bonus & **+%d XP**",
                        profile.getUserTitle(),
                        profile.getOverallProgressPct(),
                        profile.getCompletedLessonsCount(), profile.getTotalLessonsCount(),
                        profile.getPassedQuizzesCount(), profile.getTotalQuizzesCount(),
                        profile.getBadges() != null ? profile.getBadges().size() : 0,
                        profile.getTotalCashRewardsUsd() != null ? profile.getTotalCashRewardsUsd() : BigDecimal.ZERO,
                        profile.getTotalXpRewards());

                return AssistantChatResponse.builder()
                        .reply(reply)
                        .category("ACADEMY")
                        .quoteCards(List.of())
                        .actions(List.of(new AssistantActionDto("Ouvrir l'Académie & Certifs", "/app/academy")))
                        .suggestReclamation(false)
                        .poweredBy("MarketSim Academy")
                        .build();
            } catch (Exception ignored) {}
        }
        return AssistantChatResponse.builder()
                .reply("Retrouvez vos cours PDF, vidéos, examens QCM, certifications téléchargeables et récompenses Admin dans l'**Académie Financière**.")
                .category("ACADEMY")
                .quoteCards(List.of())
                .actions(List.of(new AssistantActionDto("Ouvrir l'Académie", "/app/academy")))
                .suggestReclamation(false)
                .poweredBy("MarketSim AI Copilot")
                .build();
    }

    // =========================================================================
    // RÉSOLUTION LIVE DES PRIX (CACHE / DB / MULTI-ASSET / FINNHUB REST)
    // =========================================================================

    private QuoteCardDto fetchLiveQuoteCard(AssetDef asset) {
        try {
            if ("FOREX".equals(asset.assetClass()) || "COMMODITY".equals(asset.assetClass()) || "BOND".equals(asset.assetClass())) {
                if (multiAssetMarketService != null) {
                    BigDecimal px = multiAssetMarketService.resolveExecutionPrice(asset.symbol(), "BUY");
                    if (px != null && px.compareTo(BigDecimal.ZERO) > 0) {
                        return QuoteCardDto.builder()
                                .symbol(asset.symbol())
                                .displayName(asset.displayName())
                                .price(px)
                                .source("MULTI-ASSET LIVE")
                                .assetClass(asset.assetClass())
                                .currency(asset.currency())
                                .build();
                    }
                }
                return null;
            }

            // 1. Cache mémoire temps réel / MariaDB (Finnhub WS & Binance WS)
            if (ingestionService != null) {
                MarketQuoteDto q = ingestionService.getLatestQuote(asset.symbol());
                if (q != null && q.getPrice() != null && q.getPrice().compareTo(BigDecimal.ZERO) > 0) {
                    return QuoteCardDto.builder()
                            .symbol(asset.symbol())
                            .displayName(asset.displayName())
                            .price(q.getPrice())
                            .changePct(q.getChange24hPct())
                            .previousClose(q.getPreviousClose())
                            .source(q.getSource() != null ? q.getSource() : "LIVE")
                            .assetClass(asset.assetClass())
                            .currency(asset.currency())
                            .build();
                }
            }

            // 2. Fallback Finnhub REST en temps réel (marche pour N'IMPORTE QUELLE action US !)
            if ("EQUITY".equals(asset.assetClass())) {
                Optional<QuoteCardDto> liveRest = fetchFinnhubRestQuote(asset.symbol(), asset.displayName());
                if (liveRest.isPresent()) {
                    return liveRest.get();
                }
            }

            // 3. Fallback MultiAssetMarketService (prix de référence réaliste)
            if (multiAssetMarketService != null) {
                BigDecimal px = multiAssetMarketService.resolveExecutionPrice(asset.symbol(), "BUY");
                if (px != null && px.compareTo(BigDecimal.ZERO) > 0) {
                    return QuoteCardDto.builder()
                            .symbol(asset.symbol())
                            .displayName(asset.displayName())
                            .price(px)
                            .source("MARKET_REF")
                            .assetClass(asset.assetClass())
                            .currency(asset.currency())
                            .build();
                }
            }
        } catch (Exception ex) {
            log.debug("Quote lookup échoué pour {}: {}", asset.symbol(), ex.getMessage());
        }
        return null;
    }

    protected Optional<QuoteCardDto> fetchFinnhubRestQuote(String symbol, String displayName) {
        if (finnhubApiKey == null || finnhubApiKey.isBlank()) {
            return Optional.empty();
        }
        try {
            String url = "https://finnhub.io/api/v1/quote?symbol="
                    + URLEncoder.encode(symbol, StandardCharsets.UTF_8)
                    + "&token=" + URLEncoder.encode(finnhubApiKey.trim(), StandardCharsets.UTF_8);
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .timeout(Duration.ofSeconds(4))
                    .GET()
                    .build();
            HttpResponse<String> resp = HTTP_CLIENT.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200) return Optional.empty();
            JsonNode json = OBJECT_MAPPER.readTree(resp.body());
            double current = json.path("c").asDouble(0.0);
            if (current <= 0.0) return Optional.empty();
            double prevClose = json.path("pc").asDouble(0.0);
            double dp = json.path("dp").asDouble(Double.NaN);

            return Optional.of(QuoteCardDto.builder()
                    .symbol(symbol)
                    .displayName(displayName != null ? displayName : symbol)
                    .price(BigDecimal.valueOf(current).setScale(2, RoundingMode.HALF_UP))
                    .changePct(Double.isNaN(dp) ? null : BigDecimal.valueOf(dp).setScale(2, RoundingMode.HALF_UP))
                    .previousClose(prevClose > 0 ? BigDecimal.valueOf(prevClose).setScale(2, RoundingMode.HALF_UP) : null)
                    .source("FINNHUB LIVE")
                    .assetClass("EQUITY")
                    .currency("USD")
                    .build());
        } catch (Exception ex) {
            log.debug("Finnhub REST quote indisponible pour {}: {}", symbol, ex.getMessage());
            return Optional.empty();
        }
    }

    private Optional<QuoteCardDto> tryDynamicTickerLookup(String rawMsg, List<String> tokens) {
        // Recherche d'un ticker explicite en majuscules (ex: "prix IBM", "cours LVMH", "quote CRM")
        Matcher m = Pattern.compile("\\b([A-Z]{2,5})\\b").matcher(rawMsg);
        Set<String> ignore = Set.of("PRIX", "COURS", "USD", "EUR", "BTC", "ETH", "FAQ", "API", "AI", "IA", "VIP", "PDF", "QCM");
        while (m.find()) {
            String candidate = m.group(1);
            if (!ignore.contains(candidate)) {
                Optional<QuoteCardDto> q = fetchFinnhubRestQuote(candidate, candidate);
                if (q.isPresent()) return q;
            }
        }
        return Optional.empty();
    }

    // =========================================================================
    // DÉTECTION D'ACTIFS TOLÉRANTE AUX FAUTES (AZERTY + LEVENSHTEIN)
    // =========================================================================

    public List<AssetDef> detectAssets(String norm, List<String> tokens) {
        List<AssetDef> matched = new ArrayList<>();
        Set<String> addedSymbols = new HashSet<>();

        // Mot "or" traité avec précaution (uniquement si contexte prix/cours/acheter/vendre/once)
        boolean priceContext = containsAnyFuzzy(norm, tokens, List.of("prix", "cours", "combien", "valeur", "acheter", "vendre", "action", "once", "gold", "trade"));

        for (AssetDef asset : ASSETS) {
            boolean hit = false;

            // 1. Match exact sur alias multi-mots ou mot entier
            for (String alias : asset.aliases()) {
                if (alias.contains(" ") || alias.contains("/")) {
                    if (norm.contains(alias)) {
                        hit = true;
                        break;
                    }
                } else {
                    for (String tok : tokens) {
                        if (tok.equals(alias)) {
                            hit = true;
                            break;
                        }
                        // Tolérance fautes de frappe (ex: "zpple" -> "apple", "nvdia" -> "nvidia", "bitcion" -> "bitcoin")
                        if (alias.length() >= 4 && tok.length() >= 4) {
                            int maxDist = alias.length() >= 7 ? 2 : 1;
                            if (levenshtein(tok, alias) <= maxDist) {
                                hit = true;
                                break;
                            }
                            // Correction spécifique clavier AZERTY (z<->a) pour les mots tapés vite
                            String azertyFix = tok.replace('z', 'a');
                            if (!azertyFix.equals(tok) && levenshtein(azertyFix, alias) <= 1) {
                                hit = true;
                                break;
                            }
                        }
                    }
                }
                if (hit) break;
            }

            // Cas spécial "or" (2 lettres en français -> uniquement en contexte de cours/prix)
            if (!hit && "XAUUSD".equals(asset.symbol()) && priceContext
                    && (tokens.contains("or") || norm.contains("l'or") || norm.contains("d'or"))) {
                hit = true;
            }

            if (hit && addedSymbols.add(asset.symbol())) {
                matched.add(asset);
            }
        }
        return matched.stream().limit(4).toList();
    }

    private boolean isProblemOrComplaint(String norm, List<AssetDef> detectedAssets) {
        for (String sig : PROBLEM_SIGNALS) {
            if (norm.contains(normalize(sig))) {
                return true;
            }
        }
        // Si aucun actif n'est demandé et que l'utilisateur mentionne explicitement "admin" + verbe d'aide
        if (detectedAssets.isEmpty() && norm.contains("admin") && (norm.contains("aide") || norm.contains("besoin") || norm.contains("contact"))) {
            return true;
        }
        return false;
    }

    // =========================================================================
    // CALCULATRICE MATHÉMATIQUE & FINANCIÈRE INTÉGRÉE
    // =========================================================================

    private Optional<String> tryEvaluateMathOrGain(String rawMsg, String norm) {
        // Pattern gain/perte entre 2 prix : "de 150 a 210" / "achete a 100 vendu a 140"
        Matcher gainMatcher = Pattern.compile("(?:de|a)\\s+(\\d+(?:[.,]\\d+)?)\\s*(?:\\$|usd|eur)?\\s*(?:a|vers|->|et\\s+vends?\\s+a|vendu\\s+a)\\s+(\\d+(?:[.,]\\d+)?)")
                .matcher(norm);
        if (gainMatcher.find() && (norm.contains("gagne") || norm.contains("profit") || norm.contains("rendement") || norm.contains("variation") || norm.contains("passe"))) {
            double p1 = Double.parseDouble(gainMatcher.group(1).replace(',', '.'));
            double p2 = Double.parseDouble(gainMatcher.group(2).replace(',', '.'));
            if (p1 > 0) {
                double diff = p2 - p1;
                double pct = (diff / p1) * 100.0;
                return Optional.of(String.format(Locale.US,
                        "Calcul de performance de **$%,.2f** à **$%,.2f** :\n• Variation unitaire : **%s$%,.2f**\n• Rendement : **%s%.2f%%**",
                        p1, p2, diff >= 0 ? "+" : "", diff, pct >= 0 ? "+" : "", pct));
            }
        }

        // Expression arithmétique simple : ex "150 * 12", "20000 / 185", "100 + 250"
        Matcher expr = Pattern.compile("(\\d+(?:[.,]\\d+)?)\\s*([+\\-*/x×])\\s*(\\d+(?:[.,]\\d+)?)").matcher(rawMsg);
        if (expr.find()) {
            double a = Double.parseDouble(expr.group(1).replace(',', '.'));
            String op = expr.group(2);
            double b = Double.parseDouble(expr.group(3).replace(',', '.'));
            double res;
            String opLabel;
            switch (op) {
                case "+" -> { res = a + b; opLabel = "+"; }
                case "-" -> { res = a - b; opLabel = "-"; }
                case "*", "x", "×" -> { res = a * b; opLabel = "×"; }
                case "/" -> {
                    if (b == 0) return Optional.of("Division par zéro impossible.");
                    res = a / b;
                    opLabel = "÷";
                }
                default -> { return Optional.empty(); }
            }
            return Optional.of(String.format(Locale.US,
                    "Résultat du calcul **%s %s %s** = **%,.4f**",
                    trimZero(a), opLabel, trimZero(b), res).replaceAll("0+$", "").replaceAll("\\.$", ""));
        }
        return Optional.empty();
    }

    private Optional<String> trySmallTalk(User user, String norm, List<String> tokens) {
        String pseudo = user != null && user.getPseudo() != null ? "@" + user.getPseudo() : "Trader";
        if (tokens.stream().anyMatch(t -> Set.of("bonjour", "bonsoir", "salut", "hello", "hi", "hey", "coucou", "salam", "مرحبا", "السلام").contains(t))) {
            return Optional.of("Bonjour **" + pseudo + "** ! Comment puis-je vous aider aujourd'hui ? Demandez-moi le prix d'une action ou crypto en direct (ex: *« prix action Apple »*), l'état de votre portefeuille, un concept finance/trading ou de l'aide sur MarketSim.");
        }
        if (norm.contains("merci") || norm.contains("thank") || norm.contains("شكرا")) {
            return Optional.of("Avec plaisir **" + pseudo + "** ! N'hésitez pas si vous avez d'autres questions sur les marchés, vos stratégies ou la plateforme.");
        }
        if (norm.contains("qui es tu") || norm.contains("qui es-tu") || norm.contains("tu fais quoi") || norm.contains("que peux tu faire")) {
            return Optional.of("Je suis l'**Assistant IA MarketSim** : je vous donne les **prix en direct** des actions, cryptos, devises et matières premières, j'analyse votre **portefeuille**, je résume les **news FinBERT**, j'explique tous les concepts **finance / quant / risque / actuariat**, je fais vos calculs et je peux transmettre une **réclamation directe à l'Admin** en cas de souci !");
        }
        if (norm.contains("quelle heure") || norm.contains("date aujourd")) {
            String nowStr = ZonedDateTime.now().format(DateTimeFormatter.ofPattern("dd/MM/yyyy 'à' HH:mm"));
            return Optional.of("Nous sommes le **" + nowStr + "** (heure locale serveur). Les marchés cryptos Binance tournent **24h/24 et 7j/7** et le NYSE ouvre de **15h30 à 22h00 (heure de Paris/Tunis selon saison)**.");
        }
        return Optional.empty();
    }

    // =========================================================================
    // SUPPORT OPTIONNEL D'UN LLM EXTERNE (GEMINI / OPENAI / GROQ) AVEC RAG LIVE
    // =========================================================================

    private boolean isExternalLlmConfigured() {
        return llmProvider != null && !llmProvider.isBlank() && !"none".equalsIgnoreCase(llmProvider.trim())
                && llmApiKey != null && !llmApiKey.isBlank();
    }

    private String callExternalLlmWithContext(User user, String userMessage, List<ChatTurn> history, List<QuoteCardDto> liveCards) {
        try {
            StringBuilder context = new StringBuilder();
            context.append("Tu es l'Assistant IA officiel de MarketSim (Salle de marché, Trading, Quant, AI Stress Testing, Académie Financière). ");
            context.append("Réponds clairement, de façon concise et utile dans la langue de l'utilisateur (français par défaut). ");
            context.append("Tolère les fautes de frappe clavier.\n");
            if (user != null) {
                context.append("Utilisateur connecté: @").append(user.getPseudo()).append(" (rôle ").append(user.getRole()).append(").\n");
            }
            if (!liveCards.isEmpty()) {
                context.append("Données de marché EN DIRECT vérifiées maintenant:\n");
                for (QuoteCardDto c : liveCards) {
                    context.append(String.format(Locale.US, "- %s (%s): $%s (variation 24h: %s, source: %s)\n",
                            c.getDisplayName(), c.getSymbol(), formatPrice(c.getPrice()),
                            c.getChangePct() != null ? c.getChangePct() + "%" : "N/A", c.getSource()));
                }
            }
            if (user != null && portfolioService != null) {
                try {
                    PortfolioSummaryDto s = portfolioService.getSummary(user.getId());
                    context.append(String.format(Locale.US, "Portefeuille utilisateur: Cash=$%.2f, Equity=$%.2f, PnL latent=$%.2f, Positions=%d.\n",
                            s.getCash(), s.getEquity(), s.getUnrealizedPnl(), s.getPositionsCount()));
                } catch (Exception ignored) {}
            }

            String prov = llmProvider.trim().toLowerCase(Locale.ROOT);
            if ("gemini".equals(prov)) {
                String model = (llmModel != null && !llmModel.isBlank()) ? llmModel.trim() : "gemini-2.0-flash";
                String url = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key="
                        + URLEncoder.encode(llmApiKey.trim(), StandardCharsets.UTF_8);
                Map<String, Object> body = Map.of(
                        "contents", List.of(Map.of(
                                "role", "user",
                                "parts", List.of(Map.of("text", context + "\nQuestion utilisateur: " + userMessage))
                        ))
                );
                HttpRequest req = HttpRequest.newBuilder()
                        .uri(URI.create(url))
                        .timeout(Duration.ofSeconds(12))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(OBJECT_MAPPER.writeValueAsString(body)))
                        .build();
                HttpResponse<String> resp = HTTP_CLIENT.send(req, HttpResponse.BodyHandlers.ofString());
                if (resp.statusCode() == 200) {
                    JsonNode root = OBJECT_MAPPER.readTree(resp.body());
                    return root.path("candidates").path(0).path("content").path("parts").path(0).path("text").asText(null);
                }
            } else if ("openai".equals(prov) || "groq".equals(prov)) {
                String endpoint = "groq".equals(prov)
                        ? "https://api.groq.com/openai/v1/chat/completions"
                        : "https://api.openai.com/v1/chat/completions";
                String model = (llmModel != null && !llmModel.isBlank())
                        ? llmModel.trim()
                        : ("groq".equals(prov) ? "llama-3.3-70b-versatile" : "gpt-4o-mini");

                List<Map<String, String>> messages = new ArrayList<>();
                messages.add(Map.of("role", "system", "content", context.toString()));
                if (history != null) {
                    int start = Math.max(0, history.size() - 6);
                    for (int i = start; i < history.size(); i++) {
                        ChatTurn t = history.get(i);
                        if (t != null && t.getText() != null && !t.getText().isBlank()) {
                            messages.add(Map.of(
                                    "role", "user".equalsIgnoreCase(t.getRole()) ? "user" : "assistant",
                                    "content", t.getText()
                            ));
                        }
                    }
                }
                messages.add(Map.of("role", "user", "content", userMessage));

                Map<String, Object> body = Map.of("model", model, "messages", messages, "temperature", 0.4);
                HttpRequest req = HttpRequest.newBuilder()
                        .uri(URI.create(endpoint))
                        .timeout(Duration.ofSeconds(12))
                        .header("Content-Type", "application/json")
                        .header("Authorization", "Bearer " + llmApiKey.trim())
                        .POST(HttpRequest.BodyPublishers.ofString(OBJECT_MAPPER.writeValueAsString(body)))
                        .build();
                HttpResponse<String> resp = HTTP_CLIENT.send(req, HttpResponse.BodyHandlers.ofString());
                if (resp.statusCode() == 200) {
                    JsonNode root = OBJECT_MAPPER.readTree(resp.body());
                    return root.path("choices").path(0).path("message").path("content").asText(null);
                }
            }
        } catch (Exception ex) {
            log.warn("Fallback vers Copilot interne (LLM externe indisponible): {}", ex.getMessage());
        }
        return null;
    }

    // =========================================================================
    // UTILITAIRES FUZZY / TEXTE / FORMATAGE
    // =========================================================================

    private KnowledgeEntry findBestKnowledgeMatch(List<KnowledgeEntry> entries, String norm, List<String> tokens) {
        KnowledgeEntry best = null;
        int bestScore = 0;
        for (KnowledgeEntry entry : entries) {
            int score = 0;
            for (String kw : entry.keywords()) {
                String nkw = normalize(kw);
                if (nkw.contains(" ")) {
                    if (norm.contains(nkw)) score += 4;
                } else {
                    for (String tok : tokens) {
                        if (tok.equals(nkw)) {
                            score += (nkw.length() >= 4 ? 3 : 2);
                            break;
                        } else if (nkw.length() >= 5 && tok.length() >= 5 && levenshtein(tok, nkw) <= 1) {
                            score += 2;
                            break;
                        }
                    }
                }
            }
            if (score > bestScore) {
                bestScore = score;
                best = entry;
            }
        }
        return bestScore >= 2 ? best : null;
    }

    private boolean containsAnyFuzzy(String norm, List<String> tokens, List<String> phrases) {
        for (String p : phrases) {
            String np = normalize(p);
            if (np.contains(" ")) {
                if (norm.contains(np)) return true;
            } else {
                for (String tok : tokens) {
                    if (tok.equals(np)) return true;
                    if (np.length() >= 5 && tok.length() >= 5 && levenshtein(tok, np) <= 1) return true;
                    String az = tok.replace('z', 'a');
                    if (np.length() >= 5 && !az.equals(tok) && levenshtein(az, np) <= 1) return true;
                }
            }
        }
        return false;
    }

    private Optional<BigDecimal> extractQuantityForTrade(String rawMsg) {
        Matcher m = Pattern.compile("\\b(\\d+(?:[.,]\\d+)?)\\s*(?:actions?|unites?|titres?|parts?|btc|eth|sol|aapl|tsla|nvda|msft)\\b", Pattern.CASE_INSENSITIVE)
                .matcher(rawMsg);
        if (m.find()) {
            try {
                BigDecimal q = new BigDecimal(m.group(1).replace(',', '.'));
                if (q.compareTo(BigDecimal.ZERO) > 0 && q.compareTo(new BigDecimal("1000000")) < 0) {
                    return Optional.of(q);
                }
            } catch (Exception ignored) {}
        }
        return Optional.empty();
    }

    static String normalize(String input) {
        if (input == null) return "";
        String decomposed = Normalizer.normalize(input.toLowerCase(Locale.ROOT), Normalizer.Form.NFD);
        return decomposed.replaceAll("\\p{InCombiningDiacriticalMarks}+", "")
                .replaceAll("['’]", " ")
                .trim();
    }

    static List<String> tokenize(String norm) {
        if (norm == null || norm.isBlank()) return List.of();
        return Arrays.stream(norm.split("[^a-z0-9/\\u0600-\\u06FF]+"))
                .filter(s -> !s.isBlank())
                .collect(Collectors.toList());
    }

    static int levenshtein(String a, String b) {
        int m = a.length();
        int n = b.length();
        if (Math.abs(m - n) > 3) return 4;
        int[] prev = new int[n + 1];
        int[] curr = new int[n + 1];
        for (int j = 0; j <= n; j++) prev[j] = j;
        for (int i = 1; i <= m; i++) {
            curr[0] = i;
            for (int j = 1; j <= n; j++) {
                int cost = a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1;
                curr[j] = Math.min(Math.min(curr[j - 1] + 1, prev[j] + 1), prev[j - 1] + cost);
            }
            int[] tmp = prev;
            prev = curr;
            curr = tmp;
        }
        return prev[n];
    }

    private static String formatPrice(BigDecimal px) {
        if (px == null) return "0.00";
        if (px.compareTo(BigDecimal.ONE) < 0) {
            return px.setScale(4, RoundingMode.HALF_UP).toPlainString();
        }
        return String.format(Locale.US, "%,.2f", px.setScale(2, RoundingMode.HALF_UP));
    }

    private static String formatPct(BigDecimal pct) {
        if (pct == null) return "0.00%";
        return (pct.compareTo(BigDecimal.ZERO) >= 0 ? "+" : "") + pct.setScale(2, RoundingMode.HALF_UP) + "%";
    }

    private static String formatChangeInline(BigDecimal pct) {
        if (pct == null) return "";
        return " (" + formatPct(pct) + " sur 24h)";
    }

    private static String trimZero(double val) {
        if (val == Math.floor(val)) return String.valueOf((long) val);
        return String.valueOf(val);
    }
}

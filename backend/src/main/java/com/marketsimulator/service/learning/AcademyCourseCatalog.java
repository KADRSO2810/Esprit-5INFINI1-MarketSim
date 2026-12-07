package com.marketsimulator.service.learning;

import com.marketsimulator.dto.learning.LearningLessonDto;
import com.marketsimulator.dto.learning.LearningModuleDto;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Catalogue académique hyper-complet (niveau Master Finance / CFA / FRM / Actuariat)
 * des 6 modules de certification (12 leçons complètes), chacun équipé :
 * - d'un cours approfondi structuré en chapitres,
 * - de formules mathématiques explicitées,
 * - d'une étude de cas chiffrée pas à pas,
 * - d'un glossaire institutionnel,
 * - d'une checklist opérationnelle applicable sur MarketSim,
 * - et d'une vidéo pédagogique YouTube vérifiée et intégrable.
 */
public final class AcademyCourseCatalog {

    private AcademyCourseCatalog() {}

    public static Map<String, LearningModuleDto> buildModules() {
        Map<String, LearningModuleDto> modules = new LinkedHashMap<>();

        modules.put("MOD_MARKET_BASICS", buildModule1MarketBasics());
        modules.put("MOD_TECHNICAL_ANALYSIS", buildModule2TechnicalAnalysis());
        modules.put("MOD_MULTI_ASSET", buildModule3MultiAsset());
        modules.put("MOD_FUNDAMENTAL", buildModule4Fundamental());
        modules.put("MOD_RISK_STRESS", buildModule5RiskStress());
        modules.put("MOD_ACTUARIAL", buildModule6Actuarial());

        return modules;
    }

    public static String quizIdForBadge(String badgeCode) {
        if (badgeCode == null) return null;
        return switch (badgeCode) {
            case "BADGE_BASICS" -> "QUIZ_MARKET_BASICS";
            case "BADGE_CHARTIST" -> "QUIZ_TECHNICAL";
            case "BADGE_MULTI_ASSET" -> "QUIZ_MULTI_ASSET";
            case "BADGE_CFA_ANALYST" -> "QUIZ_FUNDAMENTAL";
            case "BADGE_RISK_MANAGER" -> "QUIZ_RISK_STRESS";
            case "BADGE_ACTUARY" -> "QUIZ_ACTUARIAL";
            default -> null;
        };
    }

    // =========================================================================
    // MODULE 1 : FONDAMENTAUX DES MARCHÉS & ORDRES DE BOURSE
    // =========================================================================

    private static LearningModuleDto buildModule1MarketBasics() {
        LearningLessonDto l1 = LearningLessonDto.builder()
                .id("LES_ORDRES_TYPES")
                .moduleId("MOD_MARKET_BASICS")
                .orderIndex(1)
                .title("Typologie des Ordres : Marché, Limite, Stop & Exécution Institutionnelle")
                .durationMinutes(25)
                .summary("Maîtrisez l'architecture d'exécution en salle de marché : arbitrages vitesse vs prix, mécanique du slippage, ordres conditionnels (Stop, Stop-Limit, OCO) et algorithmes VWAP/TWAP.")
                .videoId("POrSM1dwuSY")
                .videoTitle("Les types d'ordres : Au marché, À cours limité, Stop et Stop-Limit")
                .videoChannel("AntWealth : comprendre la bourse de A à Z")
                .videoLanguage("FR")
                .videoUrl("https://www.youtube.com/watch?v=POrSM1dwuSY")
                .videoEmbedUrl("https://www.youtube.com/embed/POrSM1dwuSY")
                .contentMarkdown("""
# Typologie Complète des Ordres de Bourse & Exécution

Dans une salle de marché moderne (NYSE, NASDAQ, Euronext), chaque transaction repose sur une instruction électronique normalisée transmise via le protocole **FIX (Financial Information eXchange)** au moteur d'appariement (*Matching Engine*). Choisir le bon type d'ordre conditionne directement la qualité d'exécution, les coûts implicites et la survie du capital.

## 1. L'Arbitrage Fondamental : Certitude d'Exécution vs Maîtrise du Prix
Tout opérateur fait face à un dilemme microéconomique permanent :
- **Consommer de la liquidité (*Liquidity Taker*)** : vous exigez une exécution immédiate en frappant les ordres déjà présents dans le carnet. Vous payez le spread Bid-Ask et subissez l'impact de marché.
- **Fournir de la liquidité (*Liquidity Maker*)** : vous placez un ordre passif dans le carnet en attendant qu'une contrepartie vienne vous exécuter. Vous contrôlez votre prix mais vous supportez un **risque de non-exécution** et un **risque de sélection adverse** (si le marché s'effondre brutalement sur votre ordre d'achat).

## 2. Ordre au Marché (*Market Order*) et Coût de Slippage
L'ordre au marché ordonne au moteur d'exécuter la quantité immédiatement aux meilleurs prix disponibles en « balayant » (*sweeping*) les niveaux successifs du carnet d'ordres.
- **Usage optimal** : actifs ultra-liquides (AAPL, MSFT, SPY, EUR/USD) en séance continue, ou sortie d'urgence face à une rupture majeure de risque.
- **Danger critique — Le Slippage** : si votre taille dépasse la quantité disponible au meilleur Ask, le reliquat s'exécute aux niveaux supérieurs. Lors d'une annonce de résultats ou d'un chiffre NFP (Non-Farm Payrolls), l'écart entre le prix attendu et le Prix Moyen Pondéré d'Exécution (VWAP d'exécution) peut dépasser 0,5% à 2%.
$$\\text{Slippage (bps)} = \\frac{P_{\\text{exécuté}} - P_{\\text{décision}}}{P_{\\text{décision}}} \\times 10\\,000$$

## 3. Ordre à Cours Limité (*Limit Order*) et Règle Prix-Temps
Un ordre à cours limité fixe un **plafond strict à l'achat** ou un **plancher strict à la vente** :
- **Achat Limite à $L$** : exécution garantie uniquement à $P \\le L$.
- **Vente Limite à $L$** : exécution garantie uniquement à $P \\ge L$.
- **Priorité d'exécution (FIFO — Price-Time Priority)** : à prix identique, le premier ordre arrivé au carnet est servi le premier. Si votre ordre limité franchit le camp adverse (ex : achat limite placé au-dessus du meilleur Ask), il devient un **Marketable Limit Order** et s'exécute immédiatement jusqu'à son plafond.

## 4. Ordres Conditionnels & Protection Systématique du Capital
Les opérateurs professionnels n'ouvrent jamais une position sans encadrement automatisé du risque :
- **Stop-Loss (Stop Market)** : reste dormant hors du carnet jusqu'à ce que le prix touche le seuil de déclenchement (*Trigger Price*). À cet instant, il se transforme en ordre au marché. Il garantit la sortie mais reste exposé aux *gaps* d'ouverture nocturnes.
- **Stop-Limit** : une fois le seuil *Stop* touché, il injecte un ordre *Limite*. Il protège contre une exécution catastrophique en krach éclair, mais comporte le risque majeur de **ne jamais être exécuté** si le cours passe directement sous la limite.
- **Take-Profit & Ordre OCO (*One-Cancels-the-Other*)** : lie simultanément un Take-Profit (limite haute) et un Stop-Loss (seuil bas). Dès que l'une des deux jambes s'exécute, l'autre est annulée automatiquement.
- **Trailing Stop (Stop Suiveur)** : seuil de protection dynamique qui remonte automatiquement à distance fixe (en % ou en multiple d'ATR) lorsque la position gagne, sécurisant les profits latents sans plafonner le potentiel haussier.

## 5. Durées de Validité & Algorithmes Institutionnels
- **DAY** : expire automatiquement à la clôture de la séance régulière.
- **GTC (*Good-Till-Cancelled*)** : reste actif jusqu'à exécution ou annulation manuelle.
- **IOC (*Immediate-Or-Cancel*)** & **FOK (*Fill-Or-Kill*)** : exécution instantanée partielle (IOC) ou intégrale (FOK), utilisée par les desks algorithmiques pour sonder la liquidité sans laisser d'empreinte dans le carnet.
- **Ordres Iceberg, TWAP & VWAP** : lorsqu'un fonds doit acheter 500 000 titres sans alerter le marché, il découpe l'ordre parent en milliers d'ordres enfants répartis dans le temps (TWAP) ou proportionnellement au profil de volume historique (VWAP).

## 6. Pièges Classiques en Salle de Marché
- **Placer son Stop-Loss sur un chiffre rond évident** (ex : 200,00 USD) : ces zones concentrent les carnets de stops retail et subissent fréquemment des chasses à la liquidité (*stop hunting*).
- **Utiliser un ordre au marché hors séance (*Pre-Market / After-Hours*)** : la profondeur du carnet est réduite de 80% à 95%, provoquant des exécutions décalées de plusieurs pourcents.
- **Confondre Stop-Loss et gestion de taille de position** : un Stop trop serré par rapport à la volatilité quotidienne (ATR) génère une série de petites pertes mécaniques (*death by a thousand cuts*).
""")
                .caseStudy("""
ÉTUDE DE CAS CHIFFRÉE — Exécution d'un achat institutionnel de 1 200 actions AAPL :
Contexte du carnet vendeur (Ask) à 15h31 (NYSE) :
• Niveau 1 (Best Ask) : 225,10 $ × 400 titres
• Niveau 2 : 225,15 $ × 500 titres
• Niveau 3 : 225,25 $ × 600 titres

1) Scénario A — Ordre au Marché (Market Buy 1 200 titres) :
   • 400 titres @ 225,10 $ = 90 040,00 $
   • 500 titres @ 225,15 $ = 112 575,00 $
   • 300 titres @ 225,25 $ = 67 575,00 $
   → Coût total = 270 190,00 $ | Prix moyen exécuté = 225,1583 $.
   → Slippage vs Best Ask (225,10 $) = +0,0583 $/titre = +2,59 bps (soit 70,00 $ de coût d'impact immédiat).

2) Scénario B — Ordre Limite à 225,15 $ (Limit Buy 1 200 titres) :
   • Exécution immédiate de 900 titres (400 @ 225,10 $ + 500 @ 225,15 $) → prix moyen 225,1278 $.
   • Les 300 titres restants reposent en tête du Bid à 225,15 $ en attente d'un vendeur passif.

3) Encadrement du risque après exécution (Prix d'entrée 225,15 $, ATR(14) = 3,20 $) :
   • Stop-Loss calibré à 1,5 × ATR sous l'entrée : 225,15 − 4,80 = 220,35 $ (risque unitaire = 4,80 $).
   • Take-Profit calibré pour un ratio Risque/Rendement (R:R) de 2,5:1 : 225,15 + (2,5 × 4,80) = 237,15 $.
   • Verdict Desk : pour limiter le risque total à 1% d'un portefeuille de 100 000 $ (1 000 $ max), la taille disciplinée est 1 000 / 4,80 ≈ 208 actions.
""")
                .keyFormulas(List.of(
                        "Slippage (bps) = ((P_exec - P_ref) / P_ref) × 10 000 | P_exec : prix moyen exécuté, P_ref : cours de référence au moment de la décision",
                        "VWAP d'exécution = Σ(P_i × Q_i) / Σ(Q_i) | P_i : prix de la tranche i, Q_i : quantité exécutée sur la tranche i",
                        "Ratio Risque / Rendement (R:R) = (TakeProfit - P_entrée) / (P_entrée - StopLoss) | Seuil institutionnel cible >= 2.0",
                        "Taille de Position = (Capital × Risque_max_%) / |P_entrée - StopLoss| | Dimensionnement fixe le risque exact en dollars"
                ))
                .glossaryTerms(List.of(
                        "Slippage (Glissement) : Écart financier entre le cours attendu lors de l'envoi d'un ordre et le prix moyen réel obtenu lors de son exécution.",
                        "Matching Engine : Moteur informatique de la bourse appariant acheteurs et vendeurs selon la règle stricte Prix puis Temps (FIFO).",
                        "Marketable Limit Order : Ordre limité dont le prix franchit la meilleure contrepartie opposée, déclenchant une exécution immédiate plafonnée.",
                        "Ordre OCO (One-Cancels-the-Other) : Paire d'ordres liés (Stop-Loss + Take-Profit) où l'exécution de l'un annule instantanément l'autre.",
                        "Gap de Marché : Discontinuité de cotation entre la clôture d'une séance et l'ouverture suivante sans aucune transaction intermédiaire."
                ))
                .practicalChecklist(List.of(
                        "Vérifier le spread Bid-Ask et le volume du carnet avant d'envoyer un ordre au marché sur le Terminal Live.",
                        "Privilégier systématiquement un ordre Limite sur les actifs à faible liquidité ou en début/fin de séance.",
                        "Définir Stop-Loss et Take-Profit dès l'ouverture de chaque position (ratio R:R minimum de 2:1).",
                        "Calculer la taille de position à partir du risque maximal toléré (1% à 2% du capital) et non au hasard."
                ))
                .keyTakeaways(List.of(
                        "L'ordre au marché privilégie la certitude et la vitesse d'exécution au détriment du prix (risque de slippage).",
                        "L'ordre à cours limité garantit le prix maximal d'achat ou minimal de vente, mais expose à un risque de non-exécution.",
                        "Un ordre Stop-Loss se transforme en ordre au marché dès le franchissement du seuil, contrairement au Stop-Limit.",
                        "Le dimensionnement de position couplé aux ordres Stop-Loss/Take-Profit constitue le socle de la gestion du risque."
                ))
                .build();

        LearningLessonDto l2 = LearningLessonDto.builder()
                .id("LES_CARNET_ORDRES")
                .moduleId("MOD_MARKET_BASICS")
                .orderIndex(2)
                .title("Le Carnet d'Ordres (CLOB), Liquidité & Dynamique du Spread Bid/Ask")
                .durationMinutes(22)
                .summary("Plongez dans la microstructure du Central Limit Order Book (CLOB), l'économie du Market Making, le déséquilibre de carnet (Order Book Imbalance) et le coût réel de liquidité.")
                .videoId("ak87E0HbuB8")
                .videoTitle("Le Bid Ask Tape expliqué en 3 minutes")
                .videoChannel("ATAS - Analyse des volumes pour traders")
                .videoLanguage("FR")
                .videoUrl("https://www.youtube.com/watch?v=ak87E0HbuB8")
                .videoEmbedUrl("https://www.youtube.com/embed/ak87E0HbuB8")
                .contentMarkdown("""
# Microstructure du Carnet d'Ordres & Spread Bid/Ask

Un marché dirigé par les ordres repose sur un **CLOB (*Central Limit Order Book*)** : un registre électronique dynamique qui agrège à la microseconde l'ensemble des intentions d'achat et de vente à chaque niveau de prix (*tick*). Comprendre le carnet d'ordres, c'est voir l'offre et la demande à l'état brut avant même qu'elles n'apparaissent sur un graphique en chandeliers.

## 1. Anatomie du Carnet : Bid, Ask, Mid-Price & Profondeur (L1 / L2)
- **Côté Bid (Demande / Acheteurs)** : classé par ordre décroissant. Le **Best Bid** ($P_{\\text{bid}}$) est le prix le plus élevé qu'un acheteur accepte de payer instantanément.
- **Côté Ask / Offer (Offre / Vendeurs)** : classé par ordre croissant. Le **Best Ask** ($P_{\\text{ask}}$) est le prix le plus bas auquel un vendeur accepte de céder ses titres.
- **Invariant structurel** : en séance continue normale, $P_{\\text{bid}} < P_{\\text{ask}}$. Si $P_{\\text{bid}} \\ge P_{\\text{ask}}$, le moteur d'appariement croise immédiatement les ordres et crée une transaction (*Print* sur le *Time & Sales / Tape*).
- **Mid-Price (Cours Médian)** : référence théorique de valorisation instantanée :
$$P_{\\text{mid}} = \\frac{P_{\\text{bid}} + P_{\\text{ask}}}{2}$$
- **Données Niveau 1 (L1)** vs **Niveau 2 (L2)** : le L1 n'affiche que le meilleur Bid/Ask (*Top of Book*), tandis que le L2 révèle la **profondeur du carnet** (*Market Depth*) sur 10 à 50 niveaux de prix.

## 2. Le Spread Bid-Ask : Mesure & Déterminants Économiques
Le spread est la taxe implicite payée lors d'un aller-retour immédiat (acheter au Ask, revendre immédiatement au Bid) :
$$\\text{Spread Absolu} = P_{\\text{ask}} - P_{\\text{bid}} \\qquad ; \\qquad \\text{Spread Relatif (bps)} = \\frac{P_{\\text{ask}} - P_{\\text{bid}}}{P_{\\text{mid}}} \\times 10\\,000$$

Selon la théorie académique de la microstructure (Glosten & Milgrom, Amihud & Mendelson), le spread rémunère trois composantes distinctes pour le **Teneur de Marché (*Market Maker*)** :
1. **Coûts de traitement d'ordre** : frais de bourse, latence réseau, compensation et règlement-livraison (T+1 aux États-Unis).
2. **Coût de détention d'inventaire** : risque que le prix varie défavorablement entre le moment où le Market Maker achète au vendeur et le moment où il revend à un acheteur.
3. **Coût de sélection adverse (*Adverse Selection*)** : risque de traiter face à un intervenant mieux informé (flux toxique). Lorsque la volatilité ou l'incertitude macroéconomique explose, les Market Makers élargissent instantanément leurs spreads pour se protéger.

## 3. Les 3 Dimensions de la Liquidité Institutionnelle
Un actif véritablement liquide combine trois propriétés mesurables :
- **Étroitesse (*Tightness*)** : spread Bid-Ask très faible (1 à 3 bps sur les Mega-Caps américaines ou EUR/USD).
- **Profondeur (*Depth*)** : volumes cumulés importants disponibles aux premiers niveaux du carnet sans décaler le cours.
- **Résilience (*Resiliency*)** : vitesse à laquelle le carnet se régénère après l'absorption d'un gros ordre institutionnel.

## 4. Order Book Imbalance (OBI) & Lecture du Flux (*Tape*)
Les desks quantitatifs mesurent la pression micro-directionnelle à court terme grâce au déséquilibre du carnet au *Top of Book* :
$$\\text{OBI} = \\frac{V_{\\text{bid}} - V_{\\text{ask}}}{V_{\\text{bid}} + V_{\\text{ask}}} \\in [-1, +1]$$
- Un $\\text{OBI} > +0,60$ persistant indique une forte file acheteuse prête à absorber l'offre et augmente la probabilité d'un décalage vers le haut du prochain *tick*.
- **Attention au Spoofing** : pratique illégale consistant à afficher de faux murs d'ordres massifs dans le L2 puis à les annuler à la milliseconde avant exécution pour manipuler l'OBI. C'est pourquoi l'analyse du carnet doit toujours être confirmée par le *Tape* (transactions réellement exécutées).

## 5. Impact de Marché & Loi de la Racine Carrée
Pour les gérants institutionnels, l'impact de marché (coût caché d'un gros ordre) croît approximativement comme la racine carrée de la part du volume quotidien (ADV) exécutée :
$$\\Delta P_{\\text{impact}} \\approx Y \\cdot \\sigma_{\\text{jour}} \\cdot \\sqrt{\\frac{Q}{\\text{ADV}}}$$
où $\\sigma_{\\text{jour}}$ est la volatilité journalière, $Q$ la quantité à exécuter, $\\text{ADV}$ le volume moyen quotidien et $Y \\approx 0,5$ à $1,0$ une constante empirique.

## 6. Pièges Classiques à Éviter
- **Confondre dernier prix exécuté (*Last*) et valeur liquidative réelle** : sur un actif peu liquide, le *Last* peut dater de 20 minutes alors que le Bid réel est 3% plus bas.
- **Ignorer le spread dans les stratégies de scalping** : si votre profit cible moyen est de 10 bps mais que le spread + frais coûtent 6 bps par aller-retour, votre espérance mathématique devient structurellement négative.
""")
                .caseStudy("""
ÉTUDE DE CAS CHIFFRÉE — Comparaison de liquidité : Mega-Cap (NVDA) vs Small-Cap illiquide :
• NVDA : Best Bid = 138,48 $ (2 400 titres) | Best Ask = 138,50 $ (1 600 titres)
  - Mid-Price = (138,48 + 138,50) / 2 = 138,49 $.
  - Spread absolu = 0,02 $ | Spread relatif = (0,02 / 138,49) × 10 000 = 1,44 bps (coût quasi nul).
  - Order Book Imbalance (OBI) = (2 400 − 1 600) / (2 400 + 1 600) = +800 / 4 000 = +0,20 (légère pression acheteuse).

• Small-Cap Biotech : Best Bid = 14,20 $ (150 titres) | Best Ask = 14,65 $ (100 titres)
  - Mid-Price = 14,425 $.
  - Spread absolu = 0,45 $ | Spread relatif = (0,45 / 14,425) × 10 000 = 311,96 bps (3,12% !).
  - Impact immédiat : un trader achetant au marché perd instantanément −3,12% avant même le moindre mouvement du titre.

• Estimation de l'impact institutionnel sur un ordre de Q = 250 000 titres (ADV = 25 000 000, σ_jour = 2,2%, Y = 0,7) :
  - Participation = Q / ADV = 1% = 0,01 → √0,01 = 0,10.
  - Impact estimé = 0,7 × 2,2% × 0,10 = 0,154% (15,4 bps). Découper l'ordre via VWAP sur la journée réduit ce coût.
""")
                .keyFormulas(List.of(
                        "Spread Absolu = Best Ask - Best Bid | Toujours >= 0 en séance continue (écart minimal = 1 tick)",
                        "Spread Relatif (bps) = ((Best Ask - Best Bid) / Mid) × 10 000 | Mid = (Best Ask + Best Bid) / 2",
                        "Order Book Imbalance (OBI) = (V_bid - V_ask) / (V_bid + V_ask) | Mesure le déséquilibre instantané entre -1 et +1",
                        "Impact de Marché ≈ Y × σ_jour × √(Q / ADV) | σ_jour : volatilité quotidienne, Q : taille d'ordre, ADV : volume moyen journalier"
                ))
                .glossaryTerms(List.of(
                        "CLOB (Central Limit Order Book) : Carnet d'ordres centralisé confrontant électroniquement tous les ordres limites acheteurs et vendeurs.",
                        "Market Maker (Teneur de Marché) : Intermédiaire affichant en continu un prix Bid et un prix Ask pour fournir de la liquidité au marché.",
                        "Tick Size : Plus petite variation de prix réglementaire autorisée sur un instrument (ex : 0,01 $ sur les actions US > 1 $).",
                        "Sélection Adverse : Perte subie par un teneur de marché lorsqu'il exécute une contrepartie disposant d'une information supérieure.",
                        "Profondeur de Carnet (Market Depth) : Volume cumulé d'ordres disponibles aux différents niveaux de prix au-delà du meilleur Bid/Ask."
                ))
                .practicalChecklist(List.of(
                        "Observer simultanément le Best Bid, le Best Ask et le spread relatif avant toute prise de position.",
                        "Vérifier l'OBI et la profondeur du carnet sur les niveaux adjacents pour évaluer le risque de glissement.",
                        "Intégrer le coût complet d'un aller-retour (spread + commissions) dans le calcul du ratio Risque/Rendement.",
                        "Éviter d'envoyer des ordres au marché durant les 5 premières minutes d'ouverture où les spreads sont instables."
                ))
                .keyTakeaways(List.of(
                        "Le cours Bid (demande) est toujours inférieur au cours Ask (offre) en séance continue.",
                        "Le spread Bid-Ask représente le coût immédiat d'accès à la liquidité et la rémunération du risque du Market Maker.",
                        "Une liquidité robuste exige étroitesse du spread, profondeur de volume et résilience du carnet.",
                        "L'Order Book Imbalance aide à anticiper la pression micro-directionnelle mais doit être validé par les exécutions réelles."
                ))
                .build();

        return LearningModuleDto.builder()
                .id("MOD_MARKET_BASICS")
                .title("Fondamentaux des Marchés & Ordres de Bourse")
                .description("Maîtrisez la microstructure des marchés financiers, les types d'ordres, le slippage et la dynamique du carnet d'ordres.")
                .category("TRADING")
                .level("BEGINNER")
                .icon("Activity")
                .durationMinutes(47)
                .lessonsCount(2)
                .quizId("QUIZ_MARKET_BASICS")
                .certificationBadgeCode("BADGE_BASICS")
                .certificationTitle("Opérateur de Bourse Qualifié")
                .rewardPreviewSummary("Pack recommandé : +$5 000 Cash · +300 XP · Mention Officielle · Pass Desk Standard")
                .lessons(List.of(l1, l2))
                .build();
    }

    // =========================================================================
    // MODULE 2 : ANALYSE TECHNIQUE & STRATÉGIES QUANTITATIVES
    // =========================================================================

    private static LearningModuleDto buildModule2TechnicalAnalysis() {
        LearningLessonDto l1 = LearningLessonDto.builder()
                .id("LES_INDICATEURS_TECHNIQUES")
                .moduleId("MOD_TECHNICAL_ANALYSIS")
                .orderIndex(1)
                .title("Indicateurs de Tendance, Momentum & Volatilité (EMA, RSI, MACD, Bollinger, ATR)")
                .durationMinutes(28)
                .summary("Construisez des signaux techniques multi-facteurs robustes en combinant filtres de tendance (SMA/EMA/ADX), oscillateurs de momentum (RSI/MACD) et enveloppes de volatilité (Bollinger/ATR).")
                .videoId("29jaJXr3tTM")
                .videoTitle("RSI, MACD, Moyennes Mobiles — Les Indicateurs Essentiels")
                .videoChannel("NextGen Traders FR")
                .videoLanguage("FR")
                .videoUrl("https://www.youtube.com/watch?v=29jaJXr3tTM")
                .videoEmbedUrl("https://www.youtube.com/embed/29jaJXr3tTM")
                .contentMarkdown("""
# Architecture des Indicateurs Techniques & Filtrage Multi-Régimes

L'analyse technique quantitative ne consiste pas à « prédire l'avenir » par magie, mais à extraire de manière statistique trois régimes distincts dans une série temporelle de prix : **la tendance (*Trend*)**, **l'accélération (*Momentum*)** et **la dispersion (*Volatilité*)**. Utiliser un indicateur hors de son régime de marché est la première cause d'échec des traders systématiques.

## 1. Moyennes Mobiles : SMA vs EMA et Régimes de Tendance
- **Moyenne Mobile Simple (SMA)** : moyenne arithmétique équi-pondérée des $n$ dernières clôtures :
$$\\text{SMA}_n(t) = \\frac{1}{n} \\sum_{i=0}^{n-1} P_{t-i}$$
- **Moyenne Mobile Exponentielle (EMA)** : accorde un poids décroissant exponentiellement aux cours anciens via le facteur $\\alpha = \\frac{2}{n+1}$, réduisant le retard (*lag*) :
$$\\text{EMA}_n(t) = \\alpha P_t + (1 - \\alpha) \\text{EMA}_n(t-1)$$
- **Signaux institutionnels** : le **Golden Cross** ($\\text{SMA}_{50} > \\text{SMA}_{200}$) valide un régime structurellement haussier ; le **Death Cross** ($\\text{SMA}_{50} < \\text{SMA}_{200}$) signale un marché baissier. En marché sans tendance (*range*), les croisements génèrent de faux signaux répétés (*whipsaws*).

## 2. MACD & ADX : Filtrer la Force Réelle de la Tendance
- **MACD (*Moving Average Convergence Divergence*)** : mesure l'écart entre la dynamique rapide et la dynamique lente :
$$\\text{MACD}_t = \\text{EMA}_{12}(t) - \\text{EMA}_{26}(t) \\qquad ; \\qquad \\text{Signal}_t = \\text{EMA}_9(\\text{MACD}_t)$$
L'histogramme $H_t = \\text{MACD}_t - \\text{Signal}_t$ anticipe les retournements de momentum dès qu'il commence à se contracter.
- **ADX (*Average Directional Index*, 14 périodes)** : mesure uniquement l'**intensité** de la tendance (sans direction) :
  - $\\text{ADX} < 20$ : marché en consolidation (*range*) → privilégier le retour à la moyenne (*Mean Reversion*).
  - $\\text{ADX} > 25$ : tendance directionnelle installée → activer les stratégies de suivi de tendance (*Trend Following*).

## 3. Oscillateurs de Momentum : RSI & Divergences
Le **Relative Strength Index (RSI)** de Wilder normalise la force relative des hausses face aux baisses sur $n = 14$ périodes :
$$\\text{RS} = \\frac{\\text{Gain Moyen}_n}{\\text{Perte Moyenne}_n} \\qquad ; \\qquad \\text{RSI} = 100 - \\frac{100}{1 + \\text{RS}}$$
- **Zones classiques** : $\\text{RSI} > 70$ (surachat), $\\text{RSI} < 30$ (survente). En tendance haussière très puissante, le RSI peut rester au-dessus de 70 pendant des semaines : **vendre uniquement parce que le RSI dépasse 70 est un piège mortel**.
- **Divergences** : une *divergence haussière* apparaît lorsque le prix inscrit un nouveau plus bas mais que le RSI inscrit un creux plus haut, traduisant l'essoufflement des vendeurs.

## 4. Bandes de Bollinger & ATR (Volatilité Adaptative)
- **Bandes de Bollinger** : enveloppe dynamique centrée sur $\\text{SMA}_{20}$ à $\\pm k\\sigma_{20}$ (généralement $k=2$) :
$$B_{\\text{sup}} = \\text{SMA}_{20} + 2\\sigma_{20} \\qquad ; \\qquad B_{\\text{inf}} = \\text{SMA}_{20} - 2\\sigma_{20}$$
Un **Bollinger Squeeze** (contraction extrême de la largeur des bandes) annonce une compression d'énergie suivie d'une expansion violente de volatilité.
- **ATR (*Average True Range*)** : moyenne sur 14 jours de la véritable amplitude quotidienne (incluant les gaps). L'ATR est l'étalon-or des gérants quantitatifs pour calibrer les Stop-Loss (ex : $2 \\times \\text{ATR}$) et normaliser la taille de chaque actif à risque constant (*Volatility Targeting*).

## 5. Règle d'Or de Confluence Multi-Facteurs
Une stratégie robuste évite la redondance (combiner RSI + Stochastique + CCI mesure trois fois la même chose !) et combine plutôt **3 familles orthogonales** :
1. **Filtre de régime** : $\\text{Prix} > \\text{SMA}_{200}$ et $\\text{ADX} > 22$.
2. **Déclencheur d'entrée** : croisement MACD positif ou repli RSI sur support dynamique.
3. **Gestion du risque par volatilité** : Stop-Loss à $2 \\times \\text{ATR}$ et taille de position inversement proportionnelle à l'ATR.
""")
                .caseStudy("""
ÉTUDE DE CAS CHIFFRÉE — Audit d'un signal complet sur MSFT (Donnée quotidienne) :
Données observées sur Microsoft (MSFT) :
• Cours de clôture = 428,00 $ | SMA(20) = 422,00 $ | σ(20) = 5,50 $ | SMA(50) = 415,00 $ | SMA(200) = 392,00 $
• Gains moyens(14) = 2,10 $ | Pertes moyennes(14) = 1,40 $ | ADX(14) = 29,4 | ATR(14) = 6,20 $

1) Diagnostic de Tendance :
   • Cours (428 $) > SMA(50) (415 $) > SMA(200) (392 $) et ADX = 29,4 (> 25) → Tendance haussière forte validée.

2) Calcul exact du RSI(14) :
   • RS = 2,10 / 1,40 = 1,50.
   • RSI = 100 − (100 / (1 + 1,50)) = 100 − 40 = 60,0 → Momentum haussier sain, aucune surchauffe (< 70).

3) Calcul des Bandes de Bollinger (20, 2) et Z-Score :
   • Bande Supérieure = 422,00 + 2 × 5,50 = 433,00 $ | Bande Inférieure = 422,00 − 11,00 = 411,00 $.
   • Z-Score = (428 − 422) / 5,50 = +1,09 σ (marge haussière restante avant la borne +2σ).

4) Dimensionnement adaptatif par ATR (Portefeuille 100 000 $, risque cible 1% = 1 000 $) :
   • Stop-Loss = 428,00 − (2 × 6,20) = 415,60 $ (aligné juste sous la SMA 50 !).
   • Taille optimale = 1 000 / 12,40 ≈ 80 actions (exposition 34 240 $).
   • Verdict Strategy Lab : Signal BUY institutionnel haute conviction.
""")
                .keyFormulas(List.of(
                        "EMA_n(t) = α × P_t + (1 - α) × EMA_n(t-1) avec α = 2 / (n + 1) | Moyenne mobile exponentielle réactive",
                        "RSI = 100 - [100 / (1 + RS)] avec RS = Gain_Moyen(14) / Perte_Moyenne(14) | Oscillateur borné entre 0 et 100",
                        "MACD = EMA(12) - EMA(26) ; Histogramme = MACD - EMA_9(MACD) | Mesure la convergence/divergence de momentum",
                        "Bandes de Bollinger : B_sup/inf = SMA(20) ± 2 × σ(20) | Enveloppe dynamique de volatilité"
                ))
                .glossaryTerms(List.of(
                        "Golden Cross / Death Cross : Croisement haussier (ou baissier) de la moyenne mobile 50 jours au-dessus (ou en dessous) de la 200 jours.",
                        "Divergence : Désaccord entre le mouvement du prix et celui d'un oscillateur (RSI/MACD), signalant un essoufflement tendanciel.",
                        "Whipsaw (Faux Signal) : Aller-retour rapide du prix déclenchant un signal d'achat immédiatement invalidé en marché sans tendance.",
                        "ATR (Average True Range) : Mesure absolue de la volatilité quotidienne moyenne incluant les gaps d'ouverture.",
                        "Colinéarité d'Indicateurs : Erreur consistant à empiler plusieurs indicateurs redondants mesurant exactement la même information."
                ))
                .practicalChecklist(List.of(
                        "Identifier d'abord le régime du marché avec SMA(200) et ADX(14) avant de choisir une stratégie.",
                        "Comparer les 5 stratégies de MarketSim Strategy Lab (Trend MACD/ADX, Bollinger, Donchian, Dual Momentum, Portfolio Advisor).",
                        "Ne jamais vendre un actif en forte tendance haussière sur le seul critère d'un RSI > 70.",
                        "Utiliser l'ATR(14) pour placer les stops hors du bruit statistique normal du titre."
                ))
                .keyTakeaways(List.of(
                        "Les moyennes mobiles filtrent le bruit et servent de supports/résistances dynamiques, mais possèdent un retard inhérent.",
                        "L'ADX distingue un marché tendanciel (>25) d'un marché en range (<20) pour activer le bon moteur quantitatif.",
                        "Le RSI détecte les zones extrêmes et surtout les divergences momentum/prix.",
                        "Une stratégie robuste combine trois axes indépendants : tendance, momentum et gestion du risque calibrée par la volatilité (ATR)."
                ))
                .build();

        LearningLessonDto l2 = LearningLessonDto.builder()
                .id("LES_BACKTESTING_METRICS")
                .moduleId("MOD_TECHNICAL_ANALYSIS")
                .orderIndex(2)
                .title("Backtesting Scientifique, Biais Statistiques & Métriques Institutionnelles (Sharpe, Sortino, MDD)")
                .durationMinutes(26)
                .summary("Auditez la robustesse réelle d'une stratégie algorithmique : élimination du look-ahead bias, validation Walk-Forward, ratios de Sharpe/Sortino/Calmar, Profit Factor et critère de Kelly.")
                .videoId("qo05WrPt68s")
                .videoTitle("La Minute Bourse : Qu'est-ce que le ratio de Sharpe ?")
                .videoChannel("Société Générale Produits de Bourse")
                .videoLanguage("FR")
                .videoUrl("https://www.youtube.com/watch?v=qo05WrPt68s")
                .videoEmbedUrl("https://www.youtube.com/embed/qo05WrPt68s")
                .contentMarkdown("""
# Méthodologie Scientifique du Backtesting & Évaluation de Performance

Un backtest brillant sur le passé ne garantit jamais la rentabilité future — mais un backtest mal conçu garantit presque toujours des pertes réelles. En gestion quantitative, le backtesting est un **protocole de falsification scientifique** visant à éliminer les illusions statistiques avant d'engager le moindre dollar.

## 1. Les 4 Biais Mortels du Backtesting
1. **Look-Ahead Bias (Biais d'Anticipation)** : utiliser une information non encore disponible à l'instant de la décision (ex : acheter au prix d'ouverture en utilisant la clôture du même jour, ou normaliser un jeu de données sur toute la période future). *Règle stricte* : tout signal calculé à la clôture $t$ ne peut être exécuté au mieux qu'à $t+1$.
2. **Survivorship Bias (Biais de Survie)** : tester une stratégie actions uniquement sur les membres actuels du S&P 500 en excluant les entreprises ayant fait faillite (Lehman Brothers, Enron, SVB), ce qui gonfle artificiellement le rendement annuel de 1% à 3%.
3. **Overfitting (Sur-apprentissage / Data Snooping)** : optimiser 12 paramètres jusqu'à obtenir une courbe parfaite sur le bruit historique. Une stratégie robuste doit rester profitable dans tout le voisinage de ses paramètres (plateau de stabilité, jamais pic isolé).
4. **Sous-estimation des Fictions de Marché** : ignorer commissions, spreads Bid-Ask, slippage et impact fiscal transforme une stratégie haute fréquence perdante en mirage gagnant.

## 2. Ratios de Rendement Ajusté du Risque
- **Ratio de Sharpe Annualisé** : excès de rendement par unité de volatilité totale :
$$\\text{Sharpe} = \\frac{R_p - R_f}{\\sigma_p} \\approx \\frac{\\bar{r}_{\\text{jour}} - r_{f,\\text{jour}}}{\\sigma_{\\text{jour}}} \\times \\sqrt{252}$$
  - $< 0,5$ : insuffisant ; $1,0 - 1,5$ : solide ; $> 2,0$ : institutionnel d'excellence (à vérifier contre l'overfitting !).
- **Ratio de Sortino** : corrige le défaut du Sharpe (qui pénalise aussi la volatilité haussière) en ne retenant au dénominateur que la **volatilité baissière (*Downside Deviation*, $\\sigma_d$)** :
$$\\text{Sortino} = \\frac{R_p - R_f}{\\sigma_d}$$
- **Maximum Drawdown (MDD) & Ratio de Calmar** : le MDD mesure la pire chute relative entre un sommet historique et le creux suivant :
$$\\text{MDD} = \\min_t \\left(\\frac{V_t - \\max_{s \\le t} V_s}{\\max_{s \\le t} V_s}\\right) \\qquad ; \\qquad \\text{Calmar} = \\frac{\\text{CAGR}}{|\\text{MDD}|}$$
Notons l'asymétrie arithmétique cruelle : **une perte de −50% exige un gain de +100% simplement pour revenir à l'équilibre** ; une perte de −80% exige +400%.

## 3. Espérance Mathématique, Profit Factor & Critère de Kelly
- **Espérance par trade ($E$)** :
$$E = (p_{\\text{win}} \\times \\overline{G}) - ((1 - p_{\\text{win}}) \\times \\overline{L})$$
Une stratégie avec seulement 40% de trades gagnants peut être très rentable si son gain moyen $\\overline{G}$ vaut $2,5 \\times \\overline{L}$ !
- **Profit Factor** : rapport entre la somme brute des gains et la somme brute des pertes ($\\text{PF} = \\frac{\\sum \\text{Gains}}{\\sum |\\text{Pertes}|}$). Un desk institutionnel exige généralement $\\text{PF} > 1,35$ hors échantillon.
- **Fraction de Kelly Optimale** : borne théorique de mise maximisant la croissance géométrique du capital :
$$f^* = p - \\frac{1 - p}{b} \\quad \\text{où } b = \\frac{\\overline{G}}{\\overline{L}}$$
En pratique, les hedge funds utilisent le **Demi-Kelly ($f^*/2$)** ou le **Quart-Kelly** pour diviser par 4 la variance du portefeuille.

## 4. Validation Out-of-Sample & Walk-Forward Analysis
Ne jamais valider sur les données qui ont servi à calibrer les paramètres :
1. Diviser l'historique en **In-Sample (70%)** pour la conception et **Out-of-Sample (30%)** strictement vierge.
2. Enchaîner des fenêtres glissantes (**Walk-Forward**) : calibrer sur 2 ans, tester sur les 6 mois suivants, puis décaler la fenêtre.
3. Appliquer un **Bootstrap Monte Carlo** (1 000 permutations aléatoires de l'ordre des trades) pour estimer le Drawdown au 95ème centile.
""")
                .caseStudy("""
ÉTUDE DE CAS CHIFFRÉE — Comparaison Audit Quantitatif de 2 Stratégies (252 jours, R_f = 4,0%) :
• Stratégie Alpha (Suivi de Tendance Donchian/MACD) :
  - Rendement annuel R_p = 18,4% | Volatilité σ_p = 10,2% | Downside σ_d = 6,4% | MDD = −8,5%
  - 60 trades : Win Rate p = 45% | Gain moyen G = 680 $ | Perte moyenne L = 320 $
  → Sharpe = (18,4% − 4,0%) / 10,2% = 1,41
  → Sortino = (18,4% − 4,0%) / 6,4% = 2,25
  → Calmar = 18,4% / 8,5% = 2,16
  → Espérance E = (0,45 × 680) − (0,55 × 320) = 306 − 176 = +130,00 $ / trade
  → Profit Factor = (27 × 680) / (33 × 320) = 18 360 / 10 560 = 1,74
  → Kelly complet : b = 680/320 = 2,125 ; f* = 0,45 − (0,55 / 2,125) = 19,1% → Quart-Kelly prudent ≈ 4,8% par pari.

• Stratégie Bêta (Scalping non filtré) :
  - Rendement R_p = 24,0% mais σ_p = 28,0% et MDD = −36,0% → Sharpe = 0,71 | Calmar = 0,67.
  → Verdict Comité Risque : malgré un rendement brut inférieur, Stratégie Alpha domine largement (Sharpe 2× supérieur, Drawdown 4× moindre) et peut être déployée sereinement.
""")
                .keyFormulas(List.of(
                        "Ratio de Sharpe = (R_p - R_f) / σ_p | R_p : rendement annuel, R_f : taux sans risque, σ_p : volatilité annualisée",
                        "Ratio de Sortino = (R_p - R_f) / σ_downside | Ne pénalise que la volatilité des rendements négatifs",
                        "Maximum Drawdown (MDD) = (Creux - Pic_Précédent) / Pic_Précédent | Calmar = CAGR / |MDD|",
                        "Profit Factor = Σ(Gains Bruts) / Σ(|Pertes Brutes|) ; Espérance E = p × G_moy - (1 - p) × L_moy"
                ))
                .glossaryTerms(List.of(
                        "Look-Ahead Bias : Contamination d'un backtest par des données futures indisponibles au moment théorique de la prise de décision.",
                        "Overfitting : Ajustement excessif d'une stratégie au bruit historique passé, entraînant son effondrement en trading réel.",
                        "Walk-Forward Analysis : Validation glissante alternant périodes d'entraînement et périodes de test hors échantillon successives.",
                        "Maximum Drawdown (MDD) : Pire perte en capital subie depuis un sommet historique avant d'atteindre un nouveau plus haut.",
                        "Critère de Kelly : Formule mathématique déterminant la fraction optimale du capital à risquer pour maximiser le taux de croissance composé."
                ))
                .practicalChecklist(List.of(
                        "Vérifier dans Backtesting & Strategy Lab le Sharpe, le Max Drawdown et le nombre minimal de trades (>= 30 pour la significativité).",
                        "Toujours inclure frais de courtage et slippage dans la simulation avant de valider une règle.",
                        "Préférer la Stratégie Recommandée affichant le meilleur équilibre Rendement/Drawdown plutôt que le seul rendement brut.",
                        "Éviter d'ajuster excessivement les seuils RSI/EMA sur une seule action isolée."
                ))
                .keyTakeaways(List.of(
                        "Le backtesting doit être exempt de look-ahead bias, de survivorship bias et d'overfitting.",
                        "Le ratio de Sharpe évalue l'excès de rendement par unité de volatilité ; le Sortino cible uniquement le risque baissier.",
                        "Un Maximum Drawdown excessif détruit la capitalisation composée (perdre 50% nécessite +100% pour récupérer).",
                        "La rentabilité d'un système dépend du couple (Taux de réussite × Ratio Gain/Perte), mesuré par l'espérance et le Profit Factor."
                ))
                .build();

        return LearningModuleDto.builder()
                .id("MOD_TECHNICAL_ANALYSIS")
                .title("Analyse Technique & Stratégies Quantitatives")
                .description("Explorez les indicateurs multi-régimes (EMA, RSI, MACD, Bollinger, ATR) et maîtrisez l'audit scientifique par backtesting.")
                .category("QUANTITATIVE")
                .level("INTERMEDIATE")
                .icon("BarChart3")
                .durationMinutes(54)
                .lessonsCount(2)
                .quizId("QUIZ_TECHNICAL")
                .certificationBadgeCode("BADGE_CHARTIST")
                .certificationTitle("Analyste Technique & Quant")
                .rewardPreviewSummary("Pack recommandé : +$10 000 Cash · +500 XP · Lauréat Quant · Accès Desk Quant")
                .lessons(List.of(l1, l2))
                .build();
    }

    // =========================================================================
    // MODULE 3 : MARCHÉS MULTI-ACTIFS (FOREX • OBLIGATIONS • COMMODITIES)
    // =========================================================================

    private static LearningModuleDto buildModule3MultiAsset() {
        LearningLessonDto l1 = LearningLessonDto.builder()
                .id("LES_FOREX_PIPS")
                .moduleId("MOD_MULTI_ASSET")
                .orderIndex(1)
                .title("Le Marché des Devises (Forex), Calcul des Pips, Lots & Carry Trade")
                .durationMinutes(25)
                .summary("Dominez le marché interbancaire de 7 500 Md$/jour : cotations de paires majeures, valeur exacte du pip en lots standards/mini/micro, parité des taux d'intérêt (CIP) et gestion de marge.")
                .videoId("jApEtV_aKtw")
                .videoTitle("Comprendre les Lots en Trading Forex : Pips, Types de Contrats & Exemples Concrets")
                .videoChannel("Rique Trading & Bourse")
                .videoLanguage("FR")
                .videoUrl("https://www.youtube.com/watch?v=jApEtV_aKtw")
                .videoEmbedUrl("https://www.youtube.com/embed/jApEtV_aKtw")
                .contentMarkdown("""
# Microstructure du Marché Forex & Ingénierie des Devises

Le marché des changes (*Foreign Exchange* ou FX) est le marché le plus vaste et le plus liquide de la planète (plus de **7 500 milliards de dollars** échangés quotidiennement selon la BRI). Contrairement aux actions cotées sur une bourse centrale, le Forex est un **marché décentralisé de gré à gré (OTC)** fonctionnant 24h/24 du dimanche 23h au vendredi 23h (CET) au fil des sessions de **Sydney, Tokyo, Londres et New York**.

## 1. Convention de Cotation des Paires de Devises
Une devise ne s'évalue jamais dans l'absolu, mais relativement à une autre sous forme de paire `BASE/QUOTE` :
- **EUR/USD = 1,0850** : 1 Euro (devise de base) coûte 1,0850 Dollar US (devise de cotation).
  - Acheter EUR/USD = acheter EUR et vendre simultanément USD.
  - Vendre EUR/USD = vendre EUR et acheter simultanément USD.
- **Typologie des paires** :
  - *Majeures* : incluent le USD (EUR/USD, USD/JPY, GBP/USD, USD/CHF) — spreads les plus serrés (0,1 à 1 pip).
  - *Mineures / Crosses* : excluent le USD (EUR/GBP, EUR/JPY, GBP/JPY).
  - *Exotiques* : devise majeure contre devise émergente (USD/TRY, EUR/ZAR) — spreads élevés et fort risque de dévaluation.

## 2. Pips, Pipettes et Taille des Contrats (Lots)
- **Pip (*Percentage in Point*)** :
  - Convention standard : **4ème décimale ($0,0001$)** pour EUR/USD, GBP/USD, AUD/USD.
  - Exception Yen japonais : **2ème décimale ($0,01$)** pour USD/JPY, EUR/JPY.
  - La décimale suivante (5ème ou 3ème) est appelée **Pipette** (1/10ème de pip).
- **Standardisation des Lots** :
  - **Lot Standard** = $100\\,000$ unités de devise de base ($1\\text{ pip EUR/USD} = 10\\text{ USD}$).
  - **Mini-Lot (0,10)** = $10\\,000$ unités ($1\\text{ pip EUR/USD} = 1\\text{ USD}$).
  - **Micro-Lot (0,01)** = $1\\,000$ unités ($1\\text{ pip EUR/USD} = 0,10\\text{ USD}$).
- **Formule universelle de la valeur d'un pip (exprimée en devise de base ou convertie en USD)** :
$$\\text{Valeur du Pip (en Quote)} = \\text{Taille du Contrat} \\times \\text{Taille d'un Pip}$$
Si le compte est libellé en USD et que USD est la devise de base (ex : USD/JPY), il faut diviser par le cours Spot :
$$\\text{Valeur du Pip (en USD)} = \\frac{\\text{Taille du Contrat} \\times 0,01}{\\text{Cours USD/JPY}}$$

## 3. Moteurs Macroéconomiques, Parité des Taux & Carry Trade
Les taux de change réagissent avant tout aux **différentiels de taux d'intérêt réels** fixés par les banques centrales (Fed, BCE, BoJ, BoE) :
- **Parité Couverte des Taux d'Intérêt (CIP)** : fixe mathématiquement le cours à terme (*Forward*) pour éliminer l'arbitrage sans risque :
$$F = S \\times \\frac{1 + r_{\\text{quote}} \\cdot \\frac{t}{360}}{1 + r_{\\text{base}} \\cdot \\frac{t}{360}}$$
- **Carry Trade** : stratégie institutionnelle consistant à emprunter une devise à taux faible (historiquement le JPY ou le CHF) pour investir dans une devise à taux élevé (USD, MXN, AUD). Le profit provient du **Swap / Rollover quotidien** positif, mais la stratégie est vulnérable à un brusque débouclage (*Carry Unwind*) lors des crises de risque.

## 4. Effet de Levier, Marge Requise & Appel de Marge (*Margin Call*)
Sur le Forex, les variations quotidiennes étant modestes (0,5% à 1,2%), les courtiers proposent un effet de levier (ex : 1:30 en Europe ESMA pour particuliers, jusqu'à 1:100 institutionnel).
- **Attention absolue** : le levier amplifie les gains mais **accélère exponentiellement la ruine**. À levier 30:1, un mouvement défavorable de seulement −3,33% efface 100% de la marge engagée !
- **Discipline de marge** : ne jamais calculer sa taille par le levier disponible, mais par la distance du Stop-Loss en pips.
""")
                .caseStudy("""
ÉTUDE DE CAS CHIFFRÉE — Dimensionnement de position & PnL sur EUR/USD et USD/JPY :
Compte de trading = 100 000 USD | Risque maximal autorisé par trade = 1% = 1 000 USD.

1) Trade A — Achat EUR/USD à 1,0850 | Stop-Loss = 1,0800 (50 pips) | Take-Profit = 1,0975 (125 pips) :
   • Valeur de 1 pip pour 1 lot standard (100 000 €) = 100 000 × 0,0001 = 10,00 USD.
   • Risque pour 1 lot sur 50 pips = 50 × 10 = 500 USD.
   • Nombre de lots autorisés pour risquer exactement 1 000 USD = 1 000 / 500 = 2,00 lots standards (200 000 €).
   • Si le Take-Profit (+125 pips) est atteint : PnL = 125 pips × 2 lots × 10 USD = +2 500,00 USD (R:R = 2,5:1).

2) Trade B — Vente USD/JPY à 150,00 avec 1 lot standard (100 000 USD) jusqu'à 148,50 (+150 pips) :
   • Valeur d'1 pip en JPY = 100 000 × 0,01 = 1 000 JPY.
   • Conversion en USD au cours de sortie (148,50) : 1 000 / 148,50 = 6,734 USD/pip.
   • Profit réalisé = 150 pips × 6,734 USD = +1 010,10 USD (hors coût de rollover/swap).

3) Calcul du taux Forward EUR/USD à 1 an (Spot S = 1,0850, taux USD = 4,75%, taux EUR = 3,25%) :
   • F = 1,0850 × (1 + 0,0475) / (1 + 0,0325) = 1,0850 × 1,014528 = 1,1008 (+158 points de swap forward).
""")
                .keyFormulas(List.of(
                        "Valeur d'un Pip (Quote = USD) = Taille_Contrat × 0,0001 | 1 lot standard (100k) = 10 USD/pip",
                        "Valeur d'un Pip USD/JPY (en USD) = (Taille_Contrat × 0,01) / Cours_Spot | Exception Yen à la 2ème décimale",
                        "Taille en Lots = (Capital × Risque_%) / (Distance_Stop_Pips × Valeur_Pip_par_Lot)",
                        "Cours Forward (Parité Couverte) : F = S × (1 + r_quote × t/360) / (1 + r_base × t/360)"
                ))
                .glossaryTerms(List.of(
                        "Pip (Percentage in Point) : Plus petite unité standard de variation d'une paire de devises (0,0001 ou 0,01 pour les paires JPY).",
                        "Lot Standard / Mini / Micro : Tailles standardisées de contrat valant respectivement 100 000, 10 000 et 1 000 unités de devise de base.",
                        "Carry Trade : Stratégie visant à capter le différentiel de taux d'intérêt positif entre une devise rémunératrice et une devise de financement.",
                        "Rollover / Swap : Crédit ou débit quotidien d'intérêts appliqué aux positions Forex conservées au-delà de 23h00 CET.",
                        "Marché OTC (Over-The-Counter) : Marché décentralisé interbancaire sans chambre de cotation unique."
                ))
                .practicalChecklist(List.of(
                        "Identifier le calendrier des banques centrales (Fed FOMC, BCE, BoJ) avant de garder une position Forex ouverte.",
                        "Calculer systématiquement la valeur du pip dans la devise du compte avant d'entrer en position.",
                        "Limiter l'effet de levier effectif global du portefeuille sous 5:1 pour éviter tout appel de marge.",
                        "Surveiller les corrélations croisées (ex : EUR/USD et GBP/USD sont fortement corrélés positivement ; ne pas doubler involontairement le risque USD)."
                ))
                .keyTakeaways(List.of(
                        "Le Forex est un marché OTC mondial ouvert 24h/5j animé par les flux interbancaires et les banques centrales.",
                        "1 pip correspond à la 4ème décimale sur les paires majeures (10 USD par lot standard sur EUR/USD) et à la 2ème décimale sur les paires JPY.",
                        "Les différentiels de taux d'intérêt dictent les taux Forward (parité couverte) et les flux de Carry Trade.",
                        "Le dimensionnement rigoureux en lots selon la distance du Stop-Loss prime toujours sur le levier maximal offert."
                ))
                .build();

        LearningLessonDto l2 = LearningLessonDto.builder()
                .id("LES_BONDS_COMMODITIES")
                .moduleId("MOD_MULTI_ASSET")
                .orderIndex(2)
                .title("Obligations Souveraines (Pricing, YTM, Duration, Convexité) & Matières Premières")
                .durationMinutes(28)
                .summary("Maîtrisez la mécanique mathématique des taux fixes (actualisation, sensibilité par Duration Modifiée et Convexité, courbe des taux) et le rôle macroéconomique de l'Or et du Pétrole.")
                .videoId("0ybBmzhwaDI")
                .videoTitle("Comprendre les obligations en 6 min ! Tout ce qu'il faut savoir")
                .videoChannel("basefinance")
                .videoLanguage("FR")
                .videoUrl("https://www.youtube.com/watch?v=0ybBmzhwaDI")
                .videoEmbedUrl("https://www.youtube.com/embed/0ybBmzhwaDI")
                .contentMarkdown("""
# Ingénierie Obligataire & Matières Premières dans l'Allocation Multi-Actifs

Les marchés obligataires (*Fixed Income*) représentent plus de 135 000 milliards de dollars d'encours mondial — davantage que la totalité des bourses d'actions réunies. Ils constituent le socle de valorisation de tous les autres actifs financiers via le taux sans risque.

## 1. Valorisation d'une Obligation & Yield to Maturity (YTM)
Une obligation est un titre de créance offrant une série de coupons fixes $C$ et le remboursement du nominal (*Pair* $F$, souvent 1 000 USD) à l'échéance $N$. Son prix théorique est la somme actualisée de ses flux futurs au taux de rendement actuariel **YTM ($y$)** :
$$P = \\sum_{t=1}^{N} \\frac{C}{(1 + y)^t} + \\frac{F}{(1 + y)^N}$$
- **Loi fondamentale des obligations** : le prix $P$ et le taux de marché $y$ évoluent **toujours en sens inverse**.
  - Si taux de marché $y >$ taux du coupon → l'obligation cote **sous le pair** (*Discount*).
  - Si taux de marché $y <$ taux du coupon → l'obligation cote **au-dessus du pair** (*Premium*).

## 2. Duration de Macaulay, Duration Modifiée & Convexité
Comment quantifier l'impact exact d'une hausse de +100 bps (+1%) des taux de la Fed sur un ETF obligataire comme **TLT** (US Treasury 20+ ans) ?
- **Duration de Macaulay ($D_{\\text{Mac}}$)** : durée moyenne pondérée (en années) de récupération des flux actualisés.
- **Duration Modifiée ($D_{\\text{mod}}$)** : sensibilité linéaire de premier ordre du prix au taux :
$$D_{\\text{mod}} = \\frac{D_{\\text{Mac}}}{1 + y/k} \\qquad ; \\qquad \\frac{\\Delta P}{P} \\approx -D_{\\text{mod}} \\cdot \\Delta y + \\frac{1}{2} \\cdot \\text{Convexité} \\cdot (\\Delta y)^2$$
- **Pourquoi la Convexité est précieuse** : pour les grands chocs de taux ($\\Delta y = \\pm 200\\text{ bps}$), la relation prix/taux est courbe (convexe). Une convexité positive signifie que l'obligation **gagne plus** lorsque les taux baissent qu'elle ne **perd** lorsque les taux montent d'une amplitude identique !

## 3. Courbe des Taux (*Yield Curve*) & Signal de Récession
La courbe des taux trace le YTM des obligations d'État (US Treasuries) du 3 mois au 30 ans :
- **Courbe normale (pentue)** : taux 10 ans > taux 2 ans → croissance économique attendue et prime de terme positive.
- **Courbe inversée (10Y − 2Y < 0)** : les investisseurs anticipent un ralentissement sévère et de futures baisses de taux de la banque centrale. Historiquement, l'inversion 10Y-2Y a précédé chaque récession américaine depuis 1970.
- **Spread de Crédit** : écart de rendement entre une obligation corporate (*Investment Grade* ou *High Yield*) et une obligation souveraine sans risque de même maturité. Son écartement signale un stress de crédit systémique.

## 4. Matières Premières (*Commodities*) : Or, Pétrole, Contango & Backwardation
- **Or (GLD / XAU)** : actif monétaire réel sans risque de défaut. Son principal moteur fondamental est le **taux d'intérêt réel** ($r_{\\text{réel}} = r_{\\text{nominal}} - \\text{inflation}$). Lorsque les taux réels chutent ou que le risque géopolitique grimpe, l'or surperforme et protège le portefeuille.
- **Pétrole Brut (WTI / Brent / USO)** : moteur énergétique de l'économie mondiale, piloté par l'offre OPEP+, les stocks stratégiques US et la demande industrielle chinoise/américaine.
- **Structure à terme des Futures** :
  - **Contango** : prix futur > prix spot (coûts de stockage élevés → crée un coût de roulement négatif sur les ETF commodities comme USO).
  - **Backwardation** : prix futur < prix spot (pénurie physique immédiate → génère un rendement de roulement positif, *roll yield*).
""")
                .caseStudy("""
ÉTUDE DE CAS CHIFFRÉE — Choc de Taux (+150 bps) sur 2 Portefeuilles Obligataires + Couverture Or :
Supposons que la Fed relève brutalement les taux longs de Δy = +1,50% (+0,015) :

1) Obligation A — Court Terme (BND / US 3Y) : Prix = 100 $, D_mod = 2,8 ans, Convexité = 10.
   • Effet Duration : −2,8 × (+0,015) = −4,20%.
   • Effet Convexité : +0,5 × 10 × (0,015)² = +0,11%.
   • Variation nette estimée : −4,09% → Nouveau prix ≈ 95,91 $.

2) Obligation B — Long Terme (TLT / US 20Y+) : Prix = 100 $, D_mod = 16,5 ans, Convexité = 340.
   • Effet Duration : −16,5 × (+0,015) = −24,75%.
   • Effet Convexité : +0,5 × 340 × (0,015)² = +3,83%.
   • Variation nette estimée : −20,92% → Nouveau prix ≈ 79,08 $.

3) Impact de la diversification Multi-Actifs en choc inflationniste (Portefeuille 60% Actions / 25% TLT / 15% Or GLD) :
   • Si l'inflation fait reculer Actions (−12%) et Obligations longues (−20,9%), mais fait progresser l'Or (+18%) :
   • Perte sans Or (70/30) = −14,67% vs Perte avec poche Or 15% = −9,73% → Réduction du Drawdown de près de 500 bps !
""")
                .keyFormulas(List.of(
                        "Prix Obligataire : P = Σ [C / (1 + y)^t] + F / (1 + y)^N | C : coupon, F : nominal, y : YTM, N : maturité",
                        "Sensibilité Taux (avec Convexité) : ΔP / P ≈ -D_mod × Δy + 0,5 × Convexité × (Δy)²",
                        "Duration Modifiée : D_mod = D_Macaulay / (1 + y/k) | k : fréquence annuelle des coupons (1 ou 2)",
                        "Taux Réel (Équation de Fisher) : r_réel ≈ r_nominal - Inflation_anticipée | Déterminant clé de l'Or"
                ))
                .glossaryTerms(List.of(
                        "YTM (Yield to Maturity) : Taux de rendement actuariel interne d'une obligation conservée jusqu'à son remboursement final.",
                        "Duration Modifiée : Variation approximative en pourcentage du cours d'une obligation pour une hausse de 1% (100 bps) des taux.",
                        "Convexité : Courbure de la relation prix/rendement qui amplifie les gains en baisse de taux et amortit les pertes en hausse de taux.",
                        "Contango / Backwardation : Configuration de la courbe des contrats Futures matières premières au-dessus (Contango) ou au-dessous (Backwardation) du prix Spot.",
                        "Spread de Crédit : Prime de rendement exigée au-dessus du taux souverain sans risque pour rémunérer le risque de défaut d'un émetteur."
                ))
                .practicalChecklist(List.of(
                        "Vérifier la duration de vos positions obligataires (TLT vs BND) avant les réunions de politique monétaire.",
                        "Intégrer 10% à 15% d'actifs réels (Or GLD) dans le Structureur Anti-Pertes pour couvrir les régimes stagflationnistes.",
                        "Comparer les taux 2 ans et 10 ans pour détecter une inversion ou une repentification de la courbe des taux.",
                        "Surveiller les coûts de Contango avant de conserver long terme un ETF pétrole (USO) plutôt qu'une valeur énergétique."
                ))
                .keyTakeaways(List.of(
                        "Le prix d'une obligation évolue toujours en sens inverse des taux d'intérêt du marché.",
                        "Plus la maturité est longue et le coupon faible, plus la Duration est élevée et la sensibilité aux taux importante.",
                        "La convexité corrige l'approximation linéaire de la duration lors de grands mouvements de taux.",
                        "L'Or protège contre la baisse des taux réels et les crises systémiques, offrant une décorrélation vitale en portefeuille multi-actifs."
                ))
                .build();

        return LearningModuleDto.builder()
                .id("MOD_MULTI_ASSET")
                .title("Marchés Multi-Actifs (Forex • Obligations • Commodities)")
                .description("Explorez les devises interbancaires, le calcul des pips, la duration obligataire, l'or refuge et les matières premières.")
                .category("MULTI_ASSET")
                .level("INTERMEDIATE")
                .icon("Globe")
                .durationMinutes(53)
                .lessonsCount(2)
                .quizId("QUIZ_MULTI_ASSET")
                .certificationBadgeCode("BADGE_MULTI_ASSET")
                .certificationTitle("Stratège Multi-Actifs")
                .rewardPreviewSummary("Pack recommandé : +$10 000 Cash · +500 XP · Stratège Multi-Actifs · Pass Prop-Desk")
                .lessons(List.of(l1, l2))
                .build();
    }

    // =========================================================================
    // MODULE 4 : ANALYSE FONDAMENTALE & ÉTATS FINANCIERS SEC
    // =========================================================================

    private static LearningModuleDto buildModule4Fundamental() {
        LearningLessonDto l1 = LearningLessonDto.builder()
                .id("LES_FINANCIAL_STATEMENTS")
                .moduleId("MOD_FUNDAMENTAL")
                .orderIndex(1)
                .title("Décryptage des États Financiers SEC (10-K/10-Q) : Bilan, Résultat & Free Cash Flow")
                .durationMinutes(28)
                .summary("Apprenez à auditer une société cotée comme un analyste CFA : lecture des dépôts SEC EDGAR, cascade des marges, équilibre bilanciel, qualité des bénéfices et Free Cash Flow.")
                .videoId("LnEYUaDHGcg")
                .videoTitle("Les états financiers : Bilan comptable, Compte de résultat & Flux de trésorerie")
                .videoChannel("Infinity Study")
                .videoLanguage("FR")
                .videoUrl("https://www.youtube.com/watch?v=LnEYUaDHGcg")
                .videoEmbedUrl("https://www.youtube.com/embed/LnEYUaDHGcg")
                .contentMarkdown("""
# Anatomie des États Financiers Institutionnels & Dépôts SEC EDGAR

Toute valorisation boursière rigoureuse repose sur les documents réglementaires audités déposés auprès de la **SEC (Securities and Exchange Commission)** : le **Form 10-K** (rapport annuel complet audité), le **Form 10-Q** (rapport trimestriel) et le **Form 8-K** (événement majeur immédiat : fusion, changement de PDG, avertissement sur résultats). Les trois états financiers forment un **système comptable intégré à partie double**.

## 1. Le Compte de Résultat (*Income Statement*) : Cascade de Création de Valeur
Il mesure le flux de performance économique sur une période (trimestre ou année fiscale) selon la comptabilité d'engagement (*Accrual Accounting*) :
1. **Chiffre d'Affaires (*Revenue*)** : ventes reconnues sur la période.
2. **Marge Brute (*Gross Profit*)** = $\\text{Revenue} - \\text{COGS}$ (coût des ventes). Une marge brute supérieure à 50%-70% (Logiciels, Luxe, Semi-conducteurs) témoigne d'un fort pouvoir de fixation des prix (*Pricing Power*).
3. **EBITDA & Résultat d'Exploitation (*EBIT / Operating Income*)** : après déduction des dépenses opérationnelles (**R&D** et **SG&A**). L'EBIT mesure la rentabilité pure du métier, indépendamment de la dette et de la fiscalité.
4. **Résultat Net (*Net Income*) & EPS Dilué** : ce qui revient aux actionnaires après charges d'intérêts et impôts :
$$\\text{EPS Dilué} = \\frac{\\text{Résultat Net} - \\text{Dividendes Privilégiés}}{\\text{Actions Moyennes Diluées (incluant Stock-Options)}}$$

## 2. Le Bilan Comptable (*Balance Sheet*) : Photographie Patrimoniale
Contrairement au compte de résultat (un film), le bilan est une photographie à la date de clôture respectant l'identité fondamentale :
$$\\text{Actifs} = \\text{Passifs (Dettes)} + \\text{Capitaux Propres (Shareholders' Equity)}$$
- **Actifs Courants vs Non Courants** : Trésorerie & placements liquides, créances clients, stocks (court terme) ; Immobilisations corporelles (PP&E) et **Goodwill** (survaleur d'acquisitions — à surveiller contre les dépréciations massives !).
- **Dette Nette (*Net Debt*)** : indicateur clé de solvabilité réelle :
$$\\text{Dette Nette} = \\text{Dette Financière Totale (CT + LT)} - \\text{Trésorerie & Équivalents}$$
Une société avec une dette nette négative (ex : Apple, Alphabet) dispose d'un trésor de guerre net (*Net Cash*).

## 3. Le Tableau des Flux de Trésorerie (*Cash Flow Statement*) : Le Détecteur de Vérité
Le résultat net comptable peut être embelli légalement (amortissements allongés, revenus comptabilisés avant encaissement). Le Cash Flow Statement révèle l'argent **réellement entré ou sorti du compte bancaire**, structuré en 3 blocs :
- **CFO (*Cash Flow from Operations*)** : cash généré par le cœur de métier.
- **CFI (*Cash Flow from Investing*)** : dépenses d'investissement productif (**CapEx**), acquisitions.
- **CFF (*Cash Flow from Financing*)** : émissions/remboursements de dette, dividendes et rachats d'actions (*Share Buybacks*).

L'indicateur suprême des analystes fondamentaux est le **Free Cash Flow (FCF)** :
$$\\text{FCF} = \\text{CFO} - \\text{CapEx}$$
- **Test de Qualité des Bénéfices (*Cash Conversion Ratio*)** : $\\frac{\\text{FCF}}{\\text{Résultat Net}}$. Si ce ratio est durablement inférieur à 0,70 alors que le bénéfice affiché grimpe, méfiance : l'entreprise consomme du cash en stocks ou créances impayées !

## 4. Red Flags Comptables à Repérer dans un Form 10-K
- Créances clients (*Accounts Receivable*) croissant deux fois plus vite que le chiffre d'affaires (ventes forcées à crédit).
- Écart récurrent énorme entre « Résultat Ajusté Non-GAAP » et « Résultat GAAP » dû à une rémunération massive en actions (*Stock-Based Compensation*).
- FCF négatif financé uniquement par de nouvelles dettes ou dilutions d'actions.
""")
                .caseStudy("""
ÉTUDE DE CAS CHIFFRÉE — Audit Form 10-K d'une Mega-Cap Technologique (Données annuelles en Md$) :
• Chiffre d'affaires = 385,0 Md$ | Coût des ventes (COGS) = 210,0 Md$ | OpEx (R&D + SG&A) = 55,0 Md$
• Résultat Net = 97,0 Md$ | Actions diluées = 15,4 milliards
• CFO = 114,0 Md$ | CapEx = 11,0 Md$ | Trésorerie & titres liquides = 65,0 Md$ | Dette totale = 105,0 Md$

1) Cascade des Marges :
   • Marge Brute = (385 − 210) / 385 = 175 / 385 = 45,45% (très solide).
   • Marge Opérationnelle (EBIT) = (175 − 55) / 385 = 120 / 385 = 31,17%.
   • Marge Nette = 97 / 385 = 25,19% | EPS Dilué = 97,0 / 15,4 = 6,30 $/action.

2) Audit du Cash-Flow & Qualité des Bénéfices :
   • Free Cash Flow = CFO − CapEx = 114,0 − 11,0 = 103,0 Md$.
   • Ratio de Conversion Cash = FCF / Résultat Net = 103,0 / 97,0 = 106,2% → Qualité exceptionnelle (> 100%).

3) Solidité Bilancielle :
   • Dette Nette = 105,0 − 65,0 = 40,0 Md$.
   • Ratio Dette Nette / EBIT = 40,0 / 120,0 = 0,33x → Remboursable en seulement 4 mois de bénéfice opérationnel !
""")
                .keyFormulas(List.of(
                        "Équation Bilancielle : Actifs = Passifs + Capitaux Propres | Équilibre comptable permanent",
                        "Free Cash Flow (FCF) = Cash Flow Opérationnel (CFO) - Dépenses d'Investissement (CapEx)",
                        "Marge Opérationnelle = EBIT / Chiffre d'Affaires ; Cash Conversion = FCF / Résultat Net",
                        "Dette Nette = Dette Financière Totale - Trésorerie & Équivalents de Trésorerie"
                ))
                .glossaryTerms(List.of(
                        "Form 10-K / 10-Q : Rapports financiers annuels (audités) et trimestriels déposés obligatoirement par les sociétés américaines cotées auprès de la SEC.",
                        "EBITDA : Excédent Brut d'Exploitation avant intérêts, impôts, dépréciations et amortissements.",
                        "CapEx (Capital Expenditures) : Investissements en immobilisations corporelles (usines, serveurs, équipements) nécessaires pour maintenir ou croître l'activité.",
                        "Free Cash Flow (FCF) : Flux de trésorerie réellement disponible pour rémunérer les actionnaires (dividendes, rachats) ou désendetter la société.",
                        "Goodwill : Écart d'acquisition inscrit à l'actif lorsqu'une société rachète une cible au-dessus de sa valeur comptable nette."
                ))
                .practicalChecklist(List.of(
                        "Ouvrir le module Analyse Fondamentale SEC sur MarketSim pour inspecter le 10-K réel d'une action avant d'investir.",
                        "Vérifier systématiquement que le Free Cash Flow est positif et proche ou supérieur au Résultat Net.",
                        "Analyser la tendance sur 3 à 5 ans des marges brutes et opérationnelles (expansion ou érosion ?).",
                        "Contrôler le levier financier (Dette Nette / EBITDA < 2,5x hors banques et utilities)."
                ))
                .keyTakeaways(List.of(
                        "Le Form 10-K est la source primaire auditée la plus fiable pour analyser une entreprise cotée américaine.",
                        "Les trois états financiers (Résultat, Bilan, Cash-Flow) sont indissociables pour diagnostiquer la santé réelle d'une société.",
                        "Le Free Cash Flow (CFO − CapEx) mesure la génération réelle de liquidités, bien plus difficile à manipuler que le bénéfice comptable.",
                        "Un ratio de conversion cash durablement faible par rapport au résultat net constitue un signal d'alerte comptable majeur."
                ))
                .build();

        LearningLessonDto l2 = LearningLessonDto.builder()
                .id("LES_VALUATION_RATIOS")
                .moduleId("MOD_FUNDAMENTAL")
                .orderIndex(2)
                .title("Multiples de Valorisation, Décomposition DuPont (ROE/ROIC) & Modèle DCF")
                .durationMinutes(26)
                .summary("Déterminez si une action est sous-évaluée ou surévaluée : P/E, PEG, EV/EBITDA, décomposition DuPont du ROE, création de valeur (ROIC vs WACC) et valorisation intrinsèque par DCF.")
                .videoId("0TUNR8u9xfo")
                .videoTitle("Les ratios financiers : la rentabilité (ROE, marges & valorisation)")
                .videoChannel("Zonebourse")
                .videoLanguage("FR")
                .videoUrl("https://www.youtube.com/watch?v=0TUNR8u9xfo")
                .videoEmbedUrl("https://www.youtube.com/embed/0TUNR8u9xfo")
                .contentMarkdown("""
# Multiples Boursiers, Rentabilité du Capital & Valorisation Intrinsèque

Acheter une entreprise extraordinaire à un prix excessif reste un mauvais investissement. L'analyste fondamental croise deux approches complémentaires : **la valorisation relative (multiples comparables)** et **la valorisation intrinsèque (actualisation des flux futurs, DCF)**.

## 1. Valorisation Relative : P/E, PEG, P/B et EV/EBITDA
- **P/E (*Price-to-Earnings* ou PER)** : nombre d'années de bénéfices payées par le marché :
$$\\text{P/E} = \\frac{\\text{Cours de l'Action}}{\\text{EPS}} = \\frac{\\text{Capitalisation Boursière}}{\\text{Résultat Net}}$$
  - *Piège du Value Trap* : un P/E de 6x peut sembler bon marché, mais si les bénéfices s'effondrent de 60% l'an prochain, le titre est en réalité très cher.
- **Ratio PEG (*Price / Earnings-to-Growth*)** : ajuste le P/E par la croissance annuelle attendue des bénéfices ($g$ en %) :
$$\\text{PEG} = \\frac{\\text{P/E}}{g_{\\text{EPS}}(\\%)}$$
Un $\\text{PEG} < 1,0$ indique souvent une croissance payée à prix raisonnable (*GARP*).
- **EV/EBITDA (*Enterprise Value / EBITDA*)** : multiple privilégié en fusions-acquisitions (M&A) car il neutralise la structure d'endettement :
$$\\text{EV} = \\text{Capitalisation Boursière} + \\text{Dette Totale} - \\text{Trésorerie}$$

## 2. Rentabilité Économique : Décomposition DuPont du ROE & ROIC
Le **ROE (*Return on Equity*)** mesure la rentabilité des capitaux propres. La **décomposition DuPont** révèle l'origine exacte d'un ROE élevé :
$$\\text{ROE} = \\underbrace{\\frac{\\text{Résultat Net}}{\\text{Chiffre d'Affaires}}}_{\\text{Marge Nette}} \\times \\underbrace{\\frac{\\text{Chiffre d'Affaires}}{\\text{Actifs Totaux}}}_{\\text{Rotation des Actifs}} \\times \\underbrace{\\frac{\\text{Actifs Totaux}}{\\text{Capitaux Propres}}}_{\\text{Levier Financier}}$$
- **Point critique** : deux sociétés peuvent afficher 25% de ROE, l'une grâce à une marge exceptionnelle (avantage concurrentiel durable, *Economic Moat*), l'autre uniquement grâce à un endettement dangereux (levier excessif) !
- **ROIC (*Return on Invested Capital*) vs WACC** : une entreprise **crée de la richesse** à chaque dollar réinvesti uniquement si $\\text{ROIC} > \\text{WACC}$ (Coût Moyen Pondéré du Capital). Si $\\text{ROIC} < \\text{WACC}$, sa croissance détruit paradoxalement de la valeur actionnariale.

## 3. Valorisation Intrinsèque : Modèle DCF (*Discounted Cash Flow*)
La valeur intrinsèque d'une société est la somme actualisée au **WACC** de tous ses Free Cash Flows futurs plus sa **Valeur Terminale ($TV$)** (formule de Gordon-Shapiro) :
$$V_0 = \\sum_{t=1}^{T} \\frac{\\text{FCF}_t}{(1 + \\text{WACC})^t} + \\frac{\\text{TV}_T}{(1 + \\text{WACC})^T} \\qquad \\text{avec} \\quad \\text{TV}_T = \\frac{\\text{FCF}_T (1 + g_{\\infty})}{\\text{WACC} - g_{\\infty}}$$
- **Marge de Sécurité (Benjamin Graham / Warren Buffett)** : les hypothèses de WACC et de croissance perpétuelle ($g_\\infty \\approx 2\\% - 3\\%$) étant sensibles, les investisseurs disciplinés n'achètent que si le cours de marché offre une décote d'au moins 20% à 30% sous la valeur intrinsèque calculée.

## 4. Solidité Financière & Ratios de Liquidité
- **Current Ratio** = $\\frac{\\text{Actifs Courants}}{\\text{Passifs Courants}}$ (cible saine $> 1,2\\text{x}$).
- **Debt-to-Equity** = $\\frac{\\text{Dette Totale}}{\\text{Capitaux Propres}}$ (vigilance au-delà de $2,0\\text{x}$ hors secteur financier).
- **Couverture des Intérêts (*Interest Coverage*)** = $\\frac{\\text{EBIT}}{\\text{Charges d'Intérêts}}$ (cible de sécurité $> 5\\text{x}$).
""")
                .caseStudy("""
ÉTUDE DE CAS CHIFFRÉE — Comparaison Valorisation & Mini-DCF sur une Valeur de Qualité :
Société AlphaTech : Cours = 180,00 $ | Actions = 100M (Market Cap = 18,0 Md$) | Dette = 3,0 Md$ | Cash = 1,0 Md$
• EPS = 7,50 $ | Croissance EPS attendue = 18%/an | EBITDA = 1,40 Md$ | FCF actuel = 0,90 Md$
• Marge Nette = 20% | Rotation Actifs = 0,85x | Levier (Actifs/Equity) = 1,60x

1) Multiples de Valorisation :
   • P/E = 180 / 7,50 = 24,0x | PEG = 24,0 / 18 = 1,33 (raisonnable pour une croissance de 18%).
   • Enterprise Value (EV) = 18,0 + 3,0 − 1,0 = 20,0 Md$ → EV/EBITDA = 20,0 / 1,40 = 14,29x.

2) Audit DuPont du ROE :
   • ROE = 20% × 0,85 × 1,60 = 27,2% → Très élevé grâce à la marge nette (20%) avec un levier modéré (1,60x).

3) Estimation Rapide DCF (WACC = 9,0%, croissance FCF = +12%/an sur 5 ans, puis g_∞ = 3,0%) :
   • FCF projetés (Md$) : Année 1 = 1,01 | A2 = 1,13 | A3 = 1,26 | A4 = 1,42 | A5 = 1,59.
   • Valeur actuelle des 5 flux @ 9% ≈ 4,88 Md$.
   • Valeur Terminale à t=5 : TV = 1,59 × 1,03 / (0,09 − 0,03) = 27,30 Md$ → Actualisée à t=0 : 27,30 / (1,09)^5 = 17,74 Md$.
   • Enterprise Value Intrinsèque = 4,88 + 17,74 = 22,62 Md$ → Valeur Equity = 22,62 − 2,00 (Dette Nette) = 20,62 Md$.
   • Valeur Intrinsèque / Action = 206,20 $ vs Cours actuel 180,00 $ → Décote (Marge de Sécurité) de 12,7% !
""")
                .keyFormulas(List.of(
                        "P/E = Cours / EPS ; PEG = (P/E) / Croissance_EPS_% | Valorisation relative ajustée de la croissance",
                        "EV = Market Cap + Dette Totale - Trésorerie ; EV/EBITDA | Multiple neutre à la structure de dette",
                        "ROE (DuPont) = Marge_Nette × Rotation_Actifs × Levier_Financier | Identifie la source réelle de la rentabilité",
                        "Valeur Terminale DCF (Gordon) : TV = FCF_T × (1 + g) / (WACC - g) | Avec WACC > g impérativement"
                ))
                .glossaryTerms(List.of(
                        "Value Trap : Titre affichant un multiple P/E apparemment faible mais dont les bénéfices sont en déclin structurel.",
                        "Enterprise Value (EV) : Coût théorique d'acquisition intégrale d'une entreprise, dette incluse et trésorerie déduite.",
                        "ROIC (Return on Invested Capital) : Rentabilité générée sur l'ensemble du capital économique engagé (fonds propres + dette nette).",
                        "WACC (Weighted Average Cost of Capital) : Taux d'actualisation reflétant le coût moyen pondéré des fonds propres et de la dette après impôt.",
                        "Marge de Sécurité : Décote entre le cours boursier payé et la valeur intrinsèque estimée pour absorber les erreurs de prévision."
                ))
                .practicalChecklist(List.of(
                        "Toujours comparer le P/E et l'EV/EBITDA d'un titre à la médiane de son propre secteur (Tech ≠ Banques ≠ Énergie).",
                        "Décomposer le ROE via DuPont pour vérifier qu'il ne repose pas sur un endettement excessif.",
                        "Vérifier le Current Ratio (> 1,2x) et le Debt-to-Equity (< 2,0x) avant de classer une action en portefeuille cœur.",
                        "Tester la sensibilité du DCF en faisant varier le WACC de ±1% avant de conclure à une sous-évaluation."
                ))
                .keyTakeaways(List.of(
                        "Un P/E bas n'est attractif que si les bénéfices et les flux de trésorerie sont durables (éviter les Value Traps).",
                        "L'EV/EBITDA permet de comparer équitablement deux sociétés ayant des niveaux d'endettement différents.",
                        "Un ROE supérieur à 15-20% couplé à un levier maîtrisé signale un avantage concurrentiel durable (Economic Moat).",
                        "La création de valeur réelle exige que le retour sur capital investi (ROIC) dépasse durablement le coût du capital (WACC)."
                ))
                .build();

        return LearningModuleDto.builder()
                .id("MOD_FUNDAMENTAL")
                .title("Analyse Fondamentale & États Financiers SEC")
                .description("Apprenez à disséquer un bilan, un compte de résultat, le Free Cash Flow, la décomposition DuPont et la valorisation DCF.")
                .category("FUNDAMENTALS")
                .level("INTERMEDIATE")
                .icon("FileSpreadsheet")
                .durationMinutes(54)
                .lessonsCount(2)
                .quizId("QUIZ_FUNDAMENTAL")
                .certificationBadgeCode("BADGE_CFA_ANALYST")
                .certificationTitle("Analyste Financier Certifié")
                .rewardPreviewSummary("Pack recommandé : +$10 000 Cash · +550 XP · Mention Très Bien · Accès Recherche SEC")
                .lessons(List.of(l1, l2))
                .build();
    }

    // =========================================================================
    // MODULE 5 : GESTION DES RISQUES, STRESS TESTING & XAI
    // =========================================================================

    private static LearningModuleDto buildModule5RiskStress() {
        LearningLessonDto l1 = LearningLessonDto.builder()
                .id("LES_VAR_STRESS")
                .moduleId("MOD_RISK_STRESS")
                .orderIndex(1)
                .title("Value-at-Risk (VaR), Expected Shortfall (CVaR) & Stress Testing Bancaire Bâle III")
                .durationMinutes(30)
                .summary("Quantifiez les risques de queue extrêmes (VaR Paramétrique/Historique/Monte Carlo, CVaR 99%), auditez les ratios prudentiels Bâle III (CET1, LCR, NSFR) et calibrez des chocs macroéconomiques EBA.")
                .videoId("xRL0sWBiSTk")
                .videoTitle("VaR and Stress Tests — Financial Markets (Yale University)")
                .videoChannel("Coursera / Yale University")
                .videoLanguage("EN")
                .videoUrl("https://www.youtube.com/watch?v=xRL0sWBiSTk")
                .videoEmbedUrl("https://www.youtube.com/embed/xRL0sWBiSTk")
                .contentMarkdown("""
# Risques Extrêmes (VaR / CVaR) & Architecture Prudentielle Bâle III

En gestion des risques institutionnelle, survivre aux **événements de queue (*Tail Risks*)** — krachs de 1987, 2008, Covid 2020 ou choc obligataire 2022 — importe infiniment plus que maximiser les rendements par beau temps. La réglementation bancaire internationale (Comité de Bâle, EBA, Fed CCAR) associe mesures probabilistes et stress tests macroéconomiques sévères.

## 1. Value-at-Risk (VaR) : Les 3 Méthodes de Calcul
La $\\text{VaR}_{\\alpha, h}$ mesure la perte maximale qui ne sera dépassée qu'avec une probabilité $(1-\\alpha)$ sur un horizon $h$ :
$$\\text{VaR}_{\\alpha} = -\\inf \\{ x \\in \\mathbb{R} : P(R \\le x) \\ge 1 - \\alpha \\}$$
1. **VaR Paramétrique (Variance-Covariance)** : suppose des rendements gaussiens :
$$\\text{VaR}_{\\alpha, h} = V_0 \\cdot \\left( z_{\\alpha} \\cdot \\sigma_{\\text{jour}} \\cdot \\sqrt{h} - \\mu_{\\text{jour}} \\cdot h \\right)$$
avec $z_{95\\%} = 1,645$ et $z_{99\\%} = 2,326$. Rapide mais **dangereusement optimiste** car les rendements financiers ont des queues épaisses (*Fat Tails / Kurtosis élevé*).
2. **VaR Historique** : trie les 250 à 1 000 rendements journaliers réels passés et lit le quantile empirique (ex : la 5ème pire perte sur 500 jours donne la VaR 99%). Capture naturellement les asymétries et queues épaisses passées.
3. **VaR Monte Carlo** : simule 10 000+ trajectoires stochastiques corrélées (décomposition de Cholesky ou copules de Student) ; indispensable pour les portefeuilles incluant des options non linéaires.

## 2. De la VaR à l'Expected Shortfall (CVaR) — Cohérence du Risque
La VaR souffre de deux défauts mathématiques majeurs : elle est **aveugle à l'ampleur des pertes au-delà du seuil** et **n'est pas sous-additive** (la VaR d'un portefeuille diversifié peut paradoxalement dépasser la somme des VaR individuelles !).
Bâle III / FRTB a donc remplacé la VaR par l'**Expected Shortfall (ES / CVaR)**, espérance moyenne des pertes dans la pire queue :
$$\\text{CVaR}_{\\alpha} = \\mathbb{E}[L \\mid L \\ge \\text{VaR}_{\\alpha}]$$
C'est exactement l'algorithme **Min-CVaR 95%** intégré dans le *Structureur Anti-Pertes* de MarketSim.

## 3. Cadre Prudentiel Bancaire Bâle III (Solvabilité & Liquidité)
Après la faillite de Lehman Brothers en 2008, Bâle III impose quatre verrous quantitatifs sur chaque bilan bancaire :
- **Ratio CET1 (*Common Equity Tier 1*)** : fonds propres durs divisés par les Actifs Pondérés par les Risques (**RWA**) :
$$\\text{CET1} = \\frac{\\text{Fonds Propres CET1}}{\\text{RWA}} \\ge 4,5\\% + 2,5\\%\\text{ (coussin de conservation)} + \\text{coussins systémiques}$$
- **LCR (*Liquidity Coverage Ratio*)** : actifs liquides de haute qualité (**HQLA**) couvrant 30 jours de sorties nettes de crise ($\\text{LCR} \\ge 100\\%$).
- **NSFR (*Net Stable Funding Ratio*)** : financement stable disponible à 1 an ($\\text{NSFR} \\ge 100\\%$).
- **NPL Ratio (*Non-Performing Loans*)** : part des créances douteuses (impayés > 90 jours) dans le portefeuille de prêts.

## 4. Stress Testing Macroéconomique (EBA / CCAR)
Le stress testing projette un choc sévère mais plausible (ex : **Stagflation** : PIB −3%, Taux +300 bps, Chômage +2,5%, Immobilier −25%) sur les bilans bancaires pour mesurer :
- La hausse de la perte attendue de crédit : $\\text{EL} = \\text{PD} \\times \\text{LGD} \\times \\text{EAD}$ (*Probability of Default × Loss Given Default × Exposure at Default*).
- La **déplétion du ratio CET1** ($\\Delta\\text{CET1}$) et le nombre d'établissements franchissant le seuil critique réglementaire.
- **Backtesting de la VaR (Test de Kupiec)** : sur 250 jours, une VaR 99% doit enregistrer ~2,5 dépassements. Au-delà de 5 exceptions (Zone Jaune/Rouge de Bâle), le régulateur inflige un multiplicateur pénalisant de capital !
""")
                .caseStudy("""
ÉTUDE DE CAS CHIFFRÉE — VaR/CVaR Portefeuille + Stress Test Bancaire Bâle III :
Partie A — Portefeuille Multi-Actifs V_0 = 500 000 $ (σ_jour = 1,40%, rendements supposés centrés) :
• VaR Paramétrique 1-jour à 95% = 500 000 × 1,645 × 0,014 = 11 515 $.
• VaR Paramétrique 1-jour à 99% = 500 000 × 2,326 × 0,014 = 16 282 $.
• VaR 10-jours réglementaire (règle √10 = 3,162) à 99% = 16 282 × 3,162 = 51 488 $.
• Sous loi normale, CVaR 99% = V_0 × σ × φ(2,326)/0,01 = 500 000 × 0,014 × 2,665 = 18 655 $ (+14,6% au-dessus de la VaR).

Partie B — Audit Stress Test d'une Banque Européenne (RWA = 120 Md$, CET1 initial = 16,8 Md$ → Ratio = 14,0%) :
• Scénario Stagflation 2026 (Taux +300 bps, PIB −3%, Chômage +3%) :
  - Portefeuille Crédit (EAD = 80 Md$) : PD passe de 1,2% à 3,8%, LGD passe de 35% à 48%.
  - Perte attendue de crédit EL_stress = 80 × 0,038 × 0,48 = 1,459 Md$ (vs 0,336 Md$ en baseline → choc net = +1,123 Md$).
  - Pertes de marché obligataire & RWA inflation (+8 Md$) : CET1 chute à 15,68 Md$ et RWA monte à 128 Md$.
  - Nouveau Ratio CET1 sous stress = 15,68 / 128 = 12,25% (déplétion de −175 bps, reste au-dessus du plancher 8,0% → RÉSILIENCE VALIDÉE).
""")
                .keyFormulas(List.of(
                        "VaR Paramétrique (h jours, α) = V_0 × z_α × σ_jour × √h | z_95% = 1,645 ; z_99% = 2,326",
                        "Expected Shortfall (CVaR_α) = E[Perte | Perte >= VaR_α] | Mesure cohérente moyenne des pertes extrêmes",
                        "Perte Attendue de Crédit (Bâle III) : EL = PD × LGD × EAD | Probabilité de défaut × Perte en cas de défaut × Exposition",
                        "Ratio de Solvabilité CET1 = Fonds_Propres_CET1 / RWA | Plancher réglementaire >= 7,0% avec coussin de conservation"
                ))
                .glossaryTerms(List.of(
                        "Value-at-Risk (VaR) : Perte maximale estimée d'un portefeuille sur un horizon donné pour un seuil de confiance fixé (95% ou 99%).",
                        "Expected Shortfall (CVaR) : Moyenne des pertes situées au-delà du seuil de la VaR, exigée par Bâle III / FRTB.",
                        "Fat Tails (Queues Épaisses) : Probabilité réelle d'événements extrêmes beaucoup plus élevée que celle prédite par la loi normale gaussienne.",
                        "CET1 (Common Equity Tier 1) : Couche la plus solide des fonds propres bancaires (actions ordinaires et réserves) absorbant les pertes en premier.",
                        "NPL (Non-Performing Loans) : Créances bancaires en souffrance (impayés > 90 jours ou débiteur improbable)."
                ))
                .practicalChecklist(List.of(
                        "Lancer un scénario de Stress Testing dans le module AI Stress Testing sur MarketSim et comparer banques conventionnelles vs non-conventionnelles.",
                        "Activer le Structureur Anti-Pertes (Min-CVaR 95%) pour plafonner la perte extrême de votre propre portefeuille.",
                        "Ne jamais se fier uniquement à une VaR 95% normale : toujours vérifier le CVaR et un scénario de krach historique.",
                        "Surveiller conjointement solvabilité (CET1) et liquidité (LCR, NSFR) lors de l'audit d'un établissement bancaire."
                ))
                .keyTakeaways(List.of(
                        "La VaR fixe un seuil de perte à un niveau de confiance donné mais n'informe pas sur la gravité des pertes au-delà de ce seuil.",
                        "L'Expected Shortfall (CVaR) comble cette lacune et respecte l'axiome de sous-additivité (cohérence de la diversification).",
                        "Le Stress Testing teste la survie des bilans face à des ruptures macroéconomiques absentes de l'historique récent.",
                        "Bâle III verrouille la résilience bancaire par le triptyque CET1 (solvabilité), LCR/NSFR (liquidité) et contrôle des NPL."
                ))
                .build();

        LearningLessonDto l2 = LearningLessonDto.builder()
                .id("LES_XAI_SHAP")
                .moduleId("MOD_RISK_STRESS")
                .orderIndex(2)
                .title("Explainable AI (XAI), Théorie des Valeurs de Shapley (SHAP) & Gouvernance des Modèles")
                .durationMinutes(24)
                .summary("Ouvrez la boîte noire des modèles ML de risque bancaire (Random Forest, Gradient Boosting, Ridge) grâce aux valeurs de Shapley : axiomes mathématiques, Waterfall local et gouvernance réglementaire SR 11-7 / AI Act.")
                .videoId("MQ6fFDwjuco")
                .videoTitle("SHAP values for beginners | What they mean and their applications")
                .videoChannel("A Data Odyssey")
                .videoLanguage("EN")
                .videoUrl("https://www.youtube.com/watch?v=MQ6fFDwjuco")
                .videoEmbedUrl("https://www.youtube.com/embed/MQ6fFDwjuco")
                .contentMarkdown("""
# Intelligence Artificielle Explicable (XAI) & Valeurs de Shapley en Finance

En banque et en assurance, un modèle de Machine Learning (Gradient Boosting, Random Forest, Réseau de Neurones) qui prédit une hausse de risque sans expliquer **pourquoi** est légalement inexploitable. Les superviseurs (BCE, Fed **SR 11-7**, règlement européen **AI Act**) imposent une **traçabilité mathématique auditable** pour chaque décision affectant le capital ou le crédit.

## 1. Le Dilemme Précision vs Interprétabilité
- **Modèles linéaires (Régression Ridge, GLM)** : directement interprétables via leurs coefficients $\\beta_j$, mais incapables de capter automatiquement les interactions non linéaires complexes (ex : effet combiné d'un `npl_ratio` élevé **et** d'un `cet1_ratio` bas en période de chômage).
- **Modèles d'ensembles d'arbres (Random Forest, XGBoost, Gradient Boosting)** : capturent finement les effets de seuil et interactions, mais agrègent des centaines d'arbres opaques. **SHAP (*SHapley Additive exPlanations*)** résout ce dilemme en fournissant une attribution exacte, locale et globale.

## 2. Fondement Mathématique : Théorie des Jeux Coopératifs (Lloyd Shapley, 1953)
Imaginez les $M$ variables financières d'une banque (`npl_ratio`, `cet1_ratio`, `lcr`, `unemployment_rate`, `roe`...) comme des joueurs collaborant pour produire la prédiction $f(x)$. La valeur de Shapley $\\phi_i(x)$ est la **contribution marginale moyenne** de la variable $i$ sur toutes les coalitions possibles $S \\subseteq F \\setminus \\{i\\}$ :
$$\\phi_i(x) = \\sum_{S \\subseteq F \\setminus \\{i\\}} \\frac{|S|!\\,(M - |S| - 1)!}{M!} \\Big[ f_{S \\cup \\{i\\}}(x_{S \\cup \\{i\\}}) - f_S(x_S) \\Big]$$

Cette formulation est **mathématiquement unique** : elle est la seule méthode satisfaisant simultanément les **3 axiomes d'équité** :
1. **Efficacité / Additivité Locale (*Local Accuracy*)** : la somme des contributions reconstitue **exactement** la prédiction du modèle :
$$f(x) = \\underbrace{\\mathbb{E}[f(X)]}_{\\phi_0\\text{ (Valeur de base)}} + \\sum_{i=1}^{M} \\phi_i(x)$$
2. **Symétrie & Absence d'Effet (*Missingness*)** : une variable qui ne change aucune coalition reçoit exactement $\\phi_i = 0$.
3. **Consistance (*Consistency*)** : si un nouveau modèle dépend davantage d'une variable $i$, sa valeur de Shapley ne peut jamais diminuer (contrairement aux importances par impureté Gini des arbres qui sont biaisées !).

## 3. Lecture Opérationnelle : Explication Locale vs Globale
- **Explication Locale (Waterfall Plot — Audit d'une Banque Spécifique)** :
  - Part de la moyenne du secteur $\\phi_0 = \\mathbb{E}[f(X)]$ (ex : perte attendue moyenne = 2,85%).
  - Ajoute chaque facteur **aggravant ($\\phi_i > 0$, rouge)** : ex `npl_ratio = 4,83%` → `+0,94` ; `unemployment_rate = 13,28%` → `+0,33`.
  - Soustrait chaque facteur **atténuant ($\\phi_i < 0$, vert)** : ex `nsfr = 117,3%` → `−0,02`.
  - Aboutit exactement à la prédiction finale $f(x) = 4,58\\%$.
- **Explication Globale (`Mean |SHAP|`)** : moyenne des valeurs absolues $|\\phi_i|$ sur toutes les banques du portefeuille pour classer les facteurs macro/bilanciels dominants du système.

## 4. Algorithmes Spécialisés & Limites Critiques
- **TreeSHAP** : calcule les valeurs de Shapley exactes en temps polynomial pour Random Forest et Gradient Boosting.
- **LinearSHAP** : formule fermée instantanée pour la régression Ridge : $\\phi_i(x) = \\beta_i (x_i - \\mathbb{E}[X_i])$.
- **Attention à la corrélation entre variables** : si deux ratios sont fortement colinéaires (ex : `roe` et `roa`), SHAP partage le crédit entre les deux ; une valeur SHAP **mesure la contribution au modèle prédictif, pas nécessairement un lien causal physique** sans expertise métier !
""")
                .caseStudy("""
ÉTUDE DE CAS CHIFFRÉE — Audit SHAP Local d'une Banque sous Scénario Stagflation (Modèle Gradient Boosting) :
Prédiction moyenne du modèle sur le panel de 28 banques : E[f(X)] = φ_0 = 3,10% (Expected Loss).
Banque auditée (BBVA sous choc Stagflation 2026) : prédiction stressée f(x) = 4,58% (écart net vs moyenne = +1,48%).

Décomposition Additive Exacte par Facteur SHAP :
• φ(npl_ratio = 4,83%)       = +0,94%  [Aggravant #1 — 63,5% de la vulnérabilité]
• φ(unemployment = 13,28%)   = +0,33%  [Aggravant #2 — choc macro chômage]
• φ(cet1_ratio = 11,61%)     = +0,25%  [Aggravant #3 — coussin CET1 sous la médiane]
• φ(roe = 15,50%)            = +0,06%  [Aggravant mineur — profil d'exposition rentable mais risqué]
• φ(nsfr = 117,30%)          = −0,06%  [Atténuant #1 — financement stable solide]
• φ(deposit_growth = +1,27%) = −0,04%  [Atténuant #2 — base de dépôts résiliente]

Vérification de l'Axiome d'Additivité :
3,10 + (0,94 + 0,33 + 0,25 + 0,06 − 0,06 − 0,04) = 3,10 + 1,48 = 4,58% ✓ (Exact à 100% !)
→ Plan d'Action Prescriptif pour le Comité Risque : céder 1,5% du portefeuille NPL et relever le CET1 à 13,5% réduirait la perte stressée estimée d'environ −1,05 point.
""")
                .keyFormulas(List.of(
                        "Additivité SHAP : f(x) = E[f(X)] + Σ φ_i(x) | La somme des contributions égale exactement la prédiction du modèle",
                        "Valeur de Shapley : φ_i = Σ [|S|!(M-|S|-1)!/M!] × (f(S ∪ {i}) - f(S)) | Moyenne pondérée sur toutes les coalitions",
                        "LinearSHAP (Ridge) : φ_i(x) = β_i × (x_i - E[X_i]) | Attribution exacte d'un modèle linéaire régularisé",
                        "Importance Globale : I_j = (1/N) × Σ |φ_j(x_k)| | Classe les variables dominantes sur tout le panel bancaire"
                ))
                .glossaryTerms(List.of(
                        "XAI (Explainable AI) : Ensemble des techniques mathématiques rendant transparentes et auditables les décisions d'un modèle de Machine Learning.",
                        "Valeur de Shapley (φ_i) : Contribution marginale équitable d'une variable explicative à l'écart entre la prédiction individuelle et la moyenne.",
                        "Waterfall Plot : Graphique en cascade décomposant pas à pas comment chaque facteur pousse une prédiction à la hausse ou à la baisse.",
                        "TreeSHAP : Algorithme exact à faible complexité permettant de calculer les valeurs SHAP des arbres de décision (Random Forest, Gradient Boosting).",
                        "Gouvernance Modèle (SR 11-7 / AI Act) : Exigences réglementaires de validation indépendante, d'explicabilité et de suivi de dérive des modèles IA."
                ))
                .practicalChecklist(List.of(
                        "Entraîner au moins deux modèles distincts (Ridge vs Gradient Boosting vs Random Forest) dans AI Stress Testing et comparer leurs métriques R² / MAE.",
                        "Ouvrir la modale SHAP d'une banque vulnérable pour identifier les 3 variables expliquant la hausse du risque.",
                        "Vérifier que la somme des contributions SHAP ajoutée à la valeur de base correspond exactement à la prédiction stressée.",
                        "Traduire les 2 principaux facteurs aggravants SHAP en recommandations managériales concrètes (capital, liquidité, cession de NPL)."
                ))
                .keyTakeaways(List.of(
                        "Les superviseurs bancaires interdisent les modèles de risque 'boîte noire' non interprétables.",
                        "Les valeurs SHAP reposent sur la théorie des jeux coopératifs et garantissent additivité locale et consistance.",
                        "Un φ_i > 0 identifie un facteur aggravant le risque ; un φ_i < 0 identifie un amortisseur protecteur du bilan.",
                        "SHAP explique la mécanique du modèle mais requiert l'expertise du Risk Manager pour distinguer corrélation et causalité."
                ))
                .build();

        return LearningModuleDto.builder()
                .id("MOD_RISK_STRESS")
                .title("Gestion des Risques, Stress Testing & XAI")
                .description("Explorez la Value-at-Risk, l'Expected Shortfall (CVaR), les stress tests bancaires Bâle III et l'explicabilité IA avec SHAP.")
                .category("RISK")
                .level("ADVANCED")
                .icon("ShieldAlert")
                .durationMinutes(54)
                .lessonsCount(2)
                .quizId("QUIZ_RISK_STRESS")
                .certificationBadgeCode("BADGE_RISK_MANAGER")
                .certificationTitle("Risk Manager Bâle III & XAI")
                .rewardPreviewSummary("Pack recommandé : +$15 000 Cash · +750 XP · Expert Bâle III & XAI · Statut Risk Officer")
                .lessons(List.of(l1, l2))
                .build();
    }

    // =========================================================================
    // MODULE 6 : ACTUARIAT & MODÉLISATION D'ASSURANCE
    // =========================================================================

    private static LearningModuleDto buildModule6Actuarial() {
        LearningLessonDto l1 = LearningLessonDto.builder()
                .id("LES_ACTUARY_PRICING")
                .moduleId("MOD_ACTUARIAL")
                .orderIndex(1)
                .title("Tarification Actuarielle Non-Vie : Modèles GLM Fréquence-Sévérité & Marges")
                .durationMinutes(28)
                .summary("Construisez un tarif d'assurance techniquement équilibré : décomposition Fréquence (Poisson) × Sévérité (Gamma), passage de la Prime Pure à la Prime Commerciale, franchises et Ratio Combiné.")
                .videoId("2_mnY_deqE8")
                .videoTitle("Tarification assurance sur R : Fréquence, Coût moyen & GLM")
                .videoChannel("L'Actuariat Décrypté")
                .videoLanguage("FR")
                .videoUrl("https://www.youtube.com/watch?v=2_mnY_deqE8")
                .videoEmbedUrl("https://www.youtube.com/embed/2_mnY_deqE8")
                .contentMarkdown("""
# Tarification Prédictive en Assurance IARD (Non-Vie) : Modèles GLM

En assurance, le cycle de production est **inversé** : l'assureur encaisse la prime aujourd'hui sans connaître le coût réel des sinistres qui surviendront au cours des 12 prochains mois (ou des 10 prochaines années en responsabilité civile). La mission de l'actuaire tarificateur est de segmenter le risque équitablement afin d'éviter l'**anti-sélection** (attirer les mauvais risques sous-tarifés et perdre les bons risques sur-tarifés).

## 1. Modélisation Fréquence × Sévérité par GLM
Plutôt que de modéliser directement le coût total (très bruité avec 90% de zéros), les actuaires modélisent séparément deux composantes indépendantes via des **Modèles Linéaires Généralisés (GLM)** avec fonction de lien logarithmique (structure tarifaire multiplicative) :
1. **Modèle de Fréquence ($N_i$)** — **Loi de Poisson** (pondérée par l'exposition $e_i$ en années-contrat) :
$$\\mathbb{E}[N_i] = e_i \\cdot \\lambda_i = e_i \\cdot \\exp(\\beta_0 + \\beta_1 x_{i1} + \\dots + \\beta_p x_{ip})$$
2. **Modèle de Sévérité / Coût Moyen ($Y_i \\mid N_i > 0$)** — **Loi Gamma** (ou Log-Normale pour les sinistres graves) :
$$\\mathbb{E}[Y_i] = \\mu_i = \\exp(\\gamma_0 + \\gamma_1 x_{i1} + \\dots + \\gamma_p x_{ip})$$
3. **Prime Pure (Espérance mathématique du risque)** :
$$\\text{Prime Pure } (\\pi_{\\text{pure}}) = \\lambda_i \\times \\mu_i$$

## 2. Passage de la Prime Pure à la Prime Commerciale
Facturer uniquement la prime pure mènerait mathématiquement à la ruine certaine par la loi des fluctuations aléatoires (théorie de la ruine de Cramér-Lundberg). L'actuaire ajoute trois couches successives :
- **Chargement de Sécurité ($\\theta$)** : rémunère la variance et les queues épaisses du portefeuille (principe de l'espérance ou de l'écart-type) :
$$\\pi_{\\text{technique}} = \\pi_{\\text{pure}} \\times (1 + \\theta)$$
- **Frais d'acquisition & de gestion ($f$) et Marge de rentabilité ($m$)** :
$$\\pi_{\\text{commerciale}} = \\frac{\\pi_{\\text{technique}} + F_{\\text{fixes}}}{1 - f - m}$$
- **Taxes d'assurance** : ajoutées en dernière ligne pour obtenir la prime TTC payée par l'assuré.

## 3. Rôle Économique des Franchises, Plafonds & Réassurance
- **Franchise (*Deductible*, $d$)** : part du sinistre restant à charge de l'assuré ($\\max(0, X - d)$). Elle élimine les micro-sinistres très coûteux à gérer administrativement et réduit l'**aléa moral** (*moral hazard*).
- **Plafond de Garantie ($L$)** et **Réassurance en Excédent de Sinistre (*Excess of Loss, XL*)** : protègent le bilan contre les sinistres catastrophiques (tempêtes, dommages corporels lourds).

## 4. Pilotage Technique : Ratio S/P et Ratio Combiné (*Combined Ratio*)
- **Ratio Sinistres sur Primes (S/P — *Loss Ratio*)** : $\\frac{\\text{Charge de Sinistres}}{\\text{Primes Acquises}}$.
- **Ratio Combiné** : thermomètre ultime de la rentabilité technique d'une compagnie :
$$\\text{Ratio Combiné} = \\frac{\\text{Sinistres} + \\text{Frais de Gestion & Commissions}}{\\text{Primes Acquises}} \\times 100$$
  - **$< 100\\%$** : bénéfice de souscription pur (la compagnie gagne de l'argent sur son métier avant même ses placements financiers).
  - **$> 100\\%$** : perte technique — l'assureur détruit de la valeur si les rendements financiers ne compensent pas le déficit.
""")
                .caseStudy("""
ÉTUDE DE CAS CHIFFRÉE — Tarification Automobile GLM & Diagnostic Ratio Combiné :
Portefeuille Auto : un profil « Conducteur Urbain Jeune » a les coefficients GLM suivants :
• Fréquence de base λ_0 = 6,5% | Coefficient Âge (×1,45) | Coefficient Zone Urbaine (×1,20)
  → Fréquence attendue λ = 0,065 × 1,45 × 1,20 = 0,1131 sinistre/an (11,31%).
• Coût moyen de base μ_0 = 2 200 € | Coefficient Puissance Véhicule (×1,15) | Effet Franchise 500 € (×0,88)
  → Sévérité attendue μ = 2 200 × 1,15 × 0,88 = 2 226,40 €.

1) Calcul de la Cascade Tarifaire :
   • Prime Pure = λ × μ = 0,1131 × 2 226,40 € = 251,81 €.
   • Chargement de sécurité θ = 15% → Prime Technique = 251,81 × 1,15 = 289,58 €.
   • Frais de gestion/commissions f = 22%, Marge cible m = 8%, Frais fixes = 25 € :
     Prime Commerciale HT = (289,58 + 25,00) / (1 − 0,22 − 0,08) = 314,58 / 0,70 = 449,40 €.

2) Audit de fin d'exercice sur 10 000 contrats identiques (Primes acquises = 4,494 M€) :
   • Sinistres réels survenus = 3,190 M€ (S/P = 70,98%) | Frais réels = 1,120 M€ (Expense Ratio = 24,92%).
   • Ratio Combiné = 70,98% + 24,92% = 95,90% (< 100%) → Bénéfice technique net = +184 000 € (+4,10%).
""")
                .keyFormulas(List.of(
                        "Prime Pure = Fréquence (λ) × Sévérité / Coût Moyen (μ) | Espérance mathématique du sinistre annuel",
                        "GLM Multiplicatif : λ_i = exp(X_i · β) (Poisson) ; μ_i = exp(X_i · γ) (Gamma)",
                        "Prime Technique = Prime_Pure × (1 + θ) ; Prime Commerciale = (Prime_Technique + F_fixes) / (1 - f - m)",
                        "Ratio Combiné = [(Sinistres + Frais) / Primes_Acquises] × 100 | Rentable techniquement si < 100%"
                ))
                .glossaryTerms(List.of(
                        "GLM (Generalized Linear Model) : Modèle statistique de référence en actuariat combinant lois exponentielles (Poisson, Gamma) et fonction de lien log.",
                        "Anti-Sélection : Phénomène où un assureur insuffisamment segmenté attire massivement les profils les plus risqués et perd les meilleurs.",
                        "Chargement de Sécurité : Majoration prudentielle ajoutée à la prime pure pour absorber la volatilité stochastique des sinistres.",
                        "Aléa Moral (Moral Hazard) : Relâchement de la prudence d'un assuré une fois couvert, atténué par l'instauration d'une franchise.",
                        "Ratio Combiné : Somme du ratio sinistres/primes (S/P) et du ratio de frais rapportés aux primes acquises."
                ))
                .practicalChecklist(List.of(
                        "Tester la sensibilité de la prime technique au chargement de sécurité et à la franchise dans le module Actuariat de MarketSim.",
                        "Séparer systématiquement fréquence et sévérité pour éviter qu'un seul sinistre grave ne biaise l'estimation de fréquence.",
                        "Surveiller que le Ratio Combiné reste durablement sous 96%-98% en scénario central.",
                        "Utiliser des plafonds ou traités de réassurance XL pour borner les sinistres de queue extrême."
                ))
                .keyTakeaways(List.of(
                        "La tarification actuarielle moderne repose sur la décomposition Fréquence (Poisson) × Sévérité (Gamma) via GLM.",
                        "La prime pure couvre l'espérance mathématique du sinistre ; la prime commerciale intègre sécurité, frais et marge.",
                        "La franchise réduit à la fois le coût des petits sinistres, les frais de gestion et l'aléa moral.",
                        "Un Ratio Combiné inférieur à 100% caractérise une souscription techniquement rentable."
                ))
                .build();

        LearningLessonDto l2 = LearningLessonDto.builder()
                .id("LES_CHAIN_LADDER_IBNR")
                .moduleId("MOD_ACTUARIAL")
                .orderIndex(2)
                .title("Provisionnement Non-Vie : Triangles Chain-Ladder (Mack), Bornhuetter-Ferguson, IBNR & Solvabilité II")
                .durationMinutes(30)
                .summary("Évaluez le passif futur d'un assureur : construction des triangles de liquidation, facteurs de passage Chain-Ladder, réserves IBNR/RBNS, méthode Bornhuetter-Ferguson et exigence de capital SCR Solvabilité II.")
                .videoId("KANe-_28j0E")
                .videoTitle("IBNR Reserve : Chain-Ladder Method vs Bornhuetter-Ferguson Method")
                .videoChannel("Actuarial Studies (UI)")
                .videoLanguage("EN")
                .videoUrl("https://www.youtube.com/watch?v=KANe-_28j0E")
                .videoEmbedUrl("https://www.youtube.com/embed/KANe-_28j0E")
                .contentMarkdown("""
# Provisionnement des Sinistres, Méthode Chain-Ladder & Solvabilité II

Dans les branches à déroulement long (*Long-Tail* : Responsabilité Civile, Dommages Corporels, Construction Décennale), un sinistre survenu en année $i$ peut n'être déclaré qu'un an plus tard et liquidé définitivement devant les tribunaux 5 à 10 ans après. Les provisions techniques représentent souvent **70% à 85% du passif total** d'une compagnie d'assurance : une erreur de 5% peut rendre l'assureur insolvable.

## 1. Typologie des Provisions pour Sinistres à Payer (PSAP)
- **RBNS (*Reported But Not Settled*)** : sinistres déjà déclarés au gestionnaire mais dont l'indemnisation finale n'est pas encore réglée (dossiers ouverts).
- **IBNR (*Incurred But Not Reported*)** : sinistres déjà survenus économiquement avant la date de clôture, mais **pas encore connus de l'assureur** (plus les réouvertures et réévaluations tardives, *IBNER*).
- **Équation fondamentale du provisionnement** :
$$\\text{Réserve Totale } (R_i) = \\text{Charge Ultime Estimée } (\\hat{U}_i) - \\text{Sinistres Cumulés Payés à Date } (C_{i,\\text{latest}})$$

## 2. Le Triangle de Liquidation & l'Algorithme Chain-Ladder (Mack)
Les données historiques de paiements cumulés $C_{i,j}$ sont organisées en matrice triangulaire :
- **Lignes ($i = 1, \\dots, n$)** : années de survenance (*Accident Years*).
- **Colonnes ($j = 1, \\dots, n$)** : années de développement (*Development Years*).
- **Diagonale principale ($i + j = n + 1$)** : situation connue aujourd'hui.

La méthode **Chain-Ladder** calcule les **facteurs de passage (*Link Ratios* / *Development Factors*)** pondérés par les volumes :
$$\\hat{f}_j = \\frac{\\sum_{i=1}^{n-j} C_{i, j+1}}{\\sum_{i=1}^{n-j} C_{i, j}}$$
La charge ultime projetée pour l'année de survenance $i$ (dont la dernière observation connue est en colonne $k = n + 1 - i$) vaut :
$$\\hat{U}_i = C_{i, k} \\times \\prod_{j=k}^{n-1} \\hat{f}_j$$
Le modèle stochastique de **Thomas Mack (1993)** ajoute le calcul de l'**erreur quadratique moyenne de prédiction (MSEP)** pour quantifier l'incertitude des réserves sans même supposer de loi paramétrique.

## 3. Limite de Chain-Ladder & Méthode de Bornhuetter-Ferguson (BF)
- **Faiblesse de Chain-Ladder** : sur l'année de survenance la plus récente (peu développée, ex : $k=1$), un hasard statistique (1 gros sinistre précoce ou aucun) est multiplié par un énorme facteur cumulé, créant des réserves très volatiles.
- **Bornhuetter-Ferguson (1972)** : stabilise l'estimation en combinant une charge ultime *a priori* ($U_i^{\\text{prior}} = \\text{Primes}_i \\times \\text{S/P attendu}$) avec le pourcentage de développement restant $(1 - 1/F_k)$ :
$$\\hat{R}_i^{\\text{BF}} = U_i^{\\text{prior}} \\times \\left(1 - \\frac{1}{F_k}\\right) \\qquad \\text{où } F_k = \\prod_{j=k}^{n-1} \\hat{f}_j$$

## 4. Cadre Prudentiel Européen : Solvabilité II (3 Piliers & SCR)
Entrée en vigueur en 2016, la directive **Solvabilité II** impose une vision économique en valeur de marché :
- **Best Estimate (BEL) + Risk Margin** : valeur actualisée espérée des flux futurs + coût du capital immobilisé.
- **SCR (*Solvency Capital Requirement*)** : capital requis pour absorber un choc **centennal** (probabilité de ruine $\\le 0,5\\%$ à horizon 1 an, soit **VaR 99,5% à 1 an**).
- **MCR (*Minimum Capital Requirement*)** : seuil plancher (25% à 45% du SCR) en dessous duquel le régulateur retire l'agrément de l'assureur.
- **Ratio de Couverture SCR** = $\\frac{\\text{Fonds Propres Éligibles}}{\\text{SCR}}$ (les assureurs européens visent généralement $150\\%$ à $220\\%$).
""")
                .caseStudy("""
ÉTUDE DE CAS CHIFFRÉE — Calcul Complet d'un Triangle Chain-Ladder (en k€) & Couverture SCR :
Triangle cumulé observé des paiements (3 années de survenance) :
• Année 2023 : Dev 0 = 1 000 | Dev 1 = 1 400 | Dev 2 = 1 540  (développée)
• Année 2024 : Dev 0 = 1 200 | Dev 1 = 1 650 | Dev 2 = ?
• Année 2025 : Dev 0 = 1 500 | Dev 1 = ?     | Dev 2 = ?

1) Calcul des Facteurs de Passage (Link Ratios) :
   • f_0→1 = (1 400 + 1 650) / (1 000 + 1 200) = 3 050 / 2 200 = 1,3864.
   • f_1→2 = 1 540 / 1 400 = 1,1000.
   • Facteur cumulé vers ultime depuis Dev 0 : F_0 = 1,3864 × 1,1000 = 1,5250.

2) Projection des Charges Ultimes & Calcul des Réserves IBNR :
   • 2023 : Ultime = 1 540 k€ | Déjà payé = 1 540 k€ → Réserve = 0 k€.
   • 2024 : Ultime = 1 650 × 1,1000 = 1 815 k€ | Payé = 1 650 k€ → Réserve = 165 k€.
   • 2025 : Ultime = 1 500 × 1,5250 = 2 287,5 k€ | Payé = 1 500 k€ → Réserve = 787,5 k€.
   → Provision Technique Totale (IBNR) à inscrire au passif du bilan = 165 + 787,5 = 952,5 k€ !

3) Vérification Solvabilité II (Fonds propres éligibles = 1 620 k€, SCR VaR 99,5% = 980 k€) :
   • Ratio de Couverture SCR = 1 620 / 980 = 165,3% (> 100% exigé, confortablement dans la zone cible 150-200%).
""")
                .keyFormulas(List.of(
                        "Facteur de Passage Chain-Ladder : f_j = Σ C_{i,j+1} / Σ C_{i,j} | Sommé sur i = 1 à n-j",
                        "Charge Ultime & Réserve IBNR : U_i = C_{i,latest} × Π f_j ; Réserve_i = U_i - C_{i,latest}",
                        "Réserve Bornhuetter-Ferguson : R_i^BF = U_i^prior × (1 - 1 / F_k) | Stabilise les années récentes",
                        "Ratio de Solvabilité II : Couverture_SCR = Fonds_Propres_Éligibles / SCR_VaR_99.5% >= 100%"
                ))
                .glossaryTerms(List.of(
                        "Triangle de Liquidation : Matrice croisant années de survenance et années de développement pour projeter les paiements futurs de sinistres.",
                        "IBNR (Incurred But Not Reported) : Provisions constituées pour les sinistres déjà survenus mais pas encore déclarés à l'assureur.",
                        "Link Ratio (Facteur de Passage) : Coefficient multiplicatif traduisant la progression moyenne des sinistres cumulés d'une année de développement à la suivante.",
                        "Bornhuetter-Ferguson : Méthode bayésienne hybride stabilisant les réserves des années récentes grâce à un ratio S/P a priori.",
                        "SCR (Solvency Capital Requirement) : Capital réglementaire Solvabilité II couvrant une ruine à probabilité <= 0,5% à horizon 1 an (VaR 99,5%)."
                ))
                .practicalChecklist(List.of(
                        "Construire et projeter un triangle de sinistres dans le module Actuariat & Provisionnement de MarketSim.",
                        "Vérifier l'absence d'anomalies (changement de cadence de règlement ou inflation sinistres) avant d'appliquer Chain-Ladder pur.",
                        "Croiser Chain-Ladder et Bornhuetter-Ferguson sur les deux dernières années de survenance encore immatures.",
                        "Contrôler la marge de couverture SCR (> 130%) après un choc catastrophique de fréquence ou d'inflation."
                ))
                .keyTakeaways(List.of(
                        "La charge ultime d'une année de survenance est égale aux paiements cumulés à date augmentés des provisions IBNR.",
                        "La méthode Chain-Ladder projette le triangle de liquidation via des facteurs de passage pondérés (Link Ratios).",
                        "Bornhuetter-Ferguson corrige l'instabilité de Chain-Ladder sur les années de survenance les plus récentes.",
                        "Solvabilité II impose un capital SCR calibré sur une VaR 99,5% à 1 an (choc centennal) pour protéger les assurés."
                ))
                .build();

        return LearningModuleDto.builder()
                .id("MOD_ACTUARIAL")
                .title("Actuariat & Modélisation d'Assurance")
                .description("Maîtrisez la tarification des primes GLM, les chargements techniques, les triangles Chain-Ladder IBNR et Solvabilité II.")
                .category("ACTUARY")
                .level("ADVANCED")
                .icon("ShieldCheck")
                .durationMinutes(58)
                .lessonsCount(2)
                .quizId("QUIZ_ACTUARIAL")
                .certificationBadgeCode("BADGE_ACTUARY")
                .certificationTitle("Actuaire & Modélisateur Agréé")
                .rewardPreviewSummary("Pack recommandé : +$15 000 Cash · +750 XP · Actuaire Mention TB · Desk Solvabilité II")
                .lessons(List.of(l1, l2))
                .build();
    }
}

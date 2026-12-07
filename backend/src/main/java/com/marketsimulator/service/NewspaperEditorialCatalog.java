package com.marketsimulator.service;

import java.time.LocalDate;
import java.util.List;

/**
 * Provides date-keyed daily editorial angle variations so each edition (covering J-1 24h)
 * rotates through distinct macroeconomic, political, bond, commodity and social-telegraph topics.
 */
final class NewspaperEditorialCatalog {

    private NewspaperEditorialCatalog() {}

    record ThemeVariant(
            String headline,
            String kicker,
            String summary,
            String body,
            String whyMoved,
            String impact,
            String actor,
            String sentimentLabel,
            String sentimentScore,
            String symbols,
            String assetClasses,
            String photoUrl,
            String defaultMovePct,
            String twitterHandle,
            String originalTweet
    ) {}

    private static final List<ThemeVariant> BOND_VARIANTS = List.of(
            new ThemeVariant(
                    "OBLIGATIONS SOUVERAINES : LE BALANCIER INVERSE ENTRE TAUX À 10 ANS ET PRIX DES TITRES",
                    "DETTE SOUVERAINE · TRÉSOR US & OAT",
                    "Au fil des 24 heures d'hier, l'arbitrage sur la courbe des taux américains et européens a directement dicté la valorisation des emprunts longs.",
                    "Mécanique fondamentale observée hier : le prix d'une obligation évolue à l'inverse de son taux de rendement. Lorsque les adjudications souveraines exigent une prime de risque plus élevée, les titres longs (« TLT », « IEF ») cèdent du terrain ; dès qu'un chiffre modéré calme les anticipations d'inflation, la demande obligataire rebondit.",
                    null, "MIXED", "Trésor US & Marché Obligataire", "NEUTRAL", "0.5800",
                    "TLT,IEF,SHY", "BOND", null, "0.42", null, null
            ),
            new ThemeVariant(
                    "ADJUDICATION DU TRÉSOR & PENTE DES TAUX : LES GESTIONNAIRES ARBITRENT LA DURATION",
                    "MARCHÉ OBLIGATAIRE · RENDEMENTS 2 ANS / 10 ANS",
                    "Les échanges d'hier sur le compartiment obligataire montrent un repositionnement marqué entre bons courts rémunérateurs et dette longue.",
                    "Sur les tables de taux hier, la comparaison entre le rendement à 2 ans (piloté par la banque centrale) et le 10 ans (reflet de la croissance et du déficit) a guidé les allocations. Une détente des rendements longs offre un soutien mécanique aux fonds obligataires « TLT » et allège la pression sur les actions de croissance.",
                    null, "POSITIVE", "Investisseurs Institutionnels Taux", "POSITIVE", "0.6600",
                    "TLT,IEF", "BOND", null, "0.58", null, null
            ),
            new ThemeVariant(
                    "PRIME D'INFLATION & DETTE PUBLIQUE : POURQUOI LA PARTIE LONGUE DE LA COURBE RESTE NERVEUSE",
                    "OBLIGATIONS D'ÉTAT · RISQUE DE TERME",
                    "La séance obligataire d'hier rappelle l'impact immédiat des anticipations budgétaires sur le prix des obligations souveraines.",
                    "Dès que les opérateurs anticipent un volume élevé d'émissions souveraines ou une inflation persistante dans les services, les acheteurs d'obligations exigent un coupon plus généreux. Cette tension sur les taux réduit la valeur de marché des obligations existantes tout en renforçant l'attrait des échéances courtes.",
                    null, "NEGATIVE", "Desk Dette Souveraine", "NEGATIVE", "0.6400",
                    "TLT,IEF,SHY", "BOND", null, "-0.48", null, null
            )
    );

    private static final List<ThemeVariant> COMMODITY_VARIANTS = List.of(
            new ThemeVariant(
                    "OR PHYSIQUE & PÉTROLE : BOUCLIER ANTI-INFLATION ET PRIME DE RISQUE GÉOPOLITIQUE",
                    "MATIÈRES PREMIÈRES · COMEX & BRENT",
                    "Sur les échanges d'hier, l'Or (« GLD ») a reflété les flux refuges tandis que le brut réagissait aux perspectives de demande industrielle.",
                    "Le métal jaune ne verse aucun dividende : son principal concurrent demeure le taux d'intérêt réel. Lorsque les taux réels reculent ou que la prudence géopolitique monte, l'Or progresse. À l'inverse, une détente sur les routes maritimes et des stocks abondants pèsent sur le baril de pétrole et réduisent les anticipations d'inflation.",
                    null, "POSITIVE", "Marchés Matières Premières", "POSITIVE", "0.6900",
                    "GLD,SLV,USO", "COMMODITY", null, "0.94", null, null
            ),
            new ThemeVariant(
                    "MÉTAUX PRÉCIEUX & ÉNERGIE : LE DOUBLE SIGNAL DE L'OR FACE AUX STOCKS PÉTROLIERS",
                    "MATIÈRES PREMIÈRES · OR, ARGENT & BRUT",
                    "Bilan complet des 24 heures d'hier sur l'Or et l'énergie, deux thermomètres immédiats du dollar et de la conjoncture mondiale.",
                    "Hier, les contrats sur métaux précieux et hydrocarbures ont illustré deux forces opposées : l'accumulation continue des banques centrales en Or soutient les cours de long terme, tandis que les ajustements de production énergétique et la force du Dollar dictent les mouvements intraday.",
                    null, "MIXED", "Négociants Matières Premières", "NEUTRAL", "0.6200",
                    "GLD,USO,CPER", "COMMODITY", null, "-0.35", null, null
            )
    );

    private static final List<ThemeVariant> POLITICS_POSITIVE_VARIANTS = List.of(
            new ThemeVariant(
                    "ORIENTATION MONÉTAIRE & DISCOURS DES BANQUES CENTRALES : BOUFFÉE D'OXYGÈNE POUR LE RISQUE",
                    "POLITIQUE MONÉTAIRE · EFFET POSITIF SUR LES MARCHÉS",
                    "Les signaux politiques et monétaires d'hier confirmant une approche mesurée des taux réduisent le coût du crédit pour l'économie.",
                    "Sur le plan institutionnel, lorsque la Réserve Fédérale et la Banque Centrale Européenne privilégient la visibilité sans surprise restrictive, les conditions financières se détendent immédiatement : les entreprises se refinancent à meilleur compte et l'appétit des gérants revient vers les actions, obligations et cryptos.",
                    "Impact POSITIF : détente sur la prime de terme obligataire, soutien aux valeurs de croissance, rebond de l'Or et afflux sur les actifs numériques.",
                    "POSITIVE", "Réserve Fédérale (Fed) & BCE", "POSITIVE", "0.8400",
                    "SPY,TLT,BINANCE:BTCUSDT,EUR/USD", "EQUITY,BOND,CRYPTO,FOREX",
                    null, "1.10", null, null
            ),
            new ThemeVariant(
                    "PLANS D'INVESTISSEMENT IA & INFRASTRUCTURES ÉNERGÉTIQUES : UN CATALYSEUR POLITIQUE PRO-ACTIONS",
                    "POLITIQUE INDUSTRIELLE · EFFET POSITIF",
                    "Les engagements publics et autorisations accélérées pour les réseaux électriques et centres de données IA annoncés hier dopent les valeurs industrielles et tech.",
                    "Lorsqu'un exécutif facilite les permis industriels et cofinance les infrastructures énergétiques nécessaires à l'intelligence artificielle, la visibilité des carnets de commandes sur 3 à 5 ans s'améliore nettement — entraînant une révision haussière des prévisions de bénéfices.",
                    "Impact POSITIF : soutien direct aux semi-conducteurs, à l'énergie et aux valeurs d'équipement industriel.",
                    "POSITIVE", "Pouvoirs Publics & Industrie", "POSITIVE", "0.8100",
                    "NVDA,MSFT,AAPL", "EQUITY",
                    null, "1.35", null, null
            ),
            new ThemeVariant(
                    "APAISEMENT DOUANIER & EXEMPTIONS CIBLÉES : SOULAGEMENT SUR LES EXPORTATEURS ET DEVISES",
                    "DIPLOMATIE COMMERCIALE · EFFET POSITIF",
                    "Les ouvertures diplomatiques évoquées hier sur certains corridors tarifaires allègent la prime de risque qui pesait sur les chaînes industrielles.",
                    "Une réduction des menaces tarifaires abaisse instantanément le risque d'inflation importée, stabilise les marges des grands exportateurs européens et américains et favorise un rebond des devises cycliques face au Dollar.",
                    "Impact POSITIF : soulagement sur les multinationales, détente sur l'EUR/USD et baisse de la volatilité implicite.",
                    "POSITIVE", "Ministères Commerce & Chancelleries", "POSITIVE", "0.7800",
                    "EUR/USD,AAPL,TSLA", "EQUITY,FOREX",
                    null, "0.90", null, null
            ),
            new ThemeVariant(
                    "CLARIFICATION BANCAIRE & CONSERVATION INSTITUTIONNELLE : FEU VERT POUR LA FINANCE NUMÉRIQUE",
                    "LÉGISLATION FINANCIÈRE · EFFET POSITIF",
                    "Les avancées réglementaires publiées hier lèvent plusieurs verrous comptables pour les banques dépositaires d'actifs numériques.",
                    "Chaque progrès vers un cadre juridique lisible autorise davantage de fonds de pension et de banques traditionnelles à allouer une fraction de leurs liquidités dans des produits régulés, élargissant durablement le bassin d'acheteurs.",
                    "Impact POSITIF : crédibilité accrue pour l'écosystème crypto régulé et hausse des valeurs financières et technologiques associées.",
                    "POSITIVE", "Commission Bancaire & Législateur", "POSITIVE", "0.8000",
                    "BINANCE:BTCUSDT,BINANCE:ETHUSDT,JPM", "CRYPTO,EQUITY",
                    null, "1.45", null, null
            )
    );

    private static final List<ThemeVariant> POLITICS_NEGATIVE_VARIANTS = List.of(
            new ThemeVariant(
                    "DROITS DE DOUANE & FRAGMENTATION COMMERCIALE : FACTURE INFLATIONNISTE SUR LE TRADING",
                    "POLITIQUE COMMERCIALE · EFFET NÉGATIF",
                    "Les tensions tarifaires mises en avant ces dernières 24 heures renchérissent les coûts d'importation et freinent les exportateurs.",
                    "Les annonces de droits de douane ciblés ou de restrictions sur les composants créent un double effet négatif : compression des marges des entreprises industrielles et crainte d'un rebond de l'inflation, poussant les rendements obligataires à la hausse.",
                    "Impact NÉGATIF : pression baissière sur les actions cycliques et exportatrices, tension sur les taux longs et nervosité sur les devises.",
                    "NEGATIVE", "Exécutif Commercial & Parlement", "NEGATIVE", "0.7800",
                    "NVDA,AAPL,TSLA,EUR/USD", "EQUITY,FOREX,BOND",
                    null, "-0.85", null, null
            ),
            new ThemeVariant(
                    "DÉFICIT PUBLIC & IMPASSE BUDGÉTAIRE : TENSION SUR LES RENDEMENTS SOUVERAINS",
                    "POLITIQUE BUDGÉTAIRE · EFFET NÉGATIF",
                    "Les débats parlementaires d'hier autour du creusement des déficits alimentent les inquiétudes sur l'offre future de dette d'État.",
                    "Lorsque les investisseurs redoutent une hausse durable des emprunts publics sans trajectoire de consolidation, ils réclament une prime de rendement plus élevée sur les obligations d'État — renchérissant le taux d'actualisation de toute la cote boursière.",
                    "Impact NÉGATIF : repli des obligations longues (« TLT ») et pression sur les valeurs de croissance sensibles aux taux.",
                    "NEGATIVE", "Parlement & Trésor Public", "NEGATIVE", "0.7500",
                    "TLT,IEF,SPY", "BOND,EQUITY",
                    null, "-0.70", null, null
            ),
            new ThemeVariant(
                    "DISCOURS MONÉTAIRE RESTRICTIF : LA CRÈME DES GOUVERNEURS REFROIDIT LES PARQUETS",
                    "BANQUES CENTRALES · EFFET NÉGATIF",
                    "Plusieurs déclarations fermes prononcées hier rappellent que le maintien prolongé de taux élevés reste sur la table.",
                    "Dès qu'un banquier central privilégie ouvertement la lutte anti-inflationniste au détriment d'une baisse rapide des taux, les algorithmes réduisent leur levier sur les actifs risqués, renforçant temporairement le Dollar américain.",
                    "Impact NÉGATIF : consolidation des actions tech et crypto, hausse du Dollar et baisse de l'EUR/USD.",
                    "NEGATIVE", "Gouverneurs Fed / BCE", "NEGATIVE", "0.7600",
                    "EUR/USD,BINANCE:BTCUSDT,NVDA", "FOREX,CRYPTO,EQUITY",
                    null, "-0.95", null, null
            ),
            new ThemeVariant(
                    "RESTRICTIONS D'EXPORTATION & SANCTIONS TECHNOLOGIQUES : TENSION SUR LES CHAÎNES PUCE-IA",
                    "GÉOPOLITIQUE TECH · EFFET NÉGATIF",
                    "Les discussions réglementaires rapportées hier sur les licences d'exportation de puces avancées ravivent la volatilité sectorielle.",
                    "Pour les géants des semi-conducteurs, toute limitation géographique d'accès au marché réduit mécaniquement le chiffre d'affaires adressable à court terme, provoquant des arbitrages défensifs immédiats dans les portefeuilles.",
                    "Impact NÉGATIF : recul tactique des valeurs semi-conducteurs et regain de demande refuge vers l'Or.",
                    "NEGATIVE", "Département Commerce & Sécurité", "NEGATIVE", "0.7900",
                    "NVDA,AMD,GLD", "EQUITY,COMMODITY",
                    null, "-1.15", null, null
            )
    );

    private static final List<ThemeVariant> POLITICS_MIXED_VARIANTS = List.of(
            new ThemeVariant(
                    "CADRE RÉGLEMENTAIRE DES ACTIFS NUMÉRIQUES & IA : EFFET SÉLECTIF SUR LES ACTEURS",
                    "RÉGULATION & SOUVERAINETÉ · EFFET MIXTE",
                    "Les projets de normes étudiés hier favorisent les leaders régulés tout en pénalisant les structures insuffisamment capitalisées.",
                    "La réglementation financière agit rarement de manière uniforme : elle crée une prime de sécurité pour les acteurs conformes (effet positif) tout en imposant de nouveaux coûts de conformité aux plateformes fragiles (effet négatif).",
                    "Impact MIXTE : positif pour les leaders régulés, négatif pour les acteurs contraints par la conformité.",
                    "MIXED", "Régulateurs Financiers & Législateur", "NEUTRAL", "0.5500",
                    "BINANCE:BTCUSDT,COIN,NVDA", "CRYPTO,EQUITY",
                    null, "0.30", null, null
            ),
            new ThemeVariant(
                    "TRANSITION ÉNERGÉTIQUE & TAXATION CARBONE : GAGNANTS RENOUVELABLES VS COÛTS INDUSTRIELS",
                    "POLITIQUE ÉNERGÉTIQUE · EFFET MIXTE",
                    "Les arbitrages énergétiques des dernières 24 heures répartissent différemment les subventions et charges fiscales selon les secteurs.",
                    "Les mesures soutenant l'électrification avantagent les équipementiers et réseaux tandis que les normes d'émissions alourdissent les coûts opérationnels des secteurs lourds et pétroliers.",
                    "Impact MIXTE : positif sur les infrastructures bas-carbone, contraignant pour les valeurs énergétiques traditionnelles.",
                    "MIXED", "Ministères Énergie & Climat", "NEUTRAL", "0.5700",
                    "USO,TSLA,GLD", "COMMODITY,EQUITY",
                    null, "0.22", null, null
            )
    );

    private static final List<ThemeVariant> TWITTER_DISPATCH_VARIANTS = List.of(
            new ThemeVariant(
                    "MURMURES DE WALL STREET : LA ROTATION DES LIQUIDITÉS DES OBLIGATIONS COURTES VERS LA CROISSANCE",
                    "TÉLÉGRAMME SOCIAL X · RECOMPOSÉ DES 24H D'HIER",
                    "Analyse journalistique d'une dépêche très partagée hier sur les réserves de liquidités monétaires prêtes à intervenir sur repli.",
                    "D'après un billet financier abondamment relayé hier sur le réseau X, les milliers de milliards stationnés dans les fonds monétaires constituent un matelas permanent dès que les grands indices corrigent de 1% à 2%, expliquant la rapidité des rebonds techniques.",
                    "Explique pourquoi les creux boursiers d'hier ont attiré un flux immédiat d'ordres acheteurs.",
                    "POSITIVE", "Chroniqueur Flux Macro (@KobeissiLetter)", "POSITIVE", "0.7600",
                    "SPY,QQQ,NVDA", "EQUITY,BOND", null, "0.95",
                    "@KobeissiLetter",
                    "« Près de 6 500 Md$ restent garés en fonds monétaires : chaque repli de la tech et du S&P attire un mur d'ordres acheteurs institutionnels. »"
            ),
            new ThemeVariant(
                    "INDICES SUR LA RÉSERVE FÉDÉRALE : POURQUOI LE MARCHÉ OBLIGATAIRE ÉCOUTE CHAQUE SYLLABE",
                    "DÉPÊCHE MONÉTAIRE X · RECOMPOSÉE DES 24H D'HIER",
                    "Relecture en style presse ancienne d'un fil influent publié hier au sujet de la prudence de la Fed face à l'inflation des services.",
                    "Sur les fils spécialisés hier, un commentaire très suivi rappelle que les gouverneurs souhaitent consolider la désinflation avant toute détente accélérée — un rappel qui explique les soubresauts intraday observés sur le 10 ans américain et l'EUR/USD.",
                    "Explique la sensibilité immédiate des obligations et du Forex au moindre nuance monétaire.",
                    "NEGATIVE", "Observateur Fed & Taux (@NickTimiraos)", "NEGATIVE", "0.6800",
                    "TLT,IEF,EUR/USD", "BOND,FOREX", null, "-0.45",
                    "@NickTimiraos",
                    "« Plusieurs responsables estiment que le dernier kilomètre vers 2% d'inflation exige de la patience avant toute baisse agressive des taux. »"
            ),
            new ThemeVariant(
                    "SURSAUT DES ACTIFS NUMÉRIQUES : QUAND LES FLUX ETF INSTITUTIONNELS ASSÈCHENT L'OFFRE SPOT",
                    "CHRONIQUE CRYPTO X · RECOMPOSÉE DES 24H D'HIER",
                    "Mise en article de presse d'une alerte crypto d'hier sur le déséquilibre entre entrées nettes institutionnelles et offre minière.",
                    "Les téléscripteurs numériques ont mis en évidence hier un écart net entre la demande quotidienne des fonds régulés et la création de nouveaux jetons. En économie de carnet, ce déficit d'offre pousse mécaniquement Bitcoin et Avalanche (« AVAX ») par paliers rapides.",
                    "Explique pourquoi BTC et AVAX ont accéléré hier sur un carnet vendeur particulièrement mince.",
                    "POSITIVE", "Fil Temps Réel Crypto (@WatcherGuru)", "POSITIVE", "0.8200",
                    "BINANCE:BTCUSDT,BINANCE:AVAXUSDT", "CRYPTO", null, "2.35",
                    "@WatcherGuru",
                    "« Les flux entrants nets quotidiens sur les produits spot crypto dépassent l'offre nouvellement minée, raréfiant la liquidité vendeuse immédiate. »"
            ),
            new ThemeVariant(
                    "ALERTE DE SÉANCE : LES GUIDANCES SEMI-CONDUCTEURS REBATTENT LES CARTES DU SECTEUR",
                    "FLASH BOURSES X · RECOMPOSÉ DES 24H D'HIER",
                    "Décryptage en format journal d'un flash boursier d'hier portant sur les marges brutes et commandes serveurs IA.",
                    "Ce flash de séance d'hier rappelle une règle clé des marchés actions : même lorsque les bénéfices passés surpassent les prévisions, c'est la révision des commandes futures — ajustée du risque tarifaire — qui dicte la hausse ou la baisse finale du titre.",
                    "Montre pourquoi le marché achète ou vend avant tout les perspectives à 12 mois.",
                    "MIXED", "Fil Flash Marchés (@FirstSquawk)", "POSITIVE", "0.7100",
                    "NVDA,AMD,MSFT", "EQUITY", null, "1.65",
                    "@FirstSquawk",
                    "« FLASH : Les prévisions de commandes serveurs & puces IA dépassent le consensus ; attention toutefois à l'effet des droits de douane sur les coûts. »"
            ),
            new ThemeVariant(
                    "COURBE DES TAUX & PRIME DE TERME : LE SIGNAL SILENCIEUX SUR LES VALORISATIONS BOURSIÈRES",
                    "TRIBUNE TAUX X · RECOMPOSÉE DES 24H D'HIER",
                    "Transposition éditoriale d'une note de macroéconomie publiée hier sur le rôle central du rendement américain à 10 ans.",
                    "Dans un billet analytique commenté hier, l'accent est mis sur la capacité des gérants à absorber les nouvelles adjudications de dette souveraine sans chocs sur la volatilité des taux — condition indispensable à la stabilité des portefeuilles mixtes.",
                    "Explique le lien direct entre volatilité obligataire et multiples actions.",
                    "MIXED", "Macro Stratégiste (@elerianm)", "NEUTRAL", "0.6100",
                    "TLT,SPY,GLD", "BOND,EQUITY,COMMODITY", null, "0.25",
                    "@elerianm",
                    "« La stabilité du rendement à 10 ans reste la véritable ancre des marchés : au-delà des résultats trimestriels, surveillez la prime de terme. »"
            ),
            new ThemeVariant(
                    "FLUX STABLECOINS & CARNETS ASIE-US : L'AUTRE MOTEUR DE LA VOLATILITÉ CRYPTO",
                    "FIL ON-CHAIN X · RECOMPOSÉ DES 24H D'HIER",
                    "Compte rendu en style papier d'une observation on-chain d'hier sur l'arrivée de nouveaux capitaux USDT sur les grandes plateformes.",
                    "L'analyse des flux publiée hier souligne une progression des réserves de stablecoins transférées vers les carnets au comptant avant l'ouverture américaine, fournissant le carburant de liquidité immédiat aux paires crypto majeures.",
                    "Explique comment la hausse des dépôts USDT précède souvent les mouvements sur BTC, ETH et AVAX.",
                    "POSITIVE", "Analyste On-Chain (@WuBlockchain)", "POSITIVE", "0.7700",
                    "BINANCE:BTCUSDT,BINANCE:ETHUSDT,BINANCE:AVAXUSDT", "CRYPTO", null, "1.80",
                    "@WuBlockchain",
                    "« Les entrées nettes de stablecoins sur les principales plateformes spot marquent un pic hebdomadaire avant les échanges américains. »"
            ),
            new ThemeVariant(
                    "OR, TAUX RÉELS & PÉTROLE : LA CORRÉLATION MATIÈRES PREMIÈRES À SURVEILLER CETTE SEMAINE",
                    "DÉPÊCHE COMMODITIES X · RECOMPOSÉE DES 24H D'HIER",
                    "Adaptation en article de fond d'une note graphique parue hier sur la divergence entre Or physique et énergie.",
                    "Lors des échanges d'hier, un fil spécialisé rappelait que l'Or s'apprécie dès que les banques centrales diversifient leurs réserves hors dollar, indépendamment des petites fluctuations journalières du pétrole brut.",
                    "Explique pourquoi l'Or monte même sans choc pétrolier immédiat.",
                    "POSITIVE", "Stratégiste Taux & Or (@BiancoResearch)", "POSITIVE", "0.7400",
                    "GLD,USO,EUR/USD", "COMMODITY,FOREX", null, "0.82",
                    "@BiancoResearch",
                    "« Les achats souverains d'Or physique restent insensibles aux bruits intraday : un plancher structurel se renforce sous le métal jaune. »"
            ),
            new ThemeVariant(
                    "EXPIRATIONS D'OPTIONS & POSITIONNEMENT GAMMA : POURQUOI L'INTRADAY S'EMBALLE EN FIN DE SÉANCE",
                    "TÉLÉGRAMME DÉRIVÉS X · RECOMPOSÉ DES 24H D'HIER",
                    "Traduction journalistique d'un billet technique d'hier expliquant l'accélération des mouvements boursiers dans la dernière heure.",
                    "Comme relevé hier sur les desks de dérivés, la concentration des options à échéance quotidienne oblige les teneurs de marché à couvrir leurs expositions (« delta hedging ») en temps réel — amplifiant aussi bien les hausses que les replis de fin de séance.",
                    "Explique les accélérations brusques de fin de journée sur les méga-capitalisations US.",
                    "NEGATIVE", "Desk Volatilité & Dérivés (@zerohedge)", "NEUTRAL", "0.5900",
                    "TSLA,NVDA,META", "EQUITY", null, "-0.62",
                    "@zerohedge",
                    "« Flux gamma massifs sur les échéances 0DTE : la couverture automatique des dealers amplifie chaque cassure de seuil en dernière heure. »"
            )
    );

    static ThemeVariant pickBondVariant(LocalDate coverageDate) {
        return pickRotated(BOND_VARIANTS, coverageDate, 0);
    }

    static ThemeVariant pickCommodityVariant(LocalDate coverageDate) {
        return pickRotated(COMMODITY_VARIANTS, coverageDate, 1);
    }

    static ThemeVariant pickPoliticsPositiveVariant(LocalDate coverageDate) {
        return pickRotated(POLITICS_POSITIVE_VARIANTS, coverageDate, 0);
    }

    static ThemeVariant pickPoliticsNegativeVariant(LocalDate coverageDate) {
        return pickRotated(POLITICS_NEGATIVE_VARIANTS, coverageDate, 2);
    }

    static ThemeVariant pickPoliticsMixedVariant(LocalDate coverageDate) {
        return pickRotated(POLITICS_MIXED_VARIANTS, coverageDate, 1);
    }

    static List<ThemeVariant> pickFourTwitterVariants(LocalDate coverageDate) {
        int start = Math.floorMod((int) (coverageDate.toEpochDay() * 3), TWITTER_DISPATCH_VARIANTS.size());
        return List.of(
                TWITTER_DISPATCH_VARIANTS.get(start % TWITTER_DISPATCH_VARIANTS.size()),
                TWITTER_DISPATCH_VARIANTS.get((start + 2) % TWITTER_DISPATCH_VARIANTS.size()),
                TWITTER_DISPATCH_VARIANTS.get((start + 4) % TWITTER_DISPATCH_VARIANTS.size()),
                TWITTER_DISPATCH_VARIANTS.get((start + 5) % TWITTER_DISPATCH_VARIANTS.size())
        );
    }

    private static ThemeVariant pickRotated(List<ThemeVariant> items, LocalDate date, int offset) {
        int idx = Math.floorMod((int) (date.toEpochDay() + offset), items.size());
        return items.get(idx);
    }
}

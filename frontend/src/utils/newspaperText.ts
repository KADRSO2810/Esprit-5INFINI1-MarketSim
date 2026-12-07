import { NewspaperLang } from '../api/newspaper';

const ENTITY_MAP: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&#39;': "'",
  '&#039;': "'",
  '&rsquo;': '’',
  '&lsquo;': '‘',
  '&rdquo;': '”',
  '&ldquo;': '“',
  '&ndash;': '–',
  '&mdash;': '—',
  '&hellip;': '...',
};

export function sanitizeNewspaperText(raw?: string | null): string {
  if (!raw) return '';
  let text = raw
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/li>\s*<li[^>]*>/gi, ' · ')
    .replace(/<\/?(p|div|li|ul|ol|h[1-6]|blockquote|tr|td|th|br|hr)[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/<[a-z/!][^>]*$/gi, '');

  text = text.replace(/&(nbsp|amp|lt|gt|quot|apos|rsquo|lsquo|rdquo|ldquo|ndash|mdash|hellip);|&#0?39;/gi, (m) => {
    return ENTITY_MAP[m.toLowerCase()] ?? ' ';
  });
  text = text.replace(/&#(\d+);/g, (_, num) => {
    const code = Number(num);
    return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
  });
  text = text.replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
    const code = parseInt(hex, 16);
    return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
  });

  return text
    .replace(/\u00A0/g, ' ')
    .replace(/\s*·\s*(?:·\s*)+/g, ' · ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\s*[·\-–—:,;]+\s*/, '')
    .trim();
}

export function smartExcerpt(raw?: string | null, maxLen = 195): string {
  const clean = sanitizeNewspaperText(raw).replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen || maxLen <= 4) {
    return clean;
  }
  const limit = maxLen - 3;
  const lastSentence = Math.max(
    clean.lastIndexOf('. ', limit),
    clean.lastIndexOf('! ', limit),
    clean.lastIndexOf('? ', limit),
    clean.lastIndexOf('؟ ', limit)
  );
  if (lastSentence > maxLen / 2) {
    return clean.slice(0, lastSentence + 1).trim();
  }
  const lastSpace = clean.lastIndexOf(' ', limit);
  const cut = lastSpace > maxLen / 3 ? lastSpace : limit;
  return clean.slice(0, cut).replace(/[\s,;:\-–—·،]+$/, '').trim() + '...';
}

export function dateLocaleForLang(lang: NewspaperLang): string {
  if (lang === 'en') return 'en-US';
  if (lang === 'ar') return 'ar-EG';
  return 'fr-FR';
}

export interface NewspaperCopyBundle {
  appSection: string;
  appTitle: string;
  appBadge: string;
  headerTitle: (editionDate?: string, coverageDate?: string | null) => string;
  headerSubtitle: string;
  twoPagesBtn: string;
  singlePageBtn: string;
  refreshBtn: string;
  refreshingBtn: string;
  refreshSuccessTitle: string;
  refreshSuccessMsg: (editionNumber: number) => string;
  loadErrorTitle: string;
  loadErrorMsg: string;
  retryBtn: string;
  composingMsg: string;
  spreadLabels: Array<{ label: string; pages: [number, number] }>;
  prevPageBtn: string;
  nextPageBtn: string;
  pageWord: string;
  pagesWord: string;
  frameHeaderLeft: string;
  frameHeaderRight: string;
  cornerPrev: string;
  cornerNext: string;
  mastheadLeft: string;
  mastheadRight: string;
  editionOfPrefix: string;
  recapPrefix: string;
  issuePrefix: string;
  yesterdayFallback: string;
  assetClassLabels: Record<string, string>;
  heroBadge: string;
  sourcePrefix: string;
  readFrontBtn: string;
  readMoreBtn: string;
  readAnalysisBtn: string;
  dailyMaxim: string;
  liveBarometer: string;
  whyPriceMovesLabel: string;
  whyPriceMovesFull: string;
  bullish: string;
  bearish: string;
  neutral: string;
  polPos: string;
  polNeg: string;
  polMix: string;
  polNeu: string;
  polPosFull: string;
  polNegFull: string;
  polMixFull: string;
  polNeuFull: string;
  actorPrefix: string;
  sourceArticleBtn: string;
  editionStamp: string;
  pressArchiveStamp: string;
  photoPrefix: string;
  wireRepostTag: string;
  operatorNoteTitle: string;
  operatorNoteDesc: string;
  myCardsBtn: string;
  pageTitles: {
    p2Left: string;
    p2Accent: string;
    p2Right: string;
    p3Left: string;
    p3Accent: string;
    p3Right: string;
    p4Left: string;
    p4Accent: string;
    p4Right: string;
    p5Left: string;
    p5Accent: string;
    p5Right: string;
    p5Intro: string;
    p6Left: string;
    p6Accent: string;
    p6Right: string;
    p6TableLeft: (coverageDate?: string | null) => string;
    p6TableRight: string;
  };
  folios: [string, string, string, string, string, string];
}

export const NEWSPAPER_COPY: Record<NewspaperLang, NewspaperCopyBundle> = {
  fr: {
    appSection: 'AI Intelligence',
    appTitle: 'La Gazette des Marchés',
    appBadge: 'Presse Quotidienne · 6 Pages',
    headerTitle: (editionDate, coverageDate) =>
      `Édition du ${editionDate || 'Jour'} · Bilan des 24 heures d'hier (${coverageDate || 'J-1'})`,
    headerSubtitle:
      'Grand titre du jour indexé sur l’article majeur à fort impact marché, photos authentiques des dépêches et lecture trilingue (FR / EN / AR).',
    twoPagesBtn: 'Vue 2 Pages',
    singlePageBtn: 'Zoom 1 Page',
    refreshBtn: 'Actualiser',
    refreshingBtn: 'Impression...',
    refreshSuccessTitle: 'Édition du jour actualisée',
    refreshSuccessMsg: (n) =>
      `La Gazette des Marchés N°${n} intègre les dernières dépêches et photos réelles.`,
    loadErrorTitle: "Échec d'impression du journal",
    loadErrorMsg: 'Impossible de charger l’édition du journal financier.',
    retryBtn: 'Réessayer',
    composingMsg: 'Composition typographique et traduction de l’édition en cours…',
    spreadLabels: [
      { label: 'Pages 1–2 · Une, Actions & Crypto', pages: [1, 2] },
      { label: 'Pages 3–4 · Devises, Taux & Politique', pages: [3, 4] },
      { label: 'Pages 5–6 · Dépêches Flash & Causes des Prix', pages: [5, 6] },
    ],
    prevPageBtn: 'Page préc.',
    nextPageBtn: 'Page suiv.',
    pageWord: 'Page',
    pagesWord: 'Pages',
    frameHeaderLeft: 'ÉDITION IMPRIMÉE · FEUILLETAGE PAGE PAR PAGE',
    frameHeaderRight: 'ASTUCE : UTILISEZ ← / → OU LES COINS DE PAGE',
    cornerPrev: 'Préc.',
    cornerNext: 'Suiv.',
    mastheadLeft: 'LA GAZETTE',
    mastheadRight: 'DES MARCHÉS',
    editionOfPrefix: 'ÉDITION DU',
    recapPrefix: 'BILAN 24H',
    issuePrefix: 'N°',
    yesterdayFallback: 'J-1',
    assetClassLabels: {
      EQUITY: 'ACTION',
      CRYPTO: 'CRYPTO',
      FOREX: 'DEVISE',
      BOND: 'OBLIGATION',
      COMMODITY: 'MATIÈRE 1RE',
    },
    heroBadge: 'À LA UNE · IMPACT MARCHÉ N°1',
    sourcePrefix: 'Source :',
    readFrontBtn: 'Lire la Une complète →',
    readMoreBtn: "Lire l'article",
    readAnalysisBtn: 'Décryptage complet →',
    dailyMaxim:
      "Le prix d'un actif suit trois lois : les taux obligataires, le climat géopolitique et les flux de liquidités.",
    liveBarometer: 'BAROMÈTRE SÉANCE J-1',
    whyPriceMovesLabel: 'Pourquoi les prix bougent :',
    whyPriceMovesFull: 'Mécanique des Prix : Pourquoi ça monte ou baisse ?',
    bullish: 'HAUSSIER',
    bearish: 'BAISSIER',
    neutral: 'NEUTRE',
    polPos: 'EFFET : POSITIF (+)',
    polNeg: 'EFFET : NÉGATIF (-)',
    polMix: 'EFFET MIXTE (±)',
    polNeu: 'REPÈRE MACRO',
    polPosFull: 'EFFET MARCHÉ / POLITIQUE POSITIF (+)',
    polNegFull: 'EFFET MARCHÉ / POLITIQUE NÉGATIF (-)',
    polMixFull: 'EFFET MIXTE / SÉLECTIF (±)',
    polNeuFull: 'IMPACT MACRO NEUTRE',
    actorPrefix: 'Acteur :',
    sourceArticleBtn: 'Article original',
    editionStamp: 'PHOTO DÉPÊCHE',
    pressArchiveStamp: 'ARCHIVE PRESSE',
    photoPrefix: 'PHOTO :',
    wireRepostTag: 'FLASH RECOMPOSÉ',
    operatorNoteTitle: 'NOTE DES OPÉRATEURS',
    operatorNoteDesc:
      'Chaque action ou crypto se négocie exclusivement depuis sa carte dédiée dans votre Portefeuille.',
    myCardsBtn: 'Mes Cartes',
    pageTitles: {
      p2Left: 'ACTIONS, TECH &',
      p2Accent: 'CRYPTO-ACTIFS',
      p2Right: 'NYSE · NASDAQ · BINANCE 24/7',
      p3Left: 'DEVISES,',
      p3Accent: 'OBLIGATIONS & OR',
      p3Right: 'FOREX · DETTE 10Y · MATIÈRES PREMIÈRES',
      p4Left: 'POLITIQUE &',
      p4Accent: 'GÉOPOLITIQUE',
      p4Right: 'EFFET POSITIF VS NÉGATIF',
      p5Left: 'TÉLÉGRAPHE FINANCIER ·',
      p5Accent: 'DÉPÊCHES FLASH',
      p5Right: 'M&A & ALERTES MARCHÉS',
      p5Intro:
        'Sélection quotidienne des dépêches flash, opérations M&A et signaux de marché captés sur les dernières 24 heures.',
      p6Left: 'POURQUOI ÇA MONTE OU',
      p6Accent: 'BAISSE ?',
      p6Right: 'COTES & CAUSALITÉS',
      p6TableLeft: (cov) => `ACTIFS CLÉS · BILAN 24H (${cov || 'HIER'})`,
      p6TableRight: 'VARIATION 24H',
    },
    folios: [
      'LA UNE · ARTICLE MAJEUR DU JOUR',
      'BOURSE & CRYPTOMONNAIES',
      'CHANGES, TAUX & MATIÈRES PREMIÈRES',
      'GÉOPOLITIQUE & DÉCISIONS PUBLIQUES',
      'DÉPÊCHES FLASH & FUSIONS',
      'SYNTHÈSE PRIX & CLÔTURE',
    ],
  },

  en: {
    appSection: 'AI Intelligence',
    appTitle: 'The Market Gazette',
    appBadge: 'Daily Press · 6 Pages',
    headerTitle: (editionDate, coverageDate) =>
      `${editionDate || 'Today'} Edition · 24h Market Recap (${coverageDate || 'Yesterday'})`,
    headerSubtitle:
      'Daily front-page headline driven by the single highest market-impact story, paired with authentic press photography in English, French and Arabic.',
    twoPagesBtn: '2-Page Spread',
    singlePageBtn: 'Single Page',
    refreshBtn: 'Refresh',
    refreshingBtn: 'Printing...',
    refreshSuccessTitle: "Today's edition updated",
    refreshSuccessMsg: (n) =>
      `The Market Gazette Issue #${n} has been updated with fresh wires and real article photos.`,
    loadErrorTitle: 'Newspaper loading error',
    loadErrorMsg: 'Unable to load the daily financial newspaper edition.',
    retryBtn: 'Retry',
    composingMsg: 'Typesetting and translating today’s edition…',
    spreadLabels: [
      { label: 'Pages 1–2 · Front Page, Stocks & Crypto', pages: [1, 2] },
      { label: 'Pages 3–4 · FX, Bonds & Geopolitics', pages: [3, 4] },
      { label: 'Pages 5–6 · Market Flash & Price Drivers', pages: [5, 6] },
    ],
    prevPageBtn: 'Prev Page',
    nextPageBtn: 'Next Page',
    pageWord: 'Page',
    pagesWord: 'Pages',
    frameHeaderLeft: 'PRINTED EDITION · PAGE-BY-PAGE BROADSHEET',
    frameHeaderRight: 'TIP: USE ← / → KEYS OR PAGE CORNERS',
    cornerPrev: 'Prev',
    cornerNext: 'Next',
    mastheadLeft: 'THE MARKET',
    mastheadRight: 'GAZETTE',
    editionOfPrefix: 'EDITION',
    recapPrefix: '24H RECAP',
    issuePrefix: 'No.',
    yesterdayFallback: 'Yesterday',
    assetClassLabels: {
      EQUITY: 'EQUITY',
      CRYPTO: 'CRYPTO',
      FOREX: 'FOREX',
      BOND: 'BOND',
      COMMODITY: 'COMMODITY',
    },
    heroBadge: 'TOP STORY · #1 MARKET MOVER',
    sourcePrefix: 'Source:',
    readFrontBtn: 'Read Front Story →',
    readMoreBtn: 'Read Full Article',
    readAnalysisBtn: 'Full Breakdown →',
    dailyMaxim:
      'Asset prices follow three laws: sovereign bond yields, geopolitical risk appetite and global liquidity flows.',
    liveBarometer: '24H MARKET BAROMETER',
    whyPriceMovesLabel: 'Why Prices Move:',
    whyPriceMovesFull: 'Price Mechanics: Why It Rises or Falls',
    bullish: 'BULLISH',
    bearish: 'BEARISH',
    neutral: 'NEUTRAL',
    polPos: 'IMPACT: POSITIVE (+)',
    polNeg: 'IMPACT: NEGATIVE (-)',
    polMix: 'MIXED IMPACT (±)',
    polNeu: 'MACRO BRIEF',
    polPosFull: 'MARKET / POLICY IMPACT: POSITIVE (+)',
    polNegFull: 'MARKET / POLICY IMPACT: NEGATIVE (-)',
    polMixFull: 'MIXED / SELECTIVE IMPACT (±)',
    polNeuFull: 'NEUTRAL MACRO IMPACT',
    actorPrefix: 'Actor:',
    sourceArticleBtn: 'Original Source',
    editionStamp: 'PRESS PHOTO',
    pressArchiveStamp: 'WIRE PHOTO',
    photoPrefix: 'PHOTO:',
    wireRepostTag: 'FLASH WIRE',
    operatorNoteTitle: 'DESK OPERATOR NOTE',
    operatorNoteDesc:
      'Each stock or crypto position settles directly through its dedicated funding card in your Wallet.',
    myCardsBtn: 'My Cards',
    pageTitles: {
      p2Left: 'EQUITIES, TECH &',
      p2Accent: 'DIGITAL ASSETS',
      p2Right: 'NYSE · NASDAQ · BINANCE 24/7',
      p3Left: 'CURRENCIES,',
      p3Accent: 'BONDS & COMMODITIES',
      p3Right: 'FOREX · US 10Y · GOLD & OIL',
      p4Left: 'POLICY, CENTRAL BANKS &',
      p4Accent: 'GEOPOLITICS',
      p4Right: 'POSITIVE VS NEGATIVE IMPACT',
      p5Left: 'FINANCIAL TELEGRAPH ·',
      p5Accent: 'FLASH WIRES',
      p5Right: 'M&A & BREAKING ALERTS',
      p5Intro:
        'Daily selection of market flashes, M&A headlines and macro alerts captured over the past 24 hours.',
      p6Left: 'WHY PRICES RISE OR',
      p6Accent: 'FALL?',
      p6Right: 'QUOTES & DRIVERS',
      p6TableLeft: (cov) => `KEY ASSETS · 24H RECAP (${cov || 'YESTERDAY'})`,
      p6TableRight: '24H MOVE',
    },
    folios: [
      'FRONT PAGE · #1 MARKET CATALYST',
      'EQUITIES & CRYPTOCURRENCIES',
      'FOREX, RATES & COMMODITIES',
      'GEOPOLITICS & CENTRAL BANKS',
      'FLASH WIRES & M&A',
      'PRICE MECHANICS & CLOSING',
    ],
  },

  ar: {
    appSection: 'الذكاء المالي',
    appTitle: 'صحيفة الأسواق المالية',
    appBadge: 'الطبعة اليومية · 6 صفحات',
    headerTitle: (editionDate, coverageDate) =>
      `طبعة ${editionDate || 'اليوم'} · حصيلة 24 ساعة (${coverageDate || 'أمس'})`,
    headerSubtitle:
      'عنوان الصفحة الأولى مرتبط بالخبر الأبرز والأكثر تأثيراً على الأسواق، مع الصور الحقيقية للمقالات بثلاث لغات (العربية / الإنجليزية / الفرنسية).',
    twoPagesBtn: 'عرض صفحتين',
    singlePageBtn: 'تكبير صفحة واحدة',
    refreshBtn: 'تحديث',
    refreshingBtn: 'جاري الطباعة...',
    refreshSuccessTitle: 'تم تحديث طبعة اليوم',
    refreshSuccessMsg: (n) =>
      `تم تحديث صحيفة الأسواق المالية العدد ${n} بأحدث البرقيات والصور الصحفية الحقيقية.`,
    loadErrorTitle: 'تعذر تحميل الصحيفة',
    loadErrorMsg: 'تعذر تحميل طبعة الصحيفة المالية اليومية.',
    retryBtn: 'إعادة المحاولة',
    composingMsg: 'جاري تنضيد وترجمة طبعة اليوم…',
    spreadLabels: [
      { label: 'الصفحتان 1–2 · الأولى والأسهم والعملات الرقمية', pages: [1, 2] },
      { label: 'الصفحتان 3–4 · العملات والسندات والسياسة', pages: [3, 4] },
      { label: 'الصفحتان 5–6 · البرقيات السريعة ومحركات الأسعار', pages: [5, 6] },
    ],
    prevPageBtn: 'الصفحة السابقة',
    nextPageBtn: 'الصفحة التالية',
    pageWord: 'صفحة',
    pagesWord: 'صفحات',
    frameHeaderLeft: 'طبعة صحفية يومية · تصفح صفحة بصفحة',
    frameHeaderRight: 'تلميح: استخدم مفاتيح الأسهم ← / → أو زوايا الصفحات',
    cornerPrev: 'السابق',
    cornerNext: 'التالي',
    mastheadLeft: 'صحيفة',
    mastheadRight: 'الأسواق المالية',
    editionOfPrefix: 'طبعة',
    recapPrefix: 'حصيلة 24 ساعة',
    issuePrefix: 'العدد',
    yesterdayFallback: 'أمس',
    assetClassLabels: {
      EQUITY: 'أسهم',
      CRYPTO: 'عملات رقمية',
      FOREX: 'عملات',
      BOND: 'سندات',
      COMMODITY: 'سلع',
    },
    heroBadge: 'خبر الغلاف · الأكثر تأثيراً على الأسواق',
    sourcePrefix: 'المصدر:',
    readFrontBtn: 'اقرأ الخبر الرئيسي كاملاً ←',
    readMoreBtn: 'اقرأ المقال كاملاً',
    readAnalysisBtn: 'التحليل الكامل ←',
    dailyMaxim:
      'تتحرك أسعار الأصول وفق ثلاثة قوانين: عوائد السندات، المناخ الجيوسياسي، وتدفقات السيولة العالمية.',
    liveBarometer: 'مؤشر حركة الأصول (24 ساعة)',
    whyPriceMovesLabel: 'لماذا تتحرك الأسعار:',
    whyPriceMovesFull: 'آلية الأسعار: لماذا ترتفع أو تنخفض؟',
    bullish: 'صعودي',
    bearish: 'هبوطي',
    neutral: 'محايد',
    polPos: 'الأثر: إيجابي (+)',
    polNeg: 'الأثر: سلبي (-)',
    polMix: 'أثر متباين (±)',
    polNeu: 'خبر كلي',
    polPosFull: 'التأثير السياسي والسوقي: إيجابي (+)',
    polNegFull: 'التأثير السياسي والسوقي: سلبي (-)',
    polMixFull: 'تأثير متباين / انتقائي (±)',
    polNeuFull: 'تأثير اقتصادي محايد',
    actorPrefix: 'الجهة:',
    sourceArticleBtn: 'المصدر الأصلي',
    editionStamp: 'صورة الخبر',
    pressArchiveStamp: 'صورة صحفية',
    photoPrefix: 'صورة:',
    wireRepostTag: 'برقية عاجلة',
    operatorNoteTitle: 'ملاحظة للمتداولين',
    operatorNoteDesc:
      'يتم تسوية كل صفقة أسهم أو عملات رقمية حصرياً عبر البطاقة المخصصة لها داخل محفظتك.',
    myCardsBtn: 'بطاقاتي',
    pageTitles: {
      p2Left: 'الأسهم والتكنولوجيا و',
      p2Accent: 'العملات الرقمية',
      p2Right: 'نيويورك · ناسداك · بينانس 24/7',
      p3Left: 'العملات،',
      p3Accent: 'السندات والسلع',
      p3Right: 'الفوركس · السندات 10 سنوات · الذهب والنفط',
      p4Left: 'السياسة والبنوك المركزية و',
      p4Accent: 'الجيوسياسة',
      p4Right: 'الأثر الإيجابي مقابل السلبي',
      p5Left: 'التلغراف المالي ·',
      p5Accent: 'البرقيات السريعة',
      p5Right: 'صفقات الاندماج وتنبيهات السوق',
      p5Intro:
        'مختارات يومية من البرقيات المالية السريعة وصفقات الاندماج وإشارات السوق خلال الـ 24 ساعة الماضية.',
      p6Left: 'لماذا ترتفع الأسعار أو',
      p6Accent: 'تنخفض؟',
      p6Right: 'الأسعار والمسببات',
      p6TableLeft: (cov) => `الأصول الرئيسية · حصيلة 24 ساعة (${cov || 'أمس'})`,
      p6TableRight: 'تغير 24 ساعة',
    },
    folios: [
      'الصفحة الأولى · الخبر الأكثر تأثيراً',
      'الأسهم والعملات الرقمية',
      'العملات الأجنبية والسندات والسلع',
      'السياسة والقرارات الاقتصادية',
      'البرقيات العاجلة والاندماجات',
      'ملخص محركات الأسعار',
    ],
  },
};

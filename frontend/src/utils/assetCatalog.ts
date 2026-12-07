export type UnifiedAssetClass =
  | 'EQUITY'
  | 'CRYPTO'
  | 'FOREX'
  | 'COMMODITY'
  | 'BOND'
  | 'INDICE';

export interface AssetDisplayInfo {
  rawSymbol: string;
  displaySymbol: string;
  realName: string;
  shortName: string;
  assetClass: UnifiedAssetClass;
  categoryLabel: string;
}

interface CatalogEntry {
  realName: string;
  shortName: string;
  displaySymbol?: string;
  assetClass: UnifiedAssetClass;
}

const CATALOG: Record<string, CatalogEntry> = {
  // ── INDICES BOURSIERS ──────────────────────────────────────────────
  '^GSPC': { realName: 'S&P 500 Index', shortName: 'S&P 500', displaySymbol: 'SPX', assetClass: 'INDICE' },
  '^IXIC': { realName: 'NASDAQ Composite', shortName: 'NASDAQ', displaySymbol: 'IXIC', assetClass: 'INDICE' },
  '^DJI': { realName: 'Dow Jones Industrial Average', shortName: 'Dow Jones', displaySymbol: 'DJI', assetClass: 'INDICE' },
  '^N225': { realName: 'Nikkei 225 (Tokyo)', shortName: 'Nikkei 225', displaySymbol: 'N225', assetClass: 'INDICE' },
  '^FTSE': { realName: 'FTSE 100 (Londres)', shortName: 'FTSE 100', displaySymbol: 'FTSE', assetClass: 'INDICE' },
  '^GDAXI': { realName: 'DAX 40 (Francfort)', shortName: 'DAX 40', displaySymbol: 'DAX', assetClass: 'INDICE' },
  '^FCHI': { realName: 'CAC 40 (Paris)', shortName: 'CAC 40', displaySymbol: 'CAC40', assetClass: 'INDICE' },

  // ── ACTIONS / STOCKS ───────────────────────────────────────────────
  AAPL: { realName: 'Apple Inc.', shortName: 'Apple', assetClass: 'EQUITY' },
  MSFT: { realName: 'Microsoft Corp.', shortName: 'Microsoft', assetClass: 'EQUITY' },
  NVDA: { realName: 'NVIDIA Corp.', shortName: 'NVIDIA', assetClass: 'EQUITY' },
  TSLA: { realName: 'Tesla Inc.', shortName: 'Tesla', assetClass: 'EQUITY' },
  AMZN: { realName: 'Amazon.com Inc.', shortName: 'Amazon', assetClass: 'EQUITY' },
  GOOGL: { realName: 'Alphabet Inc. (Google)', shortName: 'Alphabet', assetClass: 'EQUITY' },
  GOOG: { realName: 'Alphabet Inc. (Google)', shortName: 'Alphabet', assetClass: 'EQUITY' },
  META: { realName: 'Meta Platforms Inc.', shortName: 'Meta', assetClass: 'EQUITY' },
  NFLX: { realName: 'Netflix Inc.', shortName: 'Netflix', assetClass: 'EQUITY' },
  AMD: { realName: 'Advanced Micro Devices', shortName: 'AMD', assetClass: 'EQUITY' },
  INTC: { realName: 'Intel Corp.', shortName: 'Intel', assetClass: 'EQUITY' },
  IBM: { realName: 'IBM Corp.', shortName: 'IBM', assetClass: 'EQUITY' },
  ORCL: { realName: 'Oracle Corp.', shortName: 'Oracle', assetClass: 'EQUITY' },
  CSCO: { realName: 'Cisco Systems Inc.', shortName: 'Cisco', assetClass: 'EQUITY' },
  CRM: { realName: 'Salesforce Inc.', shortName: 'Salesforce', assetClass: 'EQUITY' },
  ADBE: { realName: 'Adobe Inc.', shortName: 'Adobe', assetClass: 'EQUITY' },
  JPM: { realName: 'JPMorgan Chase & Co.', shortName: 'JPMorgan', assetClass: 'EQUITY' },
  BAC: { realName: 'Bank of America Corp.', shortName: 'Bank of America', assetClass: 'EQUITY' },
  GS: { realName: 'Goldman Sachs Group', shortName: 'Goldman Sachs', assetClass: 'EQUITY' },
  V: { realName: 'Visa Inc.', shortName: 'Visa', assetClass: 'EQUITY' },
  MA: { realName: 'Mastercard Inc.', shortName: 'Mastercard', assetClass: 'EQUITY' },
  PYPL: { realName: 'PayPal Holdings Inc.', shortName: 'PayPal', assetClass: 'EQUITY' },
  XOM: { realName: 'Exxon Mobil Corp.', shortName: 'Exxon Mobil', assetClass: 'EQUITY' },
  CVX: { realName: 'Chevron Corp.', shortName: 'Chevron', assetClass: 'EQUITY' },
  KO: { realName: 'The Coca-Cola Company', shortName: 'Coca-Cola', assetClass: 'EQUITY' },
  PEP: { realName: 'PepsiCo Inc.', shortName: 'PepsiCo', assetClass: 'EQUITY' },
  DIS: { realName: 'The Walt Disney Company', shortName: 'Walt Disney', assetClass: 'EQUITY' },
  GE: { realName: 'General Electric', shortName: 'General Electric', assetClass: 'EQUITY' },
  JNJ: { realName: 'Johnson & Johnson', shortName: 'Johnson & Johnson', assetClass: 'EQUITY' },
  PG: { realName: 'Procter & Gamble', shortName: 'Procter & Gamble', assetClass: 'EQUITY' },
  PFE: { realName: 'Pfizer Inc.', shortName: 'Pfizer', assetClass: 'EQUITY' },
  MCD: { realName: "McDonald's Corp.", shortName: "McDonald's", assetClass: 'EQUITY' },
  BA: { realName: 'The Boeing Company', shortName: 'Boeing', assetClass: 'EQUITY' },
  CAT: { realName: 'Caterpillar Inc.', shortName: 'Caterpillar', assetClass: 'EQUITY' },
  WMT: { realName: 'Walmart Inc.', shortName: 'Walmart', assetClass: 'EQUITY' },
  COST: { realName: 'Costco Wholesale', shortName: 'Costco', assetClass: 'EQUITY' },
  NKE: { realName: 'Nike Inc.', shortName: 'Nike', assetClass: 'EQUITY' },
  SBUX: { realName: 'Starbucks Corp.', shortName: 'Starbucks', assetClass: 'EQUITY' },
  UBER: { realName: 'Uber Technologies Inc.', shortName: 'Uber', assetClass: 'EQUITY' },
  COIN: { realName: 'Coinbase Global Inc.', shortName: 'Coinbase', assetClass: 'EQUITY' },
  PLTR: { realName: 'Palantir Technologies', shortName: 'Palantir', assetClass: 'EQUITY' },
  BABA: { realName: 'Alibaba Group Holding', shortName: 'Alibaba', assetClass: 'EQUITY' },
  'BRK-B': { realName: 'Berkshire Hathaway', shortName: 'Berkshire', assetClass: 'EQUITY' },
  SPY: { realName: 'SPDR S&P 500 ETF', shortName: 'S&P 500 ETF', assetClass: 'EQUITY' },
  QQQ: { realName: 'Invesco QQQ (NASDAQ 100)', shortName: 'NASDAQ 100 ETF', assetClass: 'EQUITY' },
  DIA: { realName: 'SPDR Dow Jones ETF', shortName: 'Dow Jones ETF', assetClass: 'EQUITY' },

  // ── FOREX & DEVISES ────────────────────────────────────────────────
  'EUR/USD': { realName: 'Euro / Dollar US', shortName: 'Euro / Dollar', displaySymbol: 'EUR/USD', assetClass: 'FOREX' },
  'GBP/USD': { realName: 'Livre Sterling / Dollar US', shortName: 'Livre / Dollar', displaySymbol: 'GBP/USD', assetClass: 'FOREX' },
  'USD/JPY': { realName: 'Dollar US / Yen Japonais', shortName: 'Dollar / Yen', displaySymbol: 'USD/JPY', assetClass: 'FOREX' },
  'USD/CHF': { realName: 'Dollar US / Franc Suisse', shortName: 'Dollar / Franc CHF', displaySymbol: 'USD/CHF', assetClass: 'FOREX' },
  'AUD/USD': { realName: 'Dollar Australien / Dollar US', shortName: 'Dollar AU / US', displaySymbol: 'AUD/USD', assetClass: 'FOREX' },
  'USD/CAD': { realName: 'Dollar US / Dollar Canadien', shortName: 'Dollar US / CA', displaySymbol: 'USD/CAD', assetClass: 'FOREX' },
  'EUR/GBP': { realName: 'Euro / Livre Sterling', shortName: 'Euro / Livre', displaySymbol: 'EUR/GBP', assetClass: 'FOREX' },
  'EUR/JPY': { realName: 'Euro / Yen Japonais', shortName: 'Euro / Yen', displaySymbol: 'EUR/JPY', assetClass: 'FOREX' },
  'NZD/USD': { realName: 'Dollar Néo-Zélandais / Dollar US', shortName: 'Dollar NZ / US', displaySymbol: 'NZD/USD', assetClass: 'FOREX' },
  'GBP/JPY': { realName: 'Livre Sterling / Yen Japonais', shortName: 'Livre / Yen', displaySymbol: 'GBP/JPY', assetClass: 'FOREX' },

  // ── MATIÈRES PREMIÈRES ─────────────────────────────────────────────
  GLD: { realName: 'Or Physique (SPDR Gold)', shortName: 'Or (Gold)', displaySymbol: 'GLD', assetClass: 'COMMODITY' },
  'GC=F': { realName: 'Or (Gold COMEX)', shortName: 'Or (Gold)', displaySymbol: 'XAU/USD', assetClass: 'COMMODITY' },
  SLV: { realName: 'Argent Métal (iShares Silver)', shortName: 'Argent (Silver)', displaySymbol: 'SLV', assetClass: 'COMMODITY' },
  'SI=F': { realName: 'Argent (Silver COMEX)', shortName: 'Argent (Silver)', displaySymbol: 'XAG/USD', assetClass: 'COMMODITY' },
  USO: { realName: 'Pétrole Brut WTI (US Oil)', shortName: 'Pétrole WTI', displaySymbol: 'USO', assetClass: 'COMMODITY' },
  'CL=F': { realName: 'Pétrole Brut WTI', shortName: 'Pétrole WTI', displaySymbol: 'WTI', assetClass: 'COMMODITY' },
  BNO: { realName: 'Pétrole Brut Brent', shortName: 'Pétrole Brent', displaySymbol: 'BNO', assetClass: 'COMMODITY' },
  'BZ=F': { realName: 'Pétrole Brut Brent', shortName: 'Pétrole Brent', displaySymbol: 'BRENT', assetClass: 'COMMODITY' },
  UNG: { realName: 'Gaz Naturel (Henry Hub)', shortName: 'Gaz Naturel', displaySymbol: 'UNG', assetClass: 'COMMODITY' },
  'NG=F': { realName: 'Gaz Naturel (Henry Hub)', shortName: 'Gaz Naturel', displaySymbol: 'NATGAS', assetClass: 'COMMODITY' },
  CPER: { realName: 'Cuivre Métal (Copper)', shortName: 'Cuivre', displaySymbol: 'CPER', assetClass: 'COMMODITY' },
  'HG=F': { realName: 'Cuivre (Copper COMEX)', shortName: 'Cuivre', displaySymbol: 'COPPER', assetClass: 'COMMODITY' },
  DBA: { realName: 'Agriculture Diversifiée', shortName: 'Agriculture', displaySymbol: 'DBA', assetClass: 'COMMODITY' },
  'ZW=F': { realName: 'Blé (Chicago Wheat)', shortName: 'Blé (Wheat)', displaySymbol: 'WHEAT', assetClass: 'COMMODITY' },
  'ZC=F': { realName: 'Maïs (Chicago Corn)', shortName: 'Maïs (Corn)', displaySymbol: 'CORN', assetClass: 'COMMODITY' },

  // ── OBLIGATIONS & TAUX ─────────────────────────────────────────────
  TLT: { realName: 'US Treasury 20+ Ans Bond', shortName: 'Treasury 20+Y', displaySymbol: 'TLT', assetClass: 'BOND' },
  IEF: { realName: 'US Treasury 7–10 Ans Bond', shortName: 'Treasury 7–10Y', displaySymbol: 'IEF', assetClass: 'BOND' },
  SHY: { realName: 'US Treasury 1–3 Ans Bond', shortName: 'Treasury 1–3Y', displaySymbol: 'SHY', assetClass: 'BOND' },
  BND: { realName: 'Vanguard Total Bond Market', shortName: 'Total Bond US', displaySymbol: 'BND', assetClass: 'BOND' },
  LQD: { realName: 'Obligations Corporate IG', shortName: 'Corporate IG', displaySymbol: 'LQD', assetClass: 'BOND' },
  HYG: { realName: 'Obligations High Yield', shortName: 'High Yield', displaySymbol: 'HYG', assetClass: 'BOND' },
  TIP: { realName: 'US TIPS Indexées Inflation', shortName: 'US TIPS', displaySymbol: 'TIP', assetClass: 'BOND' },
  '^TNX': { realName: 'US Treasury 10 Ans', shortName: 'US 10Y Note', displaySymbol: 'US10Y', assetClass: 'BOND' },
  '^TYX': { realName: 'US Treasury 30 Ans', shortName: 'US 30Y Bond', displaySymbol: 'US30Y', assetClass: 'BOND' },
  '^FVX': { realName: 'US Treasury 5 Ans', shortName: 'US 5Y Note', displaySymbol: 'US5Y', assetClass: 'BOND' },
  '^IRX': { realName: 'US Treasury Bill 3 Mois', shortName: 'US T-Bill 3M', displaySymbol: 'US3M', assetClass: 'BOND' },

  // ── CRYPTOMONNAIES (BASE TICKERS) ──────────────────────────────────
  BTC: { realName: 'Bitcoin', shortName: 'Bitcoin', assetClass: 'CRYPTO' },
  ETH: { realName: 'Ethereum', shortName: 'Ethereum', assetClass: 'CRYPTO' },
  SOL: { realName: 'Solana', shortName: 'Solana', assetClass: 'CRYPTO' },
  XRP: { realName: 'Ripple (XRP)', shortName: 'Ripple XRP', assetClass: 'CRYPTO' },
  BNB: { realName: 'BNB', shortName: 'BNB', assetClass: 'CRYPTO' },
  ADA: { realName: 'Cardano', shortName: 'Cardano', assetClass: 'CRYPTO' },
  DOGE: { realName: 'Dogecoin', shortName: 'Dogecoin', assetClass: 'CRYPTO' },
  AVAX: { realName: 'Avalanche', shortName: 'Avalanche', assetClass: 'CRYPTO' },
  DOT: { realName: 'Polkadot', shortName: 'Polkadot', assetClass: 'CRYPTO' },
  MATIC: { realName: 'Polygon', shortName: 'Polygon', assetClass: 'CRYPTO' },
  POL: { realName: 'Polygon (POL)', shortName: 'Polygon', assetClass: 'CRYPTO' },
  LINK: { realName: 'Chainlink', shortName: 'Chainlink', assetClass: 'CRYPTO' },
  LTC: { realName: 'Litecoin', shortName: 'Litecoin', assetClass: 'CRYPTO' },
  UNI: { realName: 'Uniswap', shortName: 'Uniswap', assetClass: 'CRYPTO' },
  ATOM: { realName: 'Cosmos', shortName: 'Cosmos', assetClass: 'CRYPTO' },
  NEAR: { realName: 'NEAR Protocol', shortName: 'NEAR', assetClass: 'CRYPTO' },
  TRX: { realName: 'TRON', shortName: 'TRON', assetClass: 'CRYPTO' },
  BCH: { realName: 'Bitcoin Cash', shortName: 'Bitcoin Cash', assetClass: 'CRYPTO' },
  XLM: { realName: 'Stellar Lumens', shortName: 'Stellar', assetClass: 'CRYPTO' },
  AAVE: { realName: 'Aave', shortName: 'Aave', assetClass: 'CRYPTO' },
  SHIB: { realName: 'Shiba Inu', shortName: 'Shiba Inu', assetClass: 'CRYPTO' },
  TON: { realName: 'Toncoin', shortName: 'Toncoin', assetClass: 'CRYPTO' },
  SUI: { realName: 'Sui', shortName: 'Sui', assetClass: 'CRYPTO' },
  APT: { realName: 'Aptos', shortName: 'Aptos', assetClass: 'CRYPTO' },
  ARB: { realName: 'Arbitrum', shortName: 'Arbitrum', assetClass: 'CRYPTO' },
  OP: { realName: 'Optimism', shortName: 'Optimism', assetClass: 'CRYPTO' },
};

const CATEGORY_LABELS: Record<UnifiedAssetClass, string> = {
  EQUITY: 'Action',
  CRYPTO: 'Crypto',
  FOREX: 'Forex',
  COMMODITY: 'Matière Première',
  BOND: 'Obligation',
  INDICE: 'Indice',
};

/**
 * Normalizes Yahoo FX symbols like `EURUSD=X` into `EUR/USD`.
 */
function normalizeForexKey(upper: string): string | null {
  if (/^[A-Z]{6}=X$/.test(upper)) {
    return `${upper.slice(0, 3)}/${upper.slice(3, 6)}`;
  }
  if (/^[A-Z]{3}\/[A-Z]{3}$/.test(upper)) {
    return upper;
  }
  return null;
}

/**
 * Resolves any platform ticker (`BINANCE:BTCUSDT`, `EURUSD=X`, `GC=F`, `^GSPC`, `AAPL`, `TLT`, etc.)
 * into its real official human-readable name, clean real symbol, and asset class.
 */
export function getAssetDisplay(rawSymbol: string, fallbackName?: string): AssetDisplayInfo {
  const raw = (rawSymbol || '').trim();
  const upper = raw.toUpperCase();

  // 1. Direct exact match (Indices, Equities, Commodities, Bonds, Slash Forex)
  if (CATALOG[upper]) {
    const entry = CATALOG[upper];
    return {
      rawSymbol: raw,
      displaySymbol: entry.displaySymbol || upper,
      realName: entry.realName,
      shortName: entry.shortName,
      assetClass: entry.assetClass,
      categoryLabel: CATEGORY_LABELS[entry.assetClass],
    };
  }

  // 2. Forex with Yahoo `=X` suffix (e.g. `EURUSD=X` -> `EUR/USD`)
  const fxPair = normalizeForexKey(upper);
  if (fxPair) {
    const fxEntry = CATALOG[fxPair];
    return {
      rawSymbol: raw,
      displaySymbol: fxPair,
      realName: fxEntry?.realName || fallbackName || fxPair,
      shortName: fxEntry?.shortName || fxPair,
      assetClass: 'FOREX',
      categoryLabel: CATEGORY_LABELS.FOREX,
    };
  }

  // 3. Crypto formats: `BINANCE:BTCUSDT`, `BTC-USD`, `BTCUSDT`, `BTC/USDT`
  const afterExchange = upper.includes(':') ? upper.split(':')[1] || upper : upper;
  let base = afterExchange;
  let quote = '';
  if (afterExchange.includes('/')) {
    const [b, q] = afterExchange.split('/');
    base = b;
    quote = q;
  } else if (afterExchange.includes('-')) {
    const [b, q] = afterExchange.split('-');
    base = b;
    quote = q;
  } else {
    const m = afterExchange.match(/^([A-Z0-9]+?)(USDT|USDC|BUSD|USD|EUR|BTC|ETH)$/);
    if (m && (upper.includes(':') || CATALOG[m[1]]?.assetClass === 'CRYPTO')) {
      base = m[1];
      quote = m[2];
    }
  }

  const cryptoEntry = CATALOG[base];
  if (cryptoEntry && cryptoEntry.assetClass === 'CRYPTO') {
    const cleanPair = quote ? `${base}/${quote}` : base;
    return {
      rawSymbol: raw,
      displaySymbol: cleanPair,
      realName: cryptoEntry.realName,
      shortName: cryptoEntry.shortName,
      assetClass: 'CRYPTO',
      categoryLabel: CATEGORY_LABELS.CRYPTO,
    };
  }

  // 4. Generic fallback (strip exchange prefix if present)
  const cleanSym = afterExchange.replace(/=X$/, '');
  return {
    rawSymbol: raw,
    displaySymbol: cleanSym || raw,
    realName: fallbackName || cleanSym || raw,
    shortName: fallbackName || cleanSym || raw,
    assetClass: upper.includes(':') ? 'CRYPTO' : 'EQUITY',
    categoryLabel: upper.includes(':') ? CATEGORY_LABELS.CRYPTO : CATEGORY_LABELS.EQUITY,
  };
}

export function matchesAssetQuery(rawSymbol: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const info = getAssetDisplay(rawSymbol);
  return (
    info.rawSymbol.toLowerCase().includes(q) ||
    info.displaySymbol.toLowerCase().includes(q) ||
    info.realName.toLowerCase().includes(q) ||
    info.shortName.toLowerCase().includes(q) ||
    info.categoryLabel.toLowerCase().includes(q)
  );
}

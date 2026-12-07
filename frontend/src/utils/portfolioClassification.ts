import { PortfolioSummary, PositionItem } from '../api/trading';

export type PortfolioBucketId =
  | 'CASH'
  | 'EQUITY'
  | 'COMMODITY'
  | 'FOREX'
  | 'CRYPTO'
  | 'BOND';

export interface AssetClassification {
  bucket: PortfolioBucketId;
  bucketLabel: string;
  domainId: string;
  domainLabel: string;
  domainShort: string;
  domainColor: string;
  currencyTag: string;
}

export interface ClassifiedPosition extends PositionItem {
  classification: AssetClassification;
  computedMarketValue: number;
  weightTotalPct: number;
  weightInvestedPct: number;
}

export interface BucketDomainSummary {
  id: string;
  parentBucket: PortfolioBucketId;
  label: string;
  shortLabel: string;
  color: string;
  marketValue: number;
  unrealizedPnl: number;
  weightPct: number;
  weightInParentPct: number;
  positions: ClassifiedPosition[];
}

export interface BucketSummary {
  id: PortfolioBucketId;
  label: string;
  shortLabel: string;
  description: string;
  color: string;
  gradStart: string;
  gradEnd: string;
  marketValue: number;
  unrealizedPnl: number;
  weightPct: number;
  investedWeightPct: number;
  positionsCount: number;
  positions: ClassifiedPosition[];
  domains: BucketDomainSummary[];
}

export interface DiversificationAnalysis {
  totalPortfolioValue: number;
  cashValue: number;
  cashWeightPct: number;
  investedValue: number;
  investedWeightPct: number;
  buckets: BucketSummary[];
  investedBuckets: BucketSummary[];
  stockDomains: BucketDomainSummary[];
  rankedPositions: ClassifiedPosition[];
  activeAssetClassesCount: number;
  activeStockDomainsCount: number;
  diversificationScore: number;
  diversificationGrade: string;
  dominantBucket: BucketSummary | null;
  dominantStockDomain: BucketDomainSummary | null;
  currencyBreakdown: Array<{ currency: string; value: number; weightPct: number }>;
}

export interface BucketMeta {
  id: PortfolioBucketId;
  label: string;
  shortLabel: string;
  description: string;
  color: string;
  gradStart: string;
  gradEnd: string;
}

export const PORTFOLIO_BUCKET_ORDER: PortfolioBucketId[] = [
  'CASH',
  'EQUITY',
  'COMMODITY',
  'FOREX',
  'CRYPTO',
  'BOND',
];

export const PORTFOLIO_BUCKET_META: Record<PortfolioBucketId, BucketMeta> = {
  CASH: {
    id: 'CASH',
    label: 'Liquidités (Cash)',
    shortLabel: 'Liquidités',
    description: 'Trésorerie USD immédiatement disponible',
    color: '#10B981',
    gradStart: '#34D399',
    gradEnd: '#059669',
  },
  EQUITY: {
    id: 'EQUITY',
    label: 'Actions (Stocks & ETFs)',
    shortLabel: 'Actions',
    description: 'Actions cotées par domaine d’activité & ETFs',
    color: '#38BDF8',
    gradStart: '#38BDF8',
    gradEnd: '#0284C7',
  },
  COMMODITY: {
    id: 'COMMODITY',
    label: 'Matières Premières',
    shortLabel: 'Matières Prem.',
    description: 'Métaux précieux (Or, Argent), Énergie & Agro',
    color: '#F59E0B',
    gradStart: '#FBBF24',
    gradEnd: '#D97706',
  },
  FOREX: {
    id: 'FOREX',
    label: 'Forex & Devises',
    shortLabel: 'Forex / Devises',
    description: 'Paires de devises G10 & crosses internationaux',
    color: '#14B8A6',
    gradStart: '#2DD4BF',
    gradEnd: '#0F766E',
  },
  CRYPTO: {
    id: 'CRYPTO',
    label: 'Cryptomonnaies',
    shortLabel: 'Crypto',
    description: 'Actifs numériques, Bitcoin & Smart Contracts L1',
    color: '#F97316',
    gradStart: '#FB923C',
    gradEnd: '#EA580C',
  },
  BOND: {
    id: 'BOND',
    label: 'Obligations (Fixed Income)',
    shortLabel: 'Obligations',
    description: 'Emprunts d’État US Treasury, Corporate IG & TIPS',
    color: '#818CF8',
    gradStart: '#A5B4FC',
    gradEnd: '#4F46E5',
  },
};

export interface DomainCatalogEntry {
  id: string;
  label: string;
  shortLabel: string;
  color: string;
}

export const EQUITY_DOMAIN_CATALOG: DomainCatalogEntry[] = [
  { id: 'EQ_TECH', label: 'Technologie & IA / Semi-cond.', shortLabel: 'Tech & IA', color: '#38BDF8' },
  { id: 'EQ_COMM', label: 'Communication & Médias', shortLabel: 'Comm. & Médias', color: '#A855F7' },
  { id: 'EQ_CONS', label: 'Consommation & Automobile', shortLabel: 'Conso & Auto', color: '#EC4899' },
  { id: 'EQ_FIN', label: 'Finance, Banques & Paiements', shortLabel: 'Finance', color: '#EAB308' },
  { id: 'EQ_HEALTH', label: 'Santé & Biotechnologie', shortLabel: 'Santé', color: '#22C55E' },
  { id: 'EQ_IND', label: 'Énergie, Industrie & Mobilité', shortLabel: 'Industrie', color: '#FB923C' },
  { id: 'EQ_ETF', label: 'Indices & ETFs Boursiers', shortLabel: 'ETFs', color: '#06B6D4' },
  { id: 'EQ_OTHER', label: 'Actions Diversifiées', shortLabel: 'Autres Actions', color: '#64748B' },
];

const EQUITY_SYMBOL_DOMAIN: Record<string, string> = {
  // Tech & AI / Semiconductors
  AAPL: 'EQ_TECH',
  MSFT: 'EQ_TECH',
  NVDA: 'EQ_TECH',
  AMD: 'EQ_TECH',
  INTC: 'EQ_TECH',
  ORCL: 'EQ_TECH',
  IBM: 'EQ_TECH',
  CRM: 'EQ_TECH',
  ADBE: 'EQ_TECH',
  CSCO: 'EQ_TECH',
  PLTR: 'EQ_TECH',
  AVGO: 'EQ_TECH',
  ASML: 'EQ_TECH',
  TSM: 'EQ_TECH',
  QCOM: 'EQ_TECH',
  TXN: 'EQ_TECH',
  ARM: 'EQ_TECH',
  SNOW: 'EQ_TECH',
  SMCI: 'EQ_TECH',

  // Communication & Media
  GOOGL: 'EQ_COMM',
  GOOG: 'EQ_COMM',
  META: 'EQ_COMM',
  NFLX: 'EQ_COMM',
  DIS: 'EQ_COMM',
  SPOT: 'EQ_COMM',
  SNAP: 'EQ_COMM',
  CMCSA: 'EQ_COMM',
  T: 'EQ_COMM',
  VZ: 'EQ_COMM',

  // Consumer Discretionary & Staples
  AMZN: 'EQ_CONS',
  TSLA: 'EQ_CONS',
  BABA: 'EQ_CONS',
  WMT: 'EQ_CONS',
  NKE: 'EQ_CONS',
  COST: 'EQ_CONS',
  MCD: 'EQ_CONS',
  SBUX: 'EQ_CONS',
  KO: 'EQ_CONS',
  PEP: 'EQ_CONS',
  PG: 'EQ_CONS',
  HD: 'EQ_CONS',
  LVMUY: 'EQ_CONS',

  // Financials & Payments
  JPM: 'EQ_FIN',
  GS: 'EQ_FIN',
  V: 'EQ_FIN',
  MA: 'EQ_FIN',
  PYPL: 'EQ_FIN',
  COIN: 'EQ_FIN',
  BAC: 'EQ_FIN',
  MS: 'EQ_FIN',
  BLK: 'EQ_FIN',
  'BRK.B': 'EQ_FIN',
  AXP: 'EQ_FIN',

  // Healthcare
  JNJ: 'EQ_HEALTH',
  LLY: 'EQ_HEALTH',
  PFE: 'EQ_HEALTH',
  UNH: 'EQ_HEALTH',
  MRK: 'EQ_HEALTH',
  ABBV: 'EQ_HEALTH',
  TMO: 'EQ_HEALTH',
  NVO: 'EQ_HEALTH',

  // Energy & Industrials
  XOM: 'EQ_IND',
  CVX: 'EQ_IND',
  BA: 'EQ_IND',
  CAT: 'EQ_IND',
  GE: 'EQ_IND',
  UBER: 'EQ_IND',
  LMT: 'EQ_IND',
  RTX: 'EQ_IND',

  // Equity ETFs & Indices
  SPY: 'EQ_ETF',
  QQQ: 'EQ_ETF',
  DIA: 'EQ_ETF',
  IWM: 'EQ_ETF',
  VOO: 'EQ_ETF',
  VTI: 'EQ_ETF',
  ARKK: 'EQ_ETF',
};

const BOND_SYMBOLS = new Set(['TLT', 'IEF', 'SHY', 'BND', 'LQD', 'HYG', 'TIP']);
const COMMODITY_SYMBOLS = new Set(['GLD', 'SLV', 'USO', 'BNO', 'UNG', 'CPER', 'DBA', 'XAU', 'XAG', 'WTI', 'BRENT', 'IAU']);
const CRYPTO_TICKERS = new Set([
  'BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'AVAX', 'DOGE', 'ADA', 'DOT', 'MATIC',
  'LINK', 'LTC', 'UNI', 'ATOM', 'NEAR', 'APT', 'ARB', 'OP', 'SHIB', 'TON',
  'PEPE', 'SUI', 'TRX', 'BCH', 'XLM', 'ALGO', 'FIL', 'AAVE', 'POL',
]);
const FOREX_PAIRS_NO_SLASH = new Set([
  'EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'AUDUSD', 'USDCAD', 'EURGBP', 'EURJPY', 'GBPJPY', 'NZDUSD',
]);

export function classifyInstrument(rawSymbol: string): AssetClassification {
  const clean = (rawSymbol || '').trim().toUpperCase();

  // 1. Cryptocurrency
  const strippedCrypto = clean
    .replace('BINANCE:', '')
    .replace('COINBASE:', '')
    .replace(/(USDT|BUSD|USDC)$/, '');
  if (
    clean.startsWith('BINANCE:') ||
    clean.startsWith('COINBASE:') ||
    clean.endsWith('USDT') ||
    clean.endsWith('BUSD') ||
    CRYPTO_TICKERS.has(clean) ||
    CRYPTO_TICKERS.has(strippedCrypto)
  ) {
    let domainId = 'CR_ALT';
    let domainLabel = 'DeFi, Paiements & Altcoins';
    let domainShort = 'DeFi & Alts';
    let domainColor = '#F472B6';

    if (strippedCrypto === 'BTC') {
      domainId = 'CR_BTC';
      domainLabel = 'Bitcoin (Store of Value)';
      domainShort = 'Bitcoin';
      domainColor = '#F59E0B';
    } else if (['ETH', 'SOL', 'AVAX', 'ADA', 'DOT', 'NEAR', 'SUI', 'TON', 'APT'].includes(strippedCrypto)) {
      domainId = 'CR_L1';
      domainLabel = 'Smart Contracts Layer 1';
      domainShort = 'Layer 1';
      domainColor = '#FB923C';
    }

    return {
      bucket: 'CRYPTO',
      bucketLabel: PORTFOLIO_BUCKET_META.CRYPTO.label,
      domainId,
      domainLabel,
      domainShort,
      domainColor,
      currencyTag: 'USDT',
    };
  }

  // 2. Forex / Currencies
  const cleanFx = clean.replace('OANDA:', '').replace('=X', '').replace('_', '/');
  if (clean.includes('/') || clean.endsWith('=X') || clean.startsWith('OANDA:') || FOREX_PAIRS_NO_SLASH.has(cleanFx)) {
    const baseCcy = cleanFx.includes('/') ? cleanFx.split('/')[0] : cleanFx.slice(0, 3);
    const isMajor = ['EUR/USD', 'GBP/USD', 'USD/JPY', 'USD/CHF', 'EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF'].includes(cleanFx);
    return {
      bucket: 'FOREX',
      bucketLabel: PORTFOLIO_BUCKET_META.FOREX.label,
      domainId: isMajor ? 'FX_MAJOR' : 'FX_CROSS',
      domainLabel: isMajor ? 'Devises Majeures G10' : 'Devises Matières Prem. & Crosses',
      domainShort: isMajor ? 'Majeures G10' : 'Crosses FX',
      domainColor: isMajor ? '#14B8A6' : '#2DD4BF',
      currencyTag: baseCcy || 'FX',
    };
  }

  // 3. Fixed Income / Bonds
  if (BOND_SYMBOLS.has(clean) || clean.startsWith('USB') || clean.includes('BOND')) {
    const isTreasury = ['TLT', 'IEF', 'SHY'].includes(clean);
    const isTips = clean === 'TIP';
    return {
      bucket: 'BOND',
      bucketLabel: PORTFOLIO_BUCKET_META.BOND.label,
      domainId: isTreasury ? 'BD_GOV' : isTips ? 'BD_TIPS' : 'BD_CORP',
      domainLabel: isTreasury
        ? 'Trésor US (Sovereign Bonds)'
        : isTips
          ? 'Obligations Indexées Inflation (TIPS)'
          : 'Obligations Corporate & Agrégées',
      domainShort: isTreasury ? 'Trésor US' : isTips ? 'TIPS' : 'Corporate',
      domainColor: isTreasury ? '#818CF8' : isTips ? '#A78BFA' : '#6366F1',
      currencyTag: 'USD',
    };
  }

  // 4. Commodities
  if (COMMODITY_SYMBOLS.has(clean)) {
    const isPrecious = ['GLD', 'SLV', 'XAU', 'XAG', 'IAU'].includes(clean);
    const isEnergy = ['USO', 'BNO', 'UNG', 'WTI', 'BRENT'].includes(clean);
    return {
      bucket: 'COMMODITY',
      bucketLabel: PORTFOLIO_BUCKET_META.COMMODITY.label,
      domainId: isPrecious ? 'CM_METALS' : isEnergy ? 'CM_ENERGY' : 'CM_AGRO',
      domainLabel: isPrecious
        ? 'Métaux Précieux (Or, Argent)'
        : isEnergy
          ? 'Énergie (Pétrole WTI/Brent, Gaz)'
          : 'Métaux Industriels & Agriculture',
      domainShort: isPrecious ? 'Métaux Précieux' : isEnergy ? 'Énergie' : 'Agro & Cuivre',
      domainColor: isPrecious ? '#FBBF24' : isEnergy ? '#F97316' : '#84CC16',
      currencyTag: 'USD',
    };
  }

  // 5. Equities (Stocks & ETFs)
  const domainId = EQUITY_SYMBOL_DOMAIN[clean] ?? 'EQ_OTHER';
  const entry = EQUITY_DOMAIN_CATALOG.find((d) => d.id === domainId) ?? EQUITY_DOMAIN_CATALOG[EQUITY_DOMAIN_CATALOG.length - 1];
  return {
    bucket: 'EQUITY',
    bucketLabel: PORTFOLIO_BUCKET_META.EQUITY.label,
    domainId: entry.id,
    domainLabel: entry.label,
    domainShort: entry.shortLabel,
    domainColor: entry.color,
    currencyTag: 'USD',
  };
}

export function buildPortfolioDiversification(
  summary: PortfolioSummary | null,
  positions: PositionItem[]
): DiversificationAnalysis {
  const cashValue = Math.max(0, Number(summary?.cash ?? 0));

  const rawClassified = positions.map((pos) => {
    const computedMarketValue =
      pos.marketValue != null && Number.isFinite(Number(pos.marketValue))
        ? Math.max(0, Number(pos.marketValue))
        : Math.max(0, Number(pos.quantity) * Number(pos.lastPrice));
    return {
      pos,
      computedMarketValue,
      classification: classifyInstrument(pos.symbol),
    };
  });

  const investedValue = rawClassified.reduce((acc, item) => acc + item.computedMarketValue, 0);
  const totalPortfolioValue =
    cashValue + investedValue > 0
      ? cashValue + investedValue
      : Math.max(0, Number(summary?.equity ?? 0));

  const safeTotal = totalPortfolioValue > 0 ? totalPortfolioValue : 1;
  const safeInvested = investedValue > 0 ? investedValue : 1;

  const classifiedPositions: ClassifiedPosition[] = rawClassified
    .map(({ pos, computedMarketValue, classification }) => ({
      ...pos,
      classification,
      computedMarketValue,
      weightTotalPct: (computedMarketValue / safeTotal) * 100,
      weightInvestedPct: investedValue > 0 ? (computedMarketValue / safeInvested) * 100 : 0,
    }))
    .sort((a, b) => b.computedMarketValue - a.computedMarketValue);

  const buckets: BucketSummary[] = PORTFOLIO_BUCKET_ORDER.map((bucketId) => {
    const meta = PORTFOLIO_BUCKET_META[bucketId];
    if (bucketId === 'CASH') {
      const cashPct = totalPortfolioValue > 0 ? (cashValue / safeTotal) * 100 : 0;
      const cashDomain: BucketDomainSummary[] =
        cashValue > 0
          ? [
              {
                id: 'CASH_USD',
                parentBucket: 'CASH',
                label: 'Réserve Cash USD',
                shortLabel: 'Cash USD',
                color: meta.color,
                marketValue: cashValue,
                unrealizedPnl: 0,
                weightPct: cashPct,
                weightInParentPct: 100,
                positions: [],
              },
            ]
          : [];
      return {
        ...meta,
        marketValue: cashValue,
        unrealizedPnl: 0,
        weightPct: cashPct,
        investedWeightPct: 0,
        positionsCount: cashValue > 0 ? 1 : 0,
        positions: [],
        domains: cashDomain,
      };
    }

    const bucketPositions = classifiedPositions.filter((p) => p.classification.bucket === bucketId);
    const bucketVal = bucketPositions.reduce((s, p) => s + p.computedMarketValue, 0);
    const bucketPnl = bucketPositions.reduce((s, p) => s + Number(p.unrealizedPnl || 0), 0);

    const domainMap = new Map<string, BucketDomainSummary>();
    for (const cp of bucketPositions) {
      const c = cp.classification;
      const existing = domainMap.get(c.domainId);
      if (existing) {
        existing.marketValue += cp.computedMarketValue;
        existing.unrealizedPnl += Number(cp.unrealizedPnl || 0);
        existing.positions.push(cp);
      } else {
        domainMap.set(c.domainId, {
          id: c.domainId,
          parentBucket: bucketId,
          label: c.domainLabel,
          shortLabel: c.domainShort,
          color: c.domainColor,
          marketValue: cp.computedMarketValue,
          unrealizedPnl: Number(cp.unrealizedPnl || 0),
          weightPct: 0,
          weightInParentPct: 0,
          positions: [cp],
        });
      }
    }

    const domains = Array.from(domainMap.values())
      .map((d) => ({
        ...d,
        weightPct: totalPortfolioValue > 0 ? (d.marketValue / safeTotal) * 100 : 0,
        weightInParentPct: bucketVal > 0 ? (d.marketValue / bucketVal) * 100 : 0,
      }))
      .sort((a, b) => b.marketValue - a.marketValue);

    return {
      ...meta,
      marketValue: bucketVal,
      unrealizedPnl: bucketPnl,
      weightPct: totalPortfolioValue > 0 ? (bucketVal / safeTotal) * 100 : 0,
      investedWeightPct: investedValue > 0 ? (bucketVal / safeInvested) * 100 : 0,
      positionsCount: bucketPositions.length,
      positions: bucketPositions,
      domains,
    };
  });

  const investedBuckets = buckets.filter((b) => b.id !== 'CASH');
  const equityBucket = buckets.find((b) => b.id === 'EQUITY');
  const stockDomains = equityBucket?.domains ?? [];

  const activeInvestedClasses = investedBuckets.filter((b) => b.marketValue > 0);
  const activeAssetClassesCount = activeInvestedClasses.length;
  const activeStockDomainsCount = stockDomains.length;

  // Multi-factor Diversification Score (0-100):
  // Rewards multi-asset class diversity, balanced weights (low HHI), and stock domain spread.
  let diversificationScore = 0;
  let diversificationGrade = '100% Liquidités';

  if (investedValue > 0) {
    const classWeights = activeInvestedClasses.map((b) => b.marketValue / safeInvested);
    const hhi = classWeights.reduce((acc, w) => acc + w * w, 0); // 1.0 = single class, 0.2 = 5 equal classes
    const spreadScore = Math.max(0, Math.min(1, (1 - hhi) / 0.78)) * 45;
    const classBreadthScore = Math.min(activeAssetClassesCount / 4, 1) * 35;
    const sectorBreadthScore = Math.min(activeStockDomainsCount / 3, 1) * 12;
    const liquidityCushionScore = cashValue / safeTotal >= 0.05 && cashValue / safeTotal <= 0.7 ? 8 : 4;
    diversificationScore = Math.round(Math.min(100, spreadScore + classBreadthScore + sectorBreadthScore + liquidityCushionScore));

    if (diversificationScore >= 75) diversificationGrade = 'Excellente';
    else if (diversificationScore >= 52) diversificationGrade = 'Équilibrée';
    else if (diversificationScore >= 30) diversificationGrade = 'Modérée';
    else diversificationGrade = 'Concentrée';
  }

  // Currency exposure summary (USD cash/US assets vs EUR/GBP/JPY FX vs USDT Crypto)
  const currencyMap = new Map<string, number>();
  if (cashValue > 0) {
    currencyMap.set('USD (Cash)', cashValue);
  }
  for (const cp of classifiedPositions) {
    const ccy =
      cp.classification.bucket === 'FOREX'
        ? `${cp.classification.currencyTag} (FX)`
        : cp.classification.bucket === 'CRYPTO'
          ? 'USDT (Crypto)'
          : 'USD (Actifs US)';
    currencyMap.set(ccy, (currencyMap.get(ccy) ?? 0) + cp.computedMarketValue);
  }
  const currencyBreakdown = Array.from(currencyMap.entries())
    .map(([currency, value]) => ({
      currency,
      value,
      weightPct: totalPortfolioValue > 0 ? (value / safeTotal) * 100 : 0,
    }))
    .sort((a, b) => b.value - a.value);

  const nonZeroInvested = [...activeInvestedClasses].sort((a, b) => b.marketValue - a.marketValue);

  return {
    totalPortfolioValue,
    cashValue,
    cashWeightPct: totalPortfolioValue > 0 ? (cashValue / safeTotal) * 100 : 0,
    investedValue,
    investedWeightPct: totalPortfolioValue > 0 ? (investedValue / safeTotal) * 100 : 0,
    buckets,
    investedBuckets,
    stockDomains,
    rankedPositions: classifiedPositions,
    activeAssetClassesCount,
    activeStockDomainsCount,
    diversificationScore,
    diversificationGrade,
    dominantBucket: nonZeroInvested[0] ?? buckets[0] ?? null,
    dominantStockDomain: stockDomains[0] ?? null,
    currencyBreakdown,
  };
}

export interface ContenuSlice {
  id: string;
  label: string;
  categoryType: 'CASH' | 'EQUITY_DOMAIN' | 'ASSET_CLASS';
  color: string;
  gradStart: string;
  gradEnd: string;
  marketValue: number;
  weightPct: number;
  unrealizedPnl: number;
  symbols: string[];
}

const UNIFIED_SLICE_STYLES: Record<string, { label: string; color: string; gradStart: string; gradEnd: string }> = {
  CASH: { label: 'LIQUIDITÉS', color: '#1E3A6D', gradStart: '#295294', gradEnd: '#14294F' },
  EQ_TECH: { label: 'TECHNOLOGIE', color: '#F59E0B', gradStart: '#FBBF24', gradEnd: '#D97706' },
  EQ_FIN: { label: 'BANQUES & FINANCE', color: '#3B82F6', gradStart: '#60A5FA', gradEnd: '#2563EB' },
  EQ_COMM: { label: 'TÉLÉCOM & MÉDIAS', color: '#EA580C', gradStart: '#FB923C', gradEnd: '#C2410C' },
  EQ_CONS: { label: 'AGRO & CONSOMMATION', color: '#0E7490', gradStart: '#06B6D4', gradEnd: '#155E75' },
  EQ_HEALTH: { label: 'SANTÉ & PHARMA', color: '#10B981', gradStart: '#34D399', gradEnd: '#059669' },
  EQ_IND: { label: 'INDUSTRIE & ÉNERGIE', color: '#8B5CF6', gradStart: '#A78BFA', gradEnd: '#6D28D9' },
  EQ_ETF: { label: 'INDICES & ETFs', color: '#0284C7', gradStart: '#38BDF8', gradEnd: '#0369A1' },
  EQ_OTHER: { label: 'AUTRES ACTIONS', color: '#64748B', gradStart: '#94A3B8', gradEnd: '#475569' },
  COMMODITY: { label: 'MATIÈRES PREMIÈRES', color: '#EC4899', gradStart: '#F472B6', gradEnd: '#BE185D' },
  FOREX: { label: 'FOREX & DEVISES', color: '#14B8A6', gradStart: '#2DD4BF', gradEnd: '#0F766E' },
  CRYPTO: { label: 'CRYPTOMONNAIES', color: '#A855F7', gradStart: '#C084FC', gradEnd: '#7E22CE' },
  BOND: { label: 'OBLIGATIONS', color: '#6366F1', gradStart: '#818CF8', gradEnd: '#4338CA' },
};

/**
 * Builds unified portfolio slices combining Cash, Equity Domains (Tech, Finance, Conso...),
 * Commodities, Forex, Crypto and Bonds directly into a single flat series.
 */
export function buildContenuSlices(
  summary: PortfolioSummary | null,
  positions: PositionItem[],
  includeCash: boolean
): {
  totalValue: number;
  slices: ContenuSlice[];
} {
  const analysis = buildPortfolioDiversification(summary, positions);
  const totalValue = includeCash ? analysis.totalPortfolioValue : analysis.investedValue;
  const denom = totalValue > 0 ? totalValue : 1;

  const slices: ContenuSlice[] = [];

  if (includeCash && analysis.cashValue > 0) {
    const st = UNIFIED_SLICE_STYLES.CASH;
    slices.push({
      id: 'CASH',
      label: st.label,
      categoryType: 'CASH',
      color: st.color,
      gradStart: st.gradStart,
      gradEnd: st.gradEnd,
      marketValue: analysis.cashValue,
      weightPct: (analysis.cashValue / denom) * 100,
      unrealizedPnl: 0,
      symbols: ['USD'],
    });
  }

  for (const dom of analysis.stockDomains) {
    if (dom.marketValue <= 0) continue;
    const st = UNIFIED_SLICE_STYLES[dom.id] ?? UNIFIED_SLICE_STYLES.EQ_OTHER;
    slices.push({
      id: dom.id,
      label: st.label,
      categoryType: 'EQUITY_DOMAIN',
      color: st.color,
      gradStart: st.gradStart,
      gradEnd: st.gradEnd,
      marketValue: dom.marketValue,
      weightPct: (dom.marketValue / denom) * 100,
      unrealizedPnl: dom.unrealizedPnl,
      symbols: dom.positions.map((p) => p.symbol),
    });
  }

  for (const bId of ['COMMODITY', 'FOREX', 'CRYPTO', 'BOND'] as const) {
    const bucket = analysis.buckets.find((b) => b.id === bId);
    if (!bucket || bucket.marketValue <= 0) continue;
    const st = UNIFIED_SLICE_STYLES[bId];
    slices.push({
      id: bId,
      label: st.label,
      categoryType: 'ASSET_CLASS',
      color: st.color,
      gradStart: st.gradStart,
      gradEnd: st.gradEnd,
      marketValue: bucket.marketValue,
      weightPct: (bucket.marketValue / denom) * 100,
      unrealizedPnl: bucket.unrealizedPnl,
      symbols: bucket.positions.map((p) => p.symbol),
    });
  }

  // Sort slices cleanly descending (keeping Cash prominent if first, or sorted by weight)
  slices.sort((a, b) => b.marketValue - a.marketValue);

  return { totalValue, slices };
}

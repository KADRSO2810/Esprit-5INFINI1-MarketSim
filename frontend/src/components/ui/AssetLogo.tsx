import React, { useState, useEffect, useMemo } from 'react';

export type AssetLogoSize = 'xs' | 'sm' | 'md' | 'lg';

interface AssetLogoProps {
  symbol: string;
  size?: AssetLogoSize;
  className?: string;
}

const SIZE_CLASSES: Record<AssetLogoSize, { box: string; text: string; flag: string; svg: string }> = {
  xs: { box: 'w-4 h-4', text: 'text-[7px]', flag: 'w-2.5 h-2.5', svg: 'w-2.5 h-2.5' },
  sm: { box: 'w-5 h-5', text: 'text-[8px]', flag: 'w-3 h-3', svg: 'w-3 h-3' },
  md: { box: 'w-7 h-7', text: 'text-[10px]', flag: 'w-4 h-4', svg: 'w-4 h-4' },
  lg: { box: 'w-9 h-9', text: 'text-xs', flag: 'w-5 h-5', svg: 'w-5 h-5' },
};

const CRYPTO_SET = new Set([
  'BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'AVAX', 'DOGE', 'ADA', 'DOT', 'MATIC',
  'LINK', 'LTC', 'UNI', 'ATOM', 'NEAR', 'APT', 'ARB', 'OP', 'SHIB', 'TON',
  'PEPE', 'SUI', 'TRX', 'BCH', 'XLM', 'ALGO', 'FIL', 'AAVE', 'POL',
]);

const EQUITY_DOMAINS: Record<string, string> = {
  AAPL: 'apple.com',
  MSFT: 'microsoft.com',
  TSLA: 'tesla.com',
  NVDA: 'nvidia.com',
  AMZN: 'amazon.com',
  GOOGL: 'google.com',
  GOOG: 'google.com',
  META: 'meta.com',
  NFLX: 'netflix.com',
  AMD: 'amd.com',
  INTC: 'intel.com',
  JPM: 'jpmorganchase.com',
  BAC: 'bankofamerica.com',
  GS: 'goldmansachs.com',
  BABA: 'alibaba.com',
  DIS: 'disney.com',
  SPY: 'ssga.com',
  QQQ: 'invesco.com',
  DIA: 'ssga.com',
  BA: 'boeing.com',
  CAT: 'caterpillar.com',
  GE: 'ge.com',
  XOM: 'exxonmobil.com',
  CVX: 'chevron.com',
  JNJ: 'jnj.com',
  PG: 'pg.com',
  PFE: 'pfizer.com',
  V: 'visa.com',
  MA: 'mastercard.com',
  PYPL: 'paypal.com',
  CRM: 'salesforce.com',
  ORCL: 'oracle.com',
  IBM: 'ibm.com',
  UBER: 'uber.com',
  COIN: 'coinbase.com',
  PLTR: 'palantir.com',
  KO: 'coca-cola.com',
  PEP: 'pepsico.com',
  WMT: 'walmart.com',
  NKE: 'nike.com',
  ADBE: 'adobe.com',
  CSCO: 'cisco.com',
  COST: 'costco.com',
  SBUX: 'starbucks.com',
  MCD: 'mcdonalds.com',
  'BRK-B': 'berkshirehathaway.com',
};

const BRAND_COLORS: Record<string, { bg: string; fg: string; border: string }> = {
  BTC: { bg: '#F7931A', fg: '#FFFFFF', border: '#FDBA74' },
  ETH: { bg: '#627EEA', fg: '#FFFFFF', border: '#93C5FD' },
  SOL: { bg: '#0F172A', fg: '#14F195', border: '#14F195' },
  XRP: { bg: '#1E293B', fg: '#38BDF8', border: '#38BDF8' },
  BNB: { bg: '#F3BA2F', fg: '#0F172A', border: '#FDE68A' },
  AVAX: { bg: '#E84142', fg: '#FFFFFF', border: '#FCA5A5' },
  DOGE: { bg: '#C2A633', fg: '#FFFFFF', border: '#FDE047' },
  ADA: { bg: '#0033AD', fg: '#FFFFFF', border: '#60A5FA' },
  DOT: { bg: '#E6007A', fg: '#FFFFFF', border: '#F472B6' },
  MATIC: { bg: '#8247E5', fg: '#FFFFFF', border: '#C4B5FD' },
  LINK: { bg: '#2A5ADA', fg: '#FFFFFF', border: '#93C5FD' },
  LTC: { bg: '#345D9D', fg: '#FFFFFF', border: '#93C5FD' },
  AAPL: { bg: '#1E293B', fg: '#F8FAFC', border: '#94A3B8' },
  MSFT: { bg: '#00A4EF', fg: '#FFFFFF', border: '#7DD3FC' },
  TSLA: { bg: '#CC0000', fg: '#FFFFFF', border: '#FCA5A5' },
  NVDA: { bg: '#76B900', fg: '#FFFFFF', border: '#BEF264' },
  AMZN: { bg: '#FF9900', fg: '#0F172A', border: '#FDE68A' },
  GOOGL: { bg: '#4285F4', fg: '#FFFFFF', border: '#93C5FD' },
  GOOG: { bg: '#4285F4', fg: '#FFFFFF', border: '#93C5FD' },
  META: { bg: '#0668E1', fg: '#FFFFFF', border: '#60A5FA' },
  NFLX: { bg: '#E50914', fg: '#FFFFFF', border: '#FCA5A5' },
  AMD: { bg: '#0F172A', fg: '#F8FAFC', border: '#38BDF8' },
  INTC: { bg: '#0071C5', fg: '#FFFFFF', border: '#7DD3FC' },
  JPM: { bg: '#117ACA', fg: '#FFFFFF', border: '#7DD3FC' },
  BAC: { bg: '#E31837', fg: '#FFFFFF', border: '#FCA5A5' },
  IBM: { bg: '#0F62FE', fg: '#FFFFFF', border: '#93C5FD' },
  XOM: { bg: '#ED1C24', fg: '#FFFFFF', border: '#FCA5A5' },
  KO: { bg: '#F40009', fg: '#FFFFFF', border: '#FCA5A5' },
  DIS: { bg: '#113CCF', fg: '#FFFFFF', border: '#93C5FD' },
  GE: { bg: '#1B5E20', fg: '#FFFFFF', border: '#86EFAC' },
  JNJ: { bg: '#D51900', fg: '#FFFFFF', border: '#FCA5A5' },
  PG: { bg: '#003DA5', fg: '#FFFFFF', border: '#93C5FD' },
  MCD: { bg: '#DA291C', fg: '#FFC72C', border: '#FDE047' },
  BA: { bg: '#0039A6', fg: '#FFFFFF', border: '#93C5FD' },
  CAT: { bg: '#FFCD11', fg: '#0F172A', border: '#FDE047' },
  WMT: { bg: '#0071CE', fg: '#FFC220', border: '#7DD3FC' },
  ORCL: { bg: '#C74634', fg: '#FFFFFF', border: '#FCA5A5' },
  V: { bg: '#1A1F71', fg: '#FFFFFF', border: '#93C5FD' },
  BABA: { bg: '#FF6A00', fg: '#FFFFFF', border: '#FDBA74' },
  SPY: { bg: '#0F766E', fg: '#FFFFFF', border: '#5EEAD4' },
};

const FOREX_META: Record<string, { cc: string; sym: string; bg: string }> = {
  EUR: { cc: 'eu', sym: '€', bg: '#1D4ED8' },
  USD: { cc: 'us', sym: '$', bg: '#047857' },
  GBP: { cc: 'gb', sym: '£', bg: '#6D28D9' },
  JPY: { cc: 'jp', sym: '¥', bg: '#BE123C' },
  CHF: { cc: 'ch', sym: 'Fr', bg: '#DC2626' },
  AUD: { cc: 'au', sym: 'A$', bg: '#0369A1' },
  CAD: { cc: 'ca', sym: 'C$', bg: '#E11D48' },
  NZD: { cc: 'nz', sym: 'N$', bg: '#0F766E' },
};

const FOREX_FIAT_SET = new Set(Object.keys(FOREX_META));

type CommodityKind = 'gold' | 'silver' | 'oil' | 'gas' | 'copper' | 'agri';

const COMMODITY_MAP: Record<string, { kind: CommodityKind; tag: string; bg: string; border: string; fg: string }> = {
  GLD: { kind: 'gold', tag: 'Au', bg: 'linear-gradient(135deg,#F59E0B,#B45309)', border: '#FDE68A', fg: '#FFFBEB' },
  'GC=F': { kind: 'gold', tag: 'Au', bg: 'linear-gradient(135deg,#F59E0B,#B45309)', border: '#FDE68A', fg: '#FFFBEB' },
  SLV: { kind: 'silver', tag: 'Ag', bg: 'linear-gradient(135deg,#94A3B8,#475569)', border: '#E2E8F0', fg: '#FFFFFF' },
  'SI=F': { kind: 'silver', tag: 'Ag', bg: 'linear-gradient(135deg,#94A3B8,#475569)', border: '#E2E8F0', fg: '#FFFFFF' },
  USO: { kind: 'oil', tag: 'WTI', bg: 'linear-gradient(135deg,#334155,#0F172A)', border: '#FB923C', fg: '#FDBA74' },
  'CL=F': { kind: 'oil', tag: 'WTI', bg: 'linear-gradient(135deg,#334155,#0F172A)', border: '#FB923C', fg: '#FDBA74' },
  BNO: { kind: 'oil', tag: 'BRN', bg: 'linear-gradient(135deg,#881337,#4C0519)', border: '#FDA4AF', fg: '#FFE4E6' },
  'BZ=F': { kind: 'oil', tag: 'BRN', bg: 'linear-gradient(135deg,#881337,#4C0519)', border: '#FDA4AF', fg: '#FFE4E6' },
  UNG: { kind: 'gas', tag: 'NG', bg: 'linear-gradient(135deg,#0284C7,#0E7490)', border: '#67E8F9', fg: '#ECFEFF' },
  'NG=F': { kind: 'gas', tag: 'NG', bg: 'linear-gradient(135deg,#0284C7,#0E7490)', border: '#67E8F9', fg: '#ECFEFF' },
  CPER: { kind: 'copper', tag: 'Cu', bg: 'linear-gradient(135deg,#EA580C,#9A3412)', border: '#FDBA74', fg: '#FFF7ED' },
  'HG=F': { kind: 'copper', tag: 'Cu', bg: 'linear-gradient(135deg,#EA580C,#9A3412)', border: '#FDBA74', fg: '#FFF7ED' },
  DBA: { kind: 'agri', tag: 'AG', bg: 'linear-gradient(135deg,#16A34A,#15803D)', border: '#86EFAC', fg: '#F0FDF4' },
  'ZW=F': { kind: 'agri', tag: 'BLÉ', bg: 'linear-gradient(135deg,#CA8A04,#854D0E)', border: '#FEF08A', fg: '#FEFCE8' },
  'ZC=F': { kind: 'agri', tag: 'MAÏS', bg: 'linear-gradient(135deg,#EAB308,#A16207)', border: '#FEF08A', fg: '#FEFCE8' },
};

const BOND_MAP: Record<string, { label: string; bg: string; border: string }> = {
  TLT: { label: '20Y', bg: 'linear-gradient(135deg,#3730A3,#1E1B4B)', border: '#A5B4FC' },
  IEF: { label: '10Y', bg: 'linear-gradient(135deg,#4338CA,#312E81)', border: '#A5B4FC' },
  SHY: { label: '2Y', bg: 'linear-gradient(135deg,#4F46E5,#3730A3)', border: '#C7D2FE' },
  BND: { label: 'BND', bg: 'linear-gradient(135deg,#1E3A8A,#172554)', border: '#93C5FD' },
  LQD: { label: 'IG', bg: 'linear-gradient(135deg,#6D28D9,#4C1D95)', border: '#DDD6FE' },
  HYG: { label: 'HY', bg: 'linear-gradient(135deg,#9333EA,#581C87)', border: '#E9D5FF' },
  TIP: { label: 'TIP', bg: 'linear-gradient(135deg,#0F766E,#134E4A)', border: '#5EEAD4' },
  '^TNX': { label: '10Y', bg: 'linear-gradient(135deg,#3730A3,#1E3A8A)', border: '#A5B4FC' },
  '^TYX': { label: '30Y', bg: 'linear-gradient(135deg,#312E81,#1E1B4B)', border: '#C7D2FE' },
  '^FVX': { label: '5Y', bg: 'linear-gradient(135deg,#4338CA,#3730A3)', border: '#A5B4FC' },
  '^IRX': { label: '3M', bg: 'linear-gradient(135deg,#4F46E5,#312E81)', border: '#C7D2FE' },
};

const INDEX_MAP: Record<string, { label: string; cc?: string; bg: string; border: string }> = {
  '^GSPC': { label: '500', cc: 'us', bg: 'linear-gradient(135deg,#0284C7,#1E3A8A)', border: '#7DD3FC' },
  '^IXIC': { label: 'NDX', cc: 'us', bg: 'linear-gradient(135deg,#4F46E5,#0284C7)', border: '#A5B4FC' },
  '^DJI': { label: 'DOW', cc: 'us', bg: 'linear-gradient(135deg,#1D4ED8,#0F172A)', border: '#93C5FD' },
  '^N225': { label: '225', cc: 'jp', bg: 'linear-gradient(135deg,#BE123C,#881337)', border: '#FDA4AF' },
  '^FTSE': { label: '100', cc: 'gb', bg: 'linear-gradient(135deg,#6D28D9,#312E81)', border: '#C4B5FD' },
  '^GDAXI': { label: 'DAX', cc: 'de', bg: 'linear-gradient(135deg,#B45309,#1E293B)', border: '#FDE68A' },
  '^FCHI': { label: 'CAC', cc: 'fr', bg: 'linear-gradient(135deg,#2563EB,#1E3A8A)', border: '#93C5FD' },
};

export function parseAssetSymbol(rawSymbol: string): {
  base: string;
  quote?: string;
  isCrypto: boolean;
  isForex: boolean;
} {
  const upper = (rawSymbol || '').trim().toUpperCase();
  const hasExchange = upper.includes(':');
  const afterExchange = hasExchange ? upper.split(':')[1] || upper : upper;

  // Yahoo Forex format `EURUSD=X`
  if (!hasExchange && /^[A-Z]{6}=X$/.test(afterExchange)) {
    const b = afterExchange.slice(0, 3);
    const q = afterExchange.slice(3, 6);
    if (FOREX_FIAT_SET.has(b) && FOREX_FIAT_SET.has(q)) {
      return { base: b, quote: q, isCrypto: false, isForex: true };
    }
  }

  const slashParts = afterExchange.split('/');
  const isForex =
    !hasExchange &&
    slashParts.length === 2 &&
    FOREX_FIAT_SET.has(slashParts[0]) &&
    FOREX_FIAT_SET.has(slashParts[1]);

  if (isForex) {
    return { base: slashParts[0], quote: slashParts[1], isCrypto: false, isForex: true };
  }

  let base = afterExchange.split('-')[0].split('/')[0];
  if (
    hasExchange ||
    base.endsWith('USDT') ||
    base.endsWith('USDC') ||
    base.endsWith('BUSD') ||
    (base.endsWith('USD') && base.length > 5)
  ) {
    base = base.replace(/(USDT|USDC|BUSD|EUR|USD)$/, '');
  }

  const isCrypto =
    hasExchange ||
    CRYPTO_SET.has(base) ||
    upper.endsWith('USDT') ||
    (upper.endsWith('-USD') && CRYPTO_SET.has(base));

  return { base: base || upper, isCrypto, isForex: false };
}

function buildLogoCandidates(symbol: string): { urls: string[]; base: string; isCrypto: boolean } {
  const { base, isCrypto } = parseAssetSymbol(symbol);
  const lower = base.toLowerCase();

  if (isCrypto) {
    return {
      base,
      isCrypto,
      urls: [
        `https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/${lower}.png`,
        `https://assets.coincap.io/assets/icons/${lower}@2x.png`,
        `https://raw.githubusercontent.com/ErikThiart/cryptocurrency-icons/master/128/${lower}.png`,
      ],
    };
  }

  const upper = symbol.trim().toUpperCase();
  const domain = EQUITY_DOMAINS[upper] || EQUITY_DOMAINS[base];
  const urls = [`https://assets.parqet.com/logos/symbol/${encodeURIComponent(base)}?format=png`];
  if (domain) {
    urls.push(`https://www.google.com/s2/favicons?domain=${domain}&sz=128`);
  }

  return { base, isCrypto, urls };
}

const ForexDualFlagBadge: React.FC<{
  base: string;
  quote: string;
  size: AssetLogoSize;
  className: string;
}> = ({ base, quote, size, className }) => {
  const [baseErr, setBaseErr] = useState(false);
  const [quoteErr, setQuoteErr] = useState(false);
  const bMeta = FOREX_META[base] || { cc: '', sym: base.slice(0, 2), bg: '#0284C7' };
  const qMeta = FOREX_META[quote] || { cc: '', sym: quote.slice(0, 2), bg: '#059669' };
  const dim = SIZE_CLASSES[size];

  return (
    <span
      className={`keep-dark relative inline-flex items-center justify-center rounded-full shrink-0 bg-slate-900/90 border border-sky-400/35 shadow-sm ${dim.box} ${className}`}
      title={`${base}/${quote}`}
    >
      {/* Top-left base currency flag */}
      <span
        className={`absolute top-[1px] left-[1px] rounded-full overflow-hidden border border-white/70 flex items-center justify-center ${dim.flag}`}
        style={{ backgroundColor: bMeta.bg }}
      >
        {!baseErr && bMeta.cc ? (
          <img
            src={`https://flagcdn.com/w40/${bMeta.cc}.png`}
            alt={base}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setBaseErr(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <span className="text-[7px] font-black text-white leading-none">{bMeta.sym}</span>
        )}
      </span>
      {/* Bottom-right quote currency flag */}
      <span
        className={`absolute bottom-[1px] right-[1px] rounded-full overflow-hidden border border-white/80 flex items-center justify-center shadow ${dim.flag}`}
        style={{ backgroundColor: qMeta.bg }}
      >
        {!quoteErr && qMeta.cc ? (
          <img
            src={`https://flagcdn.com/w40/${qMeta.cc}.png`}
            alt={quote}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setQuoteErr(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <span className="text-[7px] font-black text-white leading-none">{qMeta.sym}</span>
        )}
      </span>
    </span>
  );
};

const CommodityVectorIcon: React.FC<{ kind: CommodityKind; className: string }> = ({ kind, className }) => {
  switch (kind) {
    case 'gold':
    case 'silver':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="M5 17L7.5 11H16.5L19 17H5Z" fill="currentColor" fillOpacity="0.28" />
          <path d="M7.5 11L9.5 7H14.5L16.5 11" />
          <path d="M3 17H21" strokeLinecap="round" />
        </svg>
      );
    case 'oil':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor">
          <path d="M12 2.5C12 2.5 6 10 6 14.5C6 17.81 8.69 20.5 12 20.5C15.31 20.5 18 17.81 18 14.5C18 10 12 2.5 12 2.5ZM10.2 16.5C9.4 15.9 9 14.9 9.1 13.8C9.2 13.3 9.7 13.1 10 13.5C10.5 14.2 11.1 14.9 11.7 15.5C12.1 15.9 11.6 16.9 10.2 16.5Z" />
        </svg>
      );
    case 'gas':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor">
          <path d="M12.5 2.5C12.5 2.5 16.8 6.8 16.8 11.3C16.8 14.8 14.5 17.5 12 19.5C9.5 17.5 7.2 14.8 7.2 11.3C7.2 9.2 8.2 7.2 9.4 5.8C9.4 7.3 10.3 8.4 11.2 8.8C10.9 6.6 11.6 4.1 12.5 2.5Z" />
        </svg>
      );
    case 'copper':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2">
          <polygon points="12,3 20,7.5 20,16.5 12,21 4,16.5 4,7.5" fill="currentColor" fillOpacity="0.22" />
          <circle cx="12" cy="12" r="3" fill="currentColor" />
        </svg>
      );
    case 'agri':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M12 20V5" />
          <path d="M12 9C9 9 7 7 7 4.5C9.5 4.5 12 6.5 12 9Z" fill="currentColor" fillOpacity="0.3" />
          <path d="M12 13C15 13 17 11 17 8.5C14.5 8.5 12 10.5 12 13Z" fill="currentColor" fillOpacity="0.3" />
          <path d="M12 16C9 16 7 14 7 11.5C9.5 11.5 12 13.5 12 16Z" fill="currentColor" fillOpacity="0.3" />
        </svg>
      );
  }
};

export const AssetLogo: React.FC<AssetLogoProps> = ({
  symbol,
  size = 'md',
  className = '',
}) => {
  const upper = (symbol || '').trim().toUpperCase();
  const parsed = useMemo(() => parseAssetSymbol(symbol), [symbol]);
  const { urls, base, isCrypto } = useMemo(() => buildLogoCandidates(symbol), [symbol]);
  const [urlIndex, setUrlIndex] = useState(0);

  useEffect(() => {
    setUrlIndex(0);
  }, [symbol]);

  const dim = SIZE_CLASSES[size];

  // 1. Forex dual overlapping country flags
  if (parsed.isForex && parsed.quote) {
    return (
      <ForexDualFlagBadge
        base={parsed.base}
        quote={parsed.quote}
        size={size}
        className={className}
      />
    );
  }

  // 2. Commodities bespoke metallic/natural emblem
  const commodity = COMMODITY_MAP[upper];
  if (commodity) {
    return (
      <span
        className={`keep-dark inline-flex items-center justify-center rounded-full shrink-0 border shadow-sm ${dim.box} ${className}`}
        style={{ background: commodity.bg, borderColor: commodity.border, color: commodity.fg }}
        title={symbol}
      >
        <CommodityVectorIcon kind={commodity.kind} className={dim.svg} />
      </span>
    );
  }

  // 3. Sovereign Bonds & Fixed Income Treasury emblem
  const bond = BOND_MAP[upper];
  if (bond) {
    return (
      <span
        className={`keep-dark inline-flex items-center justify-center rounded-full shrink-0 border font-mono font-black tracking-tighter text-white shadow-sm ${dim.box} ${dim.text} ${className}`}
        style={{ background: bond.bg, borderColor: bond.border }}
        title={symbol}
      >
        {size === 'lg' ? (
          <span className="flex flex-col items-center leading-none">
            <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 mb-0.5 text-indigo-200" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3 10h18M5 10v8M10 10v8M14 10v8M19 10v8M2 18h20M12 3l9 5H3l9-5z" />
            </svg>
            <span className="text-[7px] font-black text-white">{bond.label}</span>
          </span>
        ) : (
          bond.label
        )}
      </span>
    );
  }

  // 4. Stock Market Indices emblem
  const idxMeta = INDEX_MAP[upper];
  if (idxMeta) {
    return (
      <span
        className={`keep-dark inline-flex items-center justify-center rounded-full shrink-0 border font-mono font-black tracking-tighter text-white shadow-sm ${dim.box} ${dim.text} ${className}`}
        style={{ background: idxMeta.bg, borderColor: idxMeta.border }}
        title={symbol}
      >
        {idxMeta.label}
      </span>
    );
  }

  // 5. Real Crypto & Stock company logos
  const activeUrl = urlIndex < urls.length ? urls[urlIndex] : null;
  const brand = BRAND_COLORS[base];

  if (activeUrl) {
    return (
      <span
        className={`relative inline-flex items-center justify-center rounded-full shrink-0 overflow-hidden border ${
          isCrypto
            ? 'keep-dark bg-[#0B1220] border-slate-700/70'
            : 'bg-white border-slate-200/80 p-[2px]'
        } ${dim.box} ${className}`}
        title={symbol}
      >
        <img
          src={activeUrl}
          alt={base}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setUrlIndex((idx) => idx + 1)}
          className="w-full h-full object-contain rounded-full"
        />
      </span>
    );
  }

  // 6. Fallback styled monogram badge with signature brand color
  const fallbackBg = brand?.bg ?? (isCrypto ? '#7C3AED' : '#0284C7');
  const fallbackFg = brand?.fg ?? '#FFFFFF';
  const fallbackBorder = brand?.border ?? '#38BDF8';
  const letters = base.replace(/[^A-Z0-9]/g, '').slice(0, 3) || '?';

  return (
    <span
      className={`keep-dark inline-flex items-center justify-center rounded-full shrink-0 font-mono font-bold tracking-tighter border select-none ${dim.box} ${dim.text} ${className}`}
      style={{
        backgroundColor: fallbackBg,
        color: fallbackFg,
        borderColor: fallbackBorder,
      }}
      title={symbol}
    >
      {letters}
    </span>
  );
};

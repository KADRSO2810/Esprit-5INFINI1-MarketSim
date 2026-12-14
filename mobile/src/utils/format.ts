export type AssetCategory = 'CRYPTO' | 'EQUITY' | 'OTHER';

const ASSET_NAMES: Record<string, string> = {
  'BINANCE:BTCUSDT': 'Bitcoin',
  'BINANCE:ETHUSDT': 'Ethereum',
  'BINANCE:SOLUSDT': 'Solana',
  'BINANCE:BNBUSDT': 'BNB',
  'BINANCE:XRPUSDT': 'XRP',
  'BINANCE:ADAUSDT': 'Cardano',
  'BINANCE:AVAXUSDT': 'Avalanche',
  'BINANCE:DOGEUSDT': 'Dogecoin',
  'BINANCE:DOTUSDT': 'Polkadot',
  'BINANCE:LINKUSDT': 'Chainlink',
  'BINANCE:LTCUSDT': 'Litecoin',
  'BINANCE:MATICUSDT': 'Polygon',
  AAPL: 'Apple Inc.',
  MSFT: 'Microsoft',
  NVDA: 'NVIDIA',
  TSLA: 'Tesla',
  AMZN: 'Amazon',
  GOOGL: 'Alphabet',
  META: 'Meta Platforms',
  NFLX: 'Netflix',
  AMD: 'AMD',
  INTC: 'Intel',
  JPM: 'JPMorgan Chase',
  BABA: 'Alibaba',
  DIS: 'Walt Disney',
};

export function getAssetCategory(symbol: string): AssetCategory {
  if (!symbol) return 'OTHER';
  if (symbol.toUpperCase().startsWith('BINANCE:')) return 'CRYPTO';
  return 'EQUITY';
}

export function formatDisplaySymbol(symbol: string): string {
  if (!symbol) return '';
  if (symbol.toUpperCase().startsWith('BINANCE:')) {
    const raw = symbol.slice(8);
    if (raw.endsWith('USDT')) {
      return `${raw.slice(0, -4)}/USDT`;
    }
    return raw;
  }
  return symbol;
}

export function getAssetName(symbol: string): string {
  return ASSET_NAMES[symbol] ?? formatDisplaySymbol(symbol);
}

export function formatPrice(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const abs = Math.abs(value);
  if (abs === 0) return '$0.00';
  if (abs < 1) return `$${value.toFixed(4)}`;
  if (abs < 10) return `$${value.toFixed(3)}`;
  return `$${value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCurrency(value: number | null | undefined, signed = false): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const sign = signed ? (value > 0 ? '+' : value < 0 ? '-' : '') : value < 0 ? '-' : '';
  const abs = Math.abs(value);
  return `${sign}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPercent(value: number | null | undefined, signed = true): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '0.00%';
  const sign = signed && value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

export function formatQuantity(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '0';
  if (Math.abs(value) >= 1) {
    return Number(value.toFixed(4)).toString();
  }
  return Number(value.toFixed(6)).toString();
}

export function formatShortTime(ts?: string | null): string {
  if (!ts) return '';
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export function formatShortDateTime(ts?: string | null): string {
  if (!ts) return '';
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

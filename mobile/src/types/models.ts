// ── Auth & Utilisateur ───────────────────────────────────────────────────────

export interface UserProfile {
  id: number;
  email: string;
  pseudo?: string;
  role: 'USER' | 'ADMIN';
  emailVerified?: boolean;
  authProvider?: string;
}

export interface LoginResponse {
  accessToken: string;
  tokenType?: string;
}

export interface ForgotPasswordResponse {
  sent: boolean;
  smtpSent: boolean;
  message: string;
  devResetCode?: string | null;
  devResetToken?: string | null;
}

export interface SimpleMessageResponse {
  success: boolean;
  message: string;
}

export interface MailOutboxItem {
  id: number;
  recipientEmail: string;
  mailType: string;
  subject: string;
  plainPreview?: string | null;
  deliveryStatus: string;
  createdAt: string;
}

export interface UserMailboxResponse {
  smtpConfigured: boolean;
  emailVerified: boolean;
  emails: MailOutboxItem[];
}

export interface ModerationNotice {
  type: 'SESSION_KICKED' | 'ACCOUNT_BANNED' | 'SESSION_EXPIRED';
  message: string;
  reason?: string;
  bannedUntil?: string | null;
}

// ── Données Marché & Bougies ─────────────────────────────────────────────────

export interface MarketQuote {
  symbol: string;
  price: number;
  change24hPct?: number;
  previousClose?: number;
  ts: string;
  source: string;
}

export interface LiveQuote extends MarketQuote {
  change?: number;
  changePercent?: number;
  flash?: 'up' | 'down' | null;
}

export interface CandleItem {
  symbol: string;
  resolution: string;
  ts: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SlTpTriggerEvent {
  userId: number;
  sessionId: number;
  symbol: string;
  triggerType: 'STOP_LOSS' | 'TAKE_PROFIT';
  triggerPrice: number;
  executionPrice: number;
  quantity: number;
  realizedPnl: number;
  cashAfter: number;
  message: string;
  timestamp: string;
}

// ── Portefeuille, Ordres & Risque ────────────────────────────────────────────

export interface PortfolioSummary {
  cash: number;
  equity: number;
  unrealizedPnl: number;
  realizedPnl: number;
  positionsCount: number;
  updatedAt: string;
}

export interface PositionItem {
  symbol: string;
  quantity: number;
  avgPrice: number;
  lastPrice: number;
  marketValue: number;
  unrealizedPnl: number;
  unrealizedPnlPercent: number;
  stopLoss?: number | null;
  takeProfit?: number | null;
  potentialLoss?: number | null;
  potentialProfit?: number | null;
  riskRewardRatio?: number | null;
  slTpStatus?: string;
}

export interface TradeItem {
  id: number;
  symbol: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  price: number;
  fee: number;
  realizedPnl: number | null;
  tradeReason?: string | null;
  ts: string;
}

export interface OrderFill {
  status: string;
  symbol: string;
  side: string;
  quantity: number;
  price: number;
  fee: number;
  realizedPnl: number | null;
  cashAfter: number;
  stopLoss?: number | null;
  takeProfit?: number | null;
  tradeReason?: string | null;
}

export interface OrderBookEntry {
  price: number;
  quantity: number;
  total: number;
  depthPercentage: number;
  orderCount: number;
}

export interface OrderBook {
  symbol: string;
  lastPrice: number;
  bestBid: number;
  bestAsk: number;
  spread: number;
  spreadPercentage: number;
  bids: OrderBookEntry[];
  asks: OrderBookEntry[];
  totalBidVolume: number;
  totalAskVolume: number;
  timestamp: string;
  assetClass: string;
}

export interface LimitOrder {
  id: number;
  symbol: string;
  side: 'BUY' | 'SELL';
  orderType: 'LIMIT';
  quantity: number;
  limitPrice: number;
  stopLoss?: number | null;
  takeProfit?: number | null;
  status: 'PENDING' | 'FILLED' | 'CANCELLED';
  createdAt: string;
}

export interface RiskMetrics {
  var95: number | null;
  maxDrawdown: number | null;
  portfolioEquity: number;
  quoteWindowUsed: number;
  snapshotWindowUsed: number;
  exposureBySymbol: Array<{ symbol: string; weight: number; marketValue: number }>;
  message: string | null;
}

export interface PreTradeRiskResponse {
  decision: 'APPROVED' | 'WARNING' | 'REJECTED';
  orderNotional: number;
  currentCash: number;
  cashAfter: number;
  portfolioEquity: number;
  newPortfolioExposurePct: number;
  newAssetExposurePct: number;
  riskRewardRatio?: number | null;
  suggestedMaxQuantity: number;
  reasons: string[];
  warnings: string[];
  rejections: string[];
}

// ── Signaux IA Experts & Actualités ──────────────────────────────────────────

export interface DailyTopPick {
  rank: number;
  symbol: string;
  cleanSymbol: string;
  assetName: string;
  assetClass: string;
  currentPrice: number;
  dailyChangePct: number;
  expectedReturnPct: number;
  confidenceScore: number;
  recommendation: string;
  catalyst: string;
  pattern: string;
  timeframe: string;
  targetPrice: number;
  stopLoss: number;
  riskRewardRatio?: number;
}

export interface ExpertSignal {
  id: string;
  symbol: string;
  assetName: string;
  assetClass: string;
  side: 'BUY' | 'SELL';
  entryPrice: number;
  currentPrice: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  takeProfit3: number;
  riskRewardRatio: number;
  confidenceScore: number;
  qualityGrade: string;
  technicalThesis: string;
  fundamentalCatalyst: string;
  riskManagementRule: string;
  indicatorsUsed: string[];
  status: string;
  recommendedPositionSizePct?: number;
  currentProfitPct?: number;
  detectedPattern?: string;
  beginnerAdvice?: string;
  setupType?: string;
  createdAt?: string;
}

export interface MarketHealth {
  nyseOpen: boolean;
  nyseStatusLabel: string;
  marketRegime: string;
  isStableForTrading: boolean;
  goldStatus: string;
  advisoryMessage: string;
  activeSignalsCount: number;
  overallWinRate: number;
  averageRiskReward: number;
  evaluatedAt: string;
  isWeekendSession: boolean;
  sessionActiveMarket: string;
  bestSignalOfDay?: DailyTopPick;
  dailyTopPredictions: DailyTopPick[];
}

export interface NewsArticle {
  id: number;
  symbol: string;
  headline: string;
  summary?: string;
  url: string;
  source?: string;
  imageUrl?: string;
  publishedAt: string;
  sentiment?: {
    model: string;
    label: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
    score: number;
    xai?: {
      topTokens?: Array<{ token: string; weight: number; direction?: string }>;
    };
  };
}

// ── Alertes de Prix Mobiles Natives ──────────────────────────────────────────

export interface PriceAlert {
  id: string;
  symbol: string;
  targetPrice: number;
  direction: 'ABOVE' | 'BELOW';
  active: boolean;
  triggeredAt?: string | null;
  createdAt: string;
}

// ── Pré-remplissage ticket depuis un Signal IA ou Marché ────────────────────

export interface TradeTicketPreset {
  symbol: string;
  side?: 'BUY' | 'SELL';
  stopLoss?: number | null;
  takeProfit?: number | null;
  limitPrice?: number | null;
  sourceLabel?: string;
}

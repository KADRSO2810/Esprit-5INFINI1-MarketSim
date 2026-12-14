import { apiClient } from './client';
import { cachedFetch, invalidateCache } from '../services/apiCache';
import type {
  CandleItem,
  ExpertSignal,
  ForgotPasswordResponse,
  LimitOrder,
  LoginResponse,
  MarketHealth,
  MarketQuote,
  NewsArticle,
  OrderBook,
  OrderFill,
  PortfolioSummary,
  PositionItem,
  PreTradeRiskResponse,
  RiskMetrics,
  SimpleMessageResponse,
  TradeItem,
  UserMailboxResponse,
  UserProfile,
} from '../types/models';

// ── Santé & Auth ─────────────────────────────────────────────────────────────

export async function checkApiHealth(): Promise<{ status: string }> {
  const res = await apiClient.get<{ status: string }>('/api/health');
  return res.data;
}

export async function loginUser(email: string, password: string): Promise<LoginResponse> {
  const res = await apiClient.post<LoginResponse>('/api/auth/login', {
    email: email.trim().toLowerCase(),
    password,
  });
  return res.data;
}

export async function registerUser(
  email: string,
  pseudo: string,
  password: string
): Promise<{ id: number; email: string; pseudo?: string }> {
  const res = await apiClient.post<{ id: number; email: string; pseudo?: string }>(
    '/api/auth/register',
    {
      email: email.trim().toLowerCase(),
      pseudo: pseudo.trim().replace(/^@/, ''),
      password,
    }
  );
  return res.data;
}

export async function checkPseudoAvailability(
  pseudo: string
): Promise<{ pseudo: string; available: boolean }> {
  const res = await apiClient.get<{ pseudo: string; available: boolean }>(
    '/api/auth/check-pseudo',
    { params: { pseudo } }
  );
  return res.data;
}

export async function getMe(): Promise<UserProfile> {
  const res = await apiClient.get<UserProfile>('/api/me');
  return res.data;
}

export async function forgotPassword(email: string): Promise<ForgotPasswordResponse> {
  const res = await apiClient.post<ForgotPasswordResponse>('/api/auth/forgot-password', {
    email: email.trim().toLowerCase(),
  });
  return res.data;
}

export async function resetPassword(payload: {
  email: string;
  code: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<SimpleMessageResponse> {
  const res = await apiClient.post<SimpleMessageResponse>('/api/auth/reset-password', payload);
  return res.data;
}

export async function changePassword(payload: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<SimpleMessageResponse> {
  const res = await apiClient.post<SimpleMessageResponse>('/api/auth/change-password', payload);
  return res.data;
}

export interface GoogleLoginResponse {
  needsPseudo: boolean;
  email: string;
  displayName?: string;
  suggestedPseudo?: string;
  accessToken?: string;
  tokenType?: string;
  pseudo?: string;
  role?: 'USER' | 'ADMIN';
}

export interface GoogleResetVerifyResponse {
  resetToken: string;
  email: string;
  pseudo?: string;
  displayName?: string;
  message: string;
}

export async function loginWithGoogle(payload: {
  idToken: string;
  pseudo?: string;
}): Promise<GoogleLoginResponse> {
  const res = await apiClient.post<GoogleLoginResponse>('/api/auth/google', payload);
  return res.data;
}

export async function verifyGoogleForPasswordReset(
  idToken: string
): Promise<GoogleResetVerifyResponse> {
  const res = await apiClient.post<GoogleResetVerifyResponse>(
    '/api/auth/forgot-password/google',
    { idToken }
  );
  return res.data;
}

export async function resetPasswordWithToken(payload: {
  token: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<SimpleMessageResponse> {
  const res = await apiClient.post<SimpleMessageResponse>('/api/auth/reset-password', payload);
  return res.data;
}

export async function getMyEmails(): Promise<UserMailboxResponse> {
  const res = await apiClient.get<UserMailboxResponse>('/api/mail/mine');
  return res.data;
}

// ── Données Marché & Bougies ─────────────────────────────────────────────────

export async function getLastQuotes(): Promise<MarketQuote[]> {
  const res = await apiClient.get<MarketQuote[]>('/api/market/last-quotes');
  return res.data;
}

export async function getWatchlist(): Promise<string[]> {
  const res = await apiClient.get<{ symbols: string[] }>('/api/market/watchlist');
  return res.data.symbols || [];
}

export async function updateWatchlist(symbols: string[]): Promise<string[]> {
  const res = await apiClient.post<{ symbols: string[] }>('/api/market/watchlist', { symbols });
  return res.data.symbols || [];
}

export async function getCandles(
  symbol: string,
  resolution = '15',
  refresh = false
): Promise<CandleItem[]> {
  return cachedFetch(
    `candles:${symbol}:${resolution}`,
    async () => {
      const res = await apiClient.get<CandleItem[]>('/api/market/candles', {
        params: { symbol, resolution, refresh },
      });
      return res.data;
    },
    { freshTtlMs: 60_000, forceRefresh: refresh }
  );
}

export async function getOrderBook(symbol: string): Promise<OrderBook> {
  return cachedFetch(
    `orderbook:${symbol}`,
    async () => {
      const res = await apiClient.get<OrderBook>('/api/orders/orderbook', {
        params: { symbol },
      });
      return res.data;
    },
    { freshTtlMs: 8_000 }
  );
}

// ── Trading, Portefeuille & Risque ───────────────────────────────────────────

export async function getPortfolioSummary(sessionId = 0): Promise<PortfolioSummary> {
  const res = await apiClient.get<PortfolioSummary>('/api/portfolio/summary', {
    params: { sessionId },
  });
  return res.data;
}

export async function getPositions(sessionId = 0, forceRefresh = false): Promise<PositionItem[]> {
  return cachedFetch(
    `positions:${sessionId}`,
    async () => {
      const res = await apiClient.get<PositionItem[]>('/api/portfolio/positions', {
        params: { sessionId },
      });
      return res.data;
    },
    { freshTtlMs: 15_000, forceRefresh }
  );
}

export async function getTrades(
  limit = 40,
  sessionId = 0,
  forceRefresh = false
): Promise<TradeItem[]> {
  return cachedFetch(
    `trades:${sessionId}:${limit}`,
    async () => {
      const res = await apiClient.get<TradeItem[]>('/api/portfolio/trades', {
        params: { limit, sessionId },
      });
      return res.data;
    },
    { freshTtlMs: 30_000, forceRefresh }
  );
}

export async function getPendingOrders(
  sessionId = 0,
  forceRefresh = false
): Promise<LimitOrder[]> {
  return cachedFetch(
    `pending:${sessionId}`,
    async () => {
      const res = await apiClient.get<LimitOrder[]>('/api/orders/pending', {
        params: { sessionId },
      });
      return res.data;
    },
    { freshTtlMs: 15_000, forceRefresh }
  );
}

export async function cancelPendingOrder(orderId: number): Promise<void> {
  await apiClient.delete(`/api/orders/pending/${orderId}`);
  invalidateCache('pending:');
  invalidateCache('wallet:');
}

export async function placeOrder(params: {
  symbol: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  orderType: 'MARKET' | 'LIMIT';
  limitPrice?: number | null;
  stopLoss?: number | null;
  takeProfit?: number | null;
  sessionId?: number;
}): Promise<OrderFill> {
  const payload: Record<string, unknown> = {
    symbol: params.symbol,
    side: params.side,
    quantity: params.quantity,
    orderType: params.orderType,
  };
  if (params.stopLoss && params.stopLoss > 0) payload.stopLoss = params.stopLoss;
  if (params.takeProfit && params.takeProfit > 0) payload.takeProfit = params.takeProfit;
  if (params.orderType === 'LIMIT' && params.limitPrice && params.limitPrice > 0) {
    payload.limitPrice = params.limitPrice;
  }

  const res = await apiClient.post<OrderFill>('/api/orders/market', payload, {
    params: { sessionId: params.sessionId ?? 0 },
  });
  invalidateCache('positions:');
  invalidateCache('pending:');
  invalidateCache('trades:');
  invalidateCache('risk:');
  invalidateCache('wallet:');
  return res.data;
}

export async function updateSlTp(
  symbol: string,
  stopLoss: number | null,
  takeProfit: number | null,
  sessionId = 0
): Promise<PositionItem> {
  const res = await apiClient.put<PositionItem>(
    `/api/portfolio/positions/${encodeURIComponent(symbol)}/sl-tp`,
    { stopLoss, takeProfit },
    { params: { sessionId } }
  );
  invalidateCache('positions:');
  return res.data;
}

export async function removeSlTp(symbol: string, sessionId = 0): Promise<PositionItem> {
  const res = await apiClient.delete<PositionItem>(
    `/api/portfolio/positions/${encodeURIComponent(symbol)}/sl-tp`,
    { params: { sessionId } }
  );
  invalidateCache('positions:');
  return res.data;
}

export async function getRiskMetrics(forceRefresh = false): Promise<RiskMetrics> {
  return cachedFetch(
    'risk:metrics',
    async () => {
      const res = await apiClient.get<RiskMetrics>('/api/risk/metrics');
      return res.data;
    },
    { freshTtlMs: 45_000, forceRefresh }
  );
}

export async function assessPreTradeRisk(payload: {
  symbol: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  price?: number | null;
  stopLoss?: number | null;
  takeProfit?: number | null;
}): Promise<PreTradeRiskResponse> {
  const res = await apiClient.post<PreTradeRiskResponse>('/api/risk/pre-trade-assessment', {
    ...payload,
    sessionId: 0,
  });
  return res.data;
}

// ── Signaux IA Experts & Actualités ──────────────────────────────────────────

export async function getMarketHealth(forceRefresh = false): Promise<MarketHealth> {
  return cachedFetch(
    'signals:health',
    async () => {
      const res = await apiClient.get<MarketHealth>('/api/signals/health');
      return res.data;
    },
    { freshTtlMs: 120_000, persist: true, forceRefresh }
  );
}

export async function getActiveSignals(forceRefresh = false): Promise<ExpertSignal[]> {
  return cachedFetch(
    'signals:active',
    async () => {
      const res = await apiClient.get<ExpertSignal[]>('/api/signals/active');
      return res.data;
    },
    { freshTtlMs: 120_000, persist: true, forceRefresh }
  );
}

export async function scanSignals(
  assetFilter: 'ALL' | 'TOP' | 'CRYPTO' | 'STOCKS' | 'GOLD' = 'ALL'
): Promise<ExpertSignal[]> {
  const res = await apiClient.post<ExpertSignal[]>('/api/signals/scan', {
    assetFilter,
    forceSimulatedScan: false,
    minRiskReward: 1.5,
  });
  invalidateCache('signals:');
  return res.data;
}

export async function getNews(symbol = 'AAPL', refresh = false): Promise<NewsArticle[]> {
  return cachedFetch(
    `news:${symbol.toUpperCase()}`,
    async () => {
      const res = await apiClient.get<NewsArticle[]>('/api/news', {
        params: { symbol, refresh },
      });
      return res.data;
    },
    { freshTtlMs: 300_000, persist: true, forceRefresh: refresh }
  );
}

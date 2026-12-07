import api from './axios';

export type NewspaperLang = 'fr' | 'en' | 'ar';

export interface NewspaperPriceDriver {
  symbol: string;
  assetClass: string;
  price: number;
  changePct: number;
  direction: 'UP' | 'DOWN' | 'FLAT';
  causalExplanation: string;
  catalystCategory: string;
}

export interface NewspaperArticle {
  id: number;
  pageNumber: number;
  columnSlot: string;
  category:
    | 'STOCKS'
    | 'FOREX'
    | 'BONDS'
    | 'CRYPTO'
    | 'COMMODITIES'
    | 'POLITICS'
    | 'TWITTER_REWORKED'
    | 'PRICE_MECHANICS';
  headline: string;
  kicker?: string | null;
  summary: string;
  body: string;
  whyPriceMoved?: string | null;
  politicalImpact: 'POSITIVE' | 'NEGATIVE' | 'MIXED' | 'NEUTRAL';
  politicalActor?: string | null;
  sentimentLabel: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
  sentimentScore: number;
  sourceName: string;
  sourceType: 'FINNHUB' | 'RSS' | 'TWITTER' | 'EDITORIAL_SYNTHESIS' | 'NEWS';
  twitterHandle?: string | null;
  originalTweetExcerpt?: string | null;
  relatedSymbols: string[];
  affectedAssetClasses: string[];
  priceMovePct?: number | null;
  imageUrl?: string | null;
  externalUrl?: string | null;
  publishedAt: string;
}

export interface NewspaperEdition {
  id: number;
  editionDate: string;
  coverageDate?: string | null;
  editionNumber: number;
  mastheadTitle: string;
  bannerKicker: string;
  frontHeadline: string;
  frontSubheadline: string;
  frontLeadStory: string;
  marketClimate: 'BULLISH' | 'BEARISH' | 'MIXED' | 'VOLATILE';
  language?: NewspaperLang;
  totalPages: number;
  generatedAt: string;
  priceDrivers: NewspaperPriceDriver[];
  articles: NewspaperArticle[];
}

export interface NewspaperEditionSummary {
  editionDate: string;
  coverageDate?: string | null;
  editionNumber: number;
  frontHeadline: string;
  marketClimate: string;
  generatedAt: string;
}

export async function getDailyNewspaperEdition(
  date?: string,
  refresh: boolean = false,
  lang: NewspaperLang = 'fr'
): Promise<NewspaperEdition> {
  const params: Record<string, any> = { refresh, lang };
  if (date) params.date = date;
  const res = await api.get<NewspaperEdition>('/api/journal', { params });
  return res.data;
}

export async function getNewspaperArchives(): Promise<NewspaperEditionSummary[]> {
  const res = await api.get<NewspaperEditionSummary[]>('/api/journal/archives');
  return res.data;
}

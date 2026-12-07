import api from './axios';

export interface AssistantChatTurn {
  role: 'user' | 'bot';
  text: string;
}

export interface AssistantQuoteCard {
  symbol: string;
  displayName: string;
  price: number;
  changePct?: number | null;
  previousClose?: number | null;
  source: string;
  assetClass: string;
  currency: string;
}

export interface AssistantActionLink {
  label: string;
  to: string;
}

export interface AssistantChatResponse {
  reply: string;
  category: string;
  quoteCards: AssistantQuoteCard[];
  actions: AssistantActionLink[];
  suggestReclamation: boolean;
  escalationSeed?: string | null;
  poweredBy: string;
}

export const assistantApi = {
  chat: async (
    message: string,
    history: AssistantChatTurn[] = []
  ): Promise<AssistantChatResponse> => {
    const res = await api.post<AssistantChatResponse>('/api/assistant/chat', {
      message,
      history: history.slice(-6),
    });
    return res.data;
  },
};

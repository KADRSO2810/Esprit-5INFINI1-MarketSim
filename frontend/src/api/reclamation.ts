import api from './axios';

export type ReclamationCategory =
  | 'BUG_TECHNIQUE'
  | 'DUEL_EQUITE'
  | 'PORTEFEUILLE_ORDRE'
  | 'ACADEMIE_CERTIF'
  | 'COMPORTEMENT_UTILISATEUR'
  | 'AUTRE';

export type ReclamationPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type ReclamationStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'REJECTED';

export interface ReclamationMessageItem {
  id: number;
  reclamationId: number;
  senderId?: number | null;
  senderPseudo: string;
  senderRole: 'USER' | 'ADMIN' | string;
  content: string;
  createdAt?: string;
}

export interface ReclamationItem {
  id: number;
  userId: number;
  userPseudo: string;
  userEmail: string;
  category: ReclamationCategory | string;
  subject: string;
  description: string;
  priority: ReclamationPriority | string;
  status: ReclamationStatus | string;
  adminResponse?: string | null;
  handledByEmail?: string | null;
  adminUnread?: boolean;
  traderUnreadReply?: boolean;
  lastMessageAt?: string;
  createdAt: string;
  updatedAt?: string;
  resolvedAt?: string | null;
  messages?: ReclamationMessageItem[];
}

export interface CreateReclamationPayload {
  category: ReclamationCategory;
  subject: string;
  description: string;
  priority: ReclamationPriority;
}

export interface RespondReclamationPayload {
  status: ReclamationStatus;
  adminResponse: string;
}

export interface AdminReclamationsDashboard {
  totalCount: number;
  openCount: number;
  inProgressCount: number;
  resolvedCount: number;
  rejectedCount: number;
  unreadCount?: number;
  reclamations: ReclamationItem[];
}

export const reclamationApi = {
  submit: async (payload: CreateReclamationPayload): Promise<ReclamationItem> => {
    const res = await api.post<ReclamationItem>('/api/reclamations', payload);
    return res.data;
  },

  replyAsTrader: async (reclamationId: number, content: string): Promise<ReclamationItem> => {
    const res = await api.post<ReclamationItem>(`/api/reclamations/${reclamationId}/reply`, {
      content,
    });
    return res.data;
  },

  getMine: async (): Promise<ReclamationItem[]> => {
    const res = await api.get<ReclamationItem[]>('/api/reclamations/mine');
    return res.data;
  },

  getUnreadRepliesForTrader: async (): Promise<ReclamationItem[]> => {
    const res = await api.get<ReclamationItem[]>('/api/reclamations/unread-replies');
    return res.data;
  },

  markReplyReadByTrader: async (reclamationId: number): Promise<void> => {
    await api.post(`/api/reclamations/${reclamationId}/mark-reply-read`);
  },

  getAdminDashboard: async (): Promise<AdminReclamationsDashboard> => {
    const res = await api.get<AdminReclamationsDashboard>('/api/admin/reclamations');
    return res.data;
  },

  getUnreadForAdmin: async (): Promise<ReclamationItem[]> => {
    const res = await api.get<ReclamationItem[]>('/api/admin/reclamations/unread');
    return res.data;
  },

  markReadByAdmin: async (reclamationId: number): Promise<void> => {
    await api.post(`/api/admin/reclamations/${reclamationId}/mark-read`);
  },

  respondAsAdmin: async (
    reclamationId: number,
    payload: RespondReclamationPayload
  ): Promise<ReclamationItem> => {
    const res = await api.put<ReclamationItem>(
      `/api/admin/reclamations/${reclamationId}/respond`,
      payload
    );
    return res.data;
  },
};

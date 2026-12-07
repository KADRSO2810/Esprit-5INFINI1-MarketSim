import api from './axios';

export interface UserSearchResult {
  userId: number;
  pseudo: string;
  role: string;
  relationStatus: 'NONE' | 'PENDING_OUTGOING' | 'PENDING_INCOMING' | 'ACCEPTED';
  friendshipId?: number | null;
}

export interface FriendItem {
  friendshipId: number;
  friendUserId: number;
  friendPseudo: string;
  friendRole: string;
  status: string;
  since?: string;
  unreadCount: number;
  lastMessagePreview?: string | null;
  lastMessageType?: string | null;
  lastMessageAt?: string | null;
}

export interface FriendRequestItem {
  friendshipId: number;
  userId: number;
  pseudo: string;
  role: string;
  direction: 'INCOMING' | 'OUTGOING';
  status: string;
  createdAt: string;
}

export interface FriendsOverview {
  friends: FriendItem[];
  incomingRequests: FriendRequestItem[];
  outgoingRequests: FriendRequestItem[];
  totalUnreadMessages: number;
}

export interface DirectMessage {
  id: number;
  senderId: number;
  senderPseudo: string;
  recipientId: number;
  recipientPseudo: string;
  messageType: 'TEXT' | 'VOICE' | 'DUEL_INVITE' | string;
  content?: string | null;
  audioData?: string | null;
  audioMime?: string | null;
  audioDurationSec?: number | null;
  read: boolean;
  createdAt: string;
}

export interface SendMessagePayload {
  recipientId: number;
  messageType?: 'TEXT' | 'VOICE' | 'DUEL_INVITE';
  content?: string;
  audioData?: string;
  audioMime?: string;
  audioDurationSec?: number;
}

export interface UnreadSenderPreview {
  senderId: number;
  senderPseudo: string;
  unreadCount: number;
  latestMessageId: number;
  latestMessageType: string;
  latestPreview: string;
  latestAt: string;
}

export interface SocialNotificationSummary {
  totalUnreadMessages: number;
  pendingFriendRequests: number;
  unreadSenders: UnreadSenderPreview[];
  incomingFriendRequests: FriendRequestItem[];
}

export const socialApi = {
  searchUsers: async (query: string): Promise<UserSearchResult[]> => {
    const res = await api.get<UserSearchResult[]>(
      `/api/social/users/search?q=${encodeURIComponent(query)}`
    );
    return res.data;
  },

  getFriendsOverview: async (): Promise<FriendsOverview> => {
    const res = await api.get<FriendsOverview>('/api/social/friends');
    return res.data;
  },

  sendFriendRequest: async (pseudo: string): Promise<FriendRequestItem> => {
    const res = await api.post<FriendRequestItem>('/api/social/friends/request', { pseudo });
    return res.data;
  },

  respondFriendRequest: async (friendshipId: number, accept: boolean): Promise<FriendRequestItem> => {
    const res = await api.post<FriendRequestItem>(`/api/social/friends/${friendshipId}/respond`, {
      accept,
    });
    return res.data;
  },

  removeFriend: async (friendshipId: number): Promise<void> => {
    await api.delete(`/api/social/friends/${friendshipId}`);
  },

  getConversation: async (friendUserId: number): Promise<DirectMessage[]> => {
    const res = await api.get<DirectMessage[]>(`/api/social/messages/${friendUserId}`);
    return res.data;
  },

  markConversationRead: async (friendUserId: number): Promise<void> => {
    await api.post(`/api/social/messages/${friendUserId}/read`);
  },

  sendMessage: async (payload: SendMessagePayload): Promise<DirectMessage> => {
    const res = await api.post<DirectMessage>('/api/social/messages', payload);
    return res.data;
  },

  getNotificationSummary: async (): Promise<SocialNotificationSummary> => {
    const res = await api.get<SocialNotificationSummary>('/api/social/notifications/summary');
    return res.data;
  },
};

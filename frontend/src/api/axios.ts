import axios from 'axios';

export const MODERATION_NOTICE_KEY = 'ms_moderation_notice';

export interface ModerationNotice {
  type: 'KICKED' | 'BANNED';
  message: string;
}

export function saveModerationNotice(notice: ModerationNotice): void {
  try {
    sessionStorage.setItem(MODERATION_NOTICE_KEY, JSON.stringify(notice));
  } catch {
    // ignore storage errors
  }
}

export function consumeModerationNotice(): ModerationNotice | null {
  try {
    const raw = sessionStorage.getItem(MODERATION_NOTICE_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(MODERATION_NOTICE_KEY);
    const parsed = JSON.parse(raw) as ModerationNotice;
    if (parsed && parsed.message) {
      return parsed;
    }
  } catch {
    // ignore parsing errors
  }
  return null;
}

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '',
  headers: {
    'Content-Type': 'application/json',
  },
});

// Intercepteur de requête : injection du token JWT
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Intercepteur de réponse : gestion 401 (expiration / kick) et 403 ACCOUNT_BANNED
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const errorCode = error.response?.data?.error;
    const serverMessage: string | undefined = error.response?.data?.message;

    const isBanned = status === 403 && errorCode === 'ACCOUNT_BANNED';
    const isKicked = status === 401 && errorCode === 'SESSION_KICKED';

    if (isBanned || isKicked || status === 401) {
      if (isBanned && serverMessage) {
        saveModerationNotice({ type: 'BANNED', message: serverMessage });
      } else if (isKicked && serverMessage) {
        saveModerationNotice({ type: 'KICKED', message: serverMessage });
      }

      const currentPath = window.location.pathname;
      const isPublicAuthPage =
        currentPath === '/login' ||
        currentPath === '/register' ||
        currentPath === '/forgot-password' ||
        currentPath === '/reset-password';

      if (!isPublicAuthPage) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;

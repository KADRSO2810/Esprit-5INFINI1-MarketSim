import { useEffect } from 'react';
import { Client } from '@stomp/stompjs';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { saveModerationNotice } from '../api/axios';
import { resolveWsUrl } from '../utils/wsUrl';

interface ModerationEventPayload {
  type: 'KICKED' | 'BANNED';
  userId: number;
  reason?: string;
  bannedUntil?: string | null;
  message?: string;
}

/**
 * Écoute en temps réel les décisions de modération Admin (Kick / Ban) sur /topic/moderation/{userId}.
 * Déconnecte instantanément l'utilisateur visé et affiche le motif sur /login.
 */
export function useModerationListener(): void {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!isAuthenticated || !user?.id) return;

    const wsUrl = resolveWsUrl();
    const client = new Client({
      brokerURL: wsUrl,
      reconnectDelay: 8000,
      heartbeatIncoming: 15000,
      heartbeatOutgoing: 15000,
      onConnect: () => {
        client.subscribe(`/topic/moderation/${user.id}`, (frame) => {
          try {
            const evt = JSON.parse(frame.body) as ModerationEventPayload;
            if (evt.type === 'KICKED' || evt.type === 'BANNED') {
              saveModerationNotice({
                type: evt.type,
                message:
                  evt.message ||
                  (evt.type === 'BANNED'
                    ? 'Votre compte a été suspendu par un administrateur.'
                    : 'Votre session a été déconnectée par un administrateur.'),
              });
              logout();
              navigate('/login', { replace: true });
            }
          } catch {
            // ignore malformed frames
          }
        });
      },
    });

    client.activate();

    return () => {
      client.deactivate();
    };
  }, [isAuthenticated, user?.id, logout, navigate]);
}

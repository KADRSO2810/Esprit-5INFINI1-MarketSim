import React from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCheck, Mic, Swords } from 'lucide-react';
import { DirectMessage } from '../../api/social';

interface MessageBubbleItemProps {
  message: DirectMessage;
  isMine: boolean;
  compact?: boolean;
  onNavigate?: () => void;
}

export const MessageBubbleItem: React.FC<MessageBubbleItemProps> = ({
  message,
  isMine,
  compact = false,
  onNavigate,
}) => {
  const navigate = useNavigate();

  const duelLinkMatch =
    message.messageType === 'DUEL_INVITE' && message.content
      ? message.content.match(/(\/app\/duels\?token=[a-zA-Z0-9_-]+)/)
      : null;

  const formattedTime = message.createdAt
    ? new Date(message.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : '';

  return (
    <div className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 shadow-sm space-y-1.5 ${
          isMine
            ? 'bg-gradient-to-br from-sky-600 to-indigo-600 text-white rounded-br-sm'
            : 'bg-[#101A2E] border border-slate-800 text-slate-100 rounded-bl-sm'
        }`}
      >
        {!isMine && (
          <div className="text-[10px] font-mono font-bold text-sky-400">
            @{message.senderPseudo}
          </div>
        )}

        {message.messageType === 'VOICE' && message.audioData ? (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold">
              <Mic className="w-3.5 h-3.5 shrink-0" />
              <span>
                Message vocal{message.audioDurationSec ? ` (${message.audioDurationSec}s)` : ''}
              </span>
            </div>
            <audio
              controls
              src={message.audioData}
              className={`${compact ? 'h-8 w-48' : 'h-9 w-60'} max-w-full rounded-lg`}
            />
          </div>
        ) : (
          <p className={`${compact ? 'text-xs' : 'text-[13px]'} leading-relaxed whitespace-pre-wrap break-words`}>
            {message.content}
          </p>
        )}

        {duelLinkMatch && (
          <button
            type="button"
            onClick={() => {
              onNavigate?.();
              navigate(duelLinkMatch[1]);
            }}
            className="mt-1 w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[11px] px-3 py-1.5 transition"
          >
            <Swords className="w-3.5 h-3.5" />
            Rejoindre le Duel 1v1
          </button>
        )}

        <div
          className={`flex items-center justify-end gap-1 text-[9px] font-mono ${
            isMine ? 'text-sky-100/80' : 'text-slate-500'
          }`}
        >
          <span>{formattedTime}</span>
          {isMine && (
            <CheckCheck className={`w-3 h-3 ${message.read ? 'text-emerald-300' : 'text-sky-200/60'}`} />
          )}
        </div>
      </div>
    </div>
  );
};

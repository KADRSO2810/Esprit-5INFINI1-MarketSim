import React, { useEffect, useRef, useState } from 'react';
import { Mic, Send, Smile, Square, Trash2, Loader2 } from 'lucide-react';

const EMOJI_GROUPS = [
  {
    label: 'Trading & Marchés',
    emojis: ['📈', '📉', '🚀', '💎', '🐂', '🐻', '💰', '🔥', '⚔️', '🏆', '🎯', '⚡', '🧠', '📊'],
  },
  {
    label: 'Réactions & Smileys',
    emojis: ['😀', '😂', '😎', '🤩', '🤝', '👏', '👍', '👎', '❤️', '🙏', '😮', '🤔', '😅', '💪', '🎉', '✅', '❌', '👀'],
  },
];

interface ChatComposerProps {
  onSendText: (text: string) => Promise<void>;
  onSendVoice: (audioDataUrl: string, audioMime: string, durationSec: number) => Promise<void>;
  disabled?: boolean;
  compact?: boolean;
  placeholder?: string;
  onError?: (msg: string) => void;
}

export const ChatComposer: React.FC<ChatComposerProps> = ({
  onSendText,
  onSendVoice,
  disabled = false,
  compact = false,
  placeholder = 'Écrire un message, émoji ou vocal...',
  onError,
}) => {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [showEmojis, setShowEmojis] = useState(false);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const cancelledRef = useRef<boolean>(false);
  const secondsRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      stopStreams();
    };
  }, []);

  const stopStreams = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const handleSendTextSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending || disabled) return;
    try {
      setSending(true);
      await onSendText(trimmed);
      setText('');
      setShowEmojis(false);
    } catch (err: any) {
      onError?.(err?.response?.data?.message || err?.message || "Échec d'envoi du message.");
    } finally {
      setSending(false);
    }
  };

  const startRecording = async () => {
    if (recording || disabled || sending) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      onError?.('Votre navigateur ne prend pas en charge l’enregistrement vocal.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = preferredTypes.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) || '';

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];
      cancelledRef.current = false;
      secondsRef.current = 0;
      setRecordSeconds(0);
      setShowEmojis(false);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const wasCancelled = cancelledRef.current;
        const duration = Math.max(1, secondsRef.current);
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        stopStreams();
        setRecording(false);

        if (wasCancelled || chunksRef.current.length === 0) {
          chunksRef.current = [];
          return;
        }

        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];

        if (blob.size > 2_500_000) {
          onError?.('Message vocal trop volumineux (limite ~60 secondes).');
          return;
        }

        try {
          setSending(true);
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Lecture audio impossible'));
            reader.readAsDataURL(blob);
          });
          await onSendVoice(dataUrl, finalMime, duration);
        } catch (err: any) {
          onError?.(err?.response?.data?.message || err?.message || "Impossible d'envoyer le message vocal.");
        } finally {
          setSending(false);
        }
      };

      recorder.start(250);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        secondsRef.current += 1;
        setRecordSeconds(secondsRef.current);
        if (secondsRef.current >= 60 && mediaRecorderRef.current?.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
      }, 1000);
    } catch {
      stopStreams();
      onError?.("Accès au microphone refusé ou indisponible. Vérifiez les permissions du navigateur.");
    }
  };

  const stopAndSendRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      cancelledRef.current = false;
      mediaRecorderRef.current.stop();
    }
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      cancelledRef.current = true;
      mediaRecorderRef.current.stop();
    } else {
      stopStreams();
      setRecording(false);
    }
  };

  const formatDuration = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  return (
    <div className="relative">
      {/* Emoji Picker Popover */}
      {showEmojis && !recording && (
        <div className="absolute bottom-full mb-2 left-0 z-30 w-72 rounded-2xl border border-slate-700 bg-[#0B1220] p-3 shadow-2xl space-y-2.5">
          {EMOJI_GROUPS.map((grp) => (
            <div key={grp.label}>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                {grp.label}
              </div>
              <div className="flex flex-wrap gap-1">
                {grp.emojis.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setText((prev) => prev + em)}
                    className="h-8 w-8 rounded-lg hover:bg-slate-800 flex items-center justify-center text-base transition active:scale-90"
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {recording ? (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-rose-500/50 bg-rose-500/10 px-3 py-2">
          <div className="flex items-center gap-2 text-xs font-mono font-bold text-rose-300">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse" />
            <span>Enregistrement vocal... {formatDuration(recordSeconds)}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={cancelRecording}
              title="Annuler le vocal"
              className="p-1.5 rounded-lg border border-slate-700 bg-slate-900 text-slate-400 hover:text-rose-300 transition"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={stopAndSendRecording}
              className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-emerald-500 to-teal-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:brightness-110 transition"
            >
              <Square className="w-3 h-3 fill-current" />
              Envoyer
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSendTextSubmit} className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={disabled || sending}
            onClick={() => setShowEmojis((prev) => !prev)}
            title="Insérer un émoji"
            className={`shrink-0 rounded-xl border transition flex items-center justify-center ${
              compact ? 'p-2' : 'p-2.5'
            } ${
              showEmojis
                ? 'border-amber-400/50 bg-amber-500/15 text-amber-300'
                : 'border-slate-700/80 bg-[#070B14] text-slate-400 hover:text-amber-300'
            }`}
          >
            <Smile className="w-4 h-4" />
          </button>

          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={disabled || sending}
            placeholder={placeholder}
            className={`flex-1 min-w-0 rounded-xl border border-slate-700/80 bg-[#070B14] text-slate-100 placeholder-slate-500 focus:border-sky-400 focus:outline-none transition ${
              compact ? 'px-3 py-2 text-xs' : 'px-3.5 py-2.5 text-xs sm:text-sm'
            }`}
          />

          <button
            type="button"
            disabled={disabled || sending}
            onClick={startRecording}
            title="Envoyer un message vocal"
            className={`shrink-0 rounded-xl border border-violet-500/40 bg-violet-500/15 text-violet-300 hover:bg-violet-500/25 transition flex items-center justify-center ${
              compact ? 'p-2' : 'p-2.5'
            }`}
          >
            <Mic className="w-4 h-4" />
          </button>

          <button
            type="submit"
            disabled={disabled || sending || !text.trim()}
            title="Envoyer"
            className={`shrink-0 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-bold shadow-md shadow-sky-500/20 hover:brightness-110 disabled:opacity-40 transition flex items-center justify-center ${
              compact ? 'p-2' : 'px-3.5 py-2.5'
            }`}
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </form>
      )}
    </div>
  );
};

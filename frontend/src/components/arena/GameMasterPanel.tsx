import React, { useState } from 'react';
import {
  Crown,
  Play,
  Pause,
  StepForward,
  Lock,
  Unlock,
  Rocket,
  Megaphone,
  ArrowRightCircle,
  Flag,
  Zap,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import {
  ARENA_TIMEFRAMES,
  ArenaPresetSession,
  ArenaRoomState,
  ArenaTimeframe,
  GmLaunchFuturePayload,
  GmMomentPayload,
  GmPassSessionPayload,
} from '../../api/arena';

interface GameMasterPanelProps {
  room: ArenaRoomState;
  presets: ArenaPresetSession[];
  busy: boolean;
  onMomentAction: (payload: GmMomentPayload) => Promise<void>;
  onLaunchFuture: (payload: GmLaunchFuturePayload) => Promise<void>;
  onPassSession: (payload: GmPassSessionPayload) => Promise<void>;
}

export const GameMasterPanel: React.FC<GameMasterPanelProps> = ({
  room,
  presets,
  busy,
  onMomentAction,
  onLaunchFuture,
  onPassSession,
}) => {
  const [futureSymbol, setFutureSymbol] = useState<string>(room.assets[0]?.symbol || '^GSPC');
  const [futureDir, setFutureDir] = useState<'LONG' | 'SHORT'>('LONG');
  const [futureLev, setFutureLev] = useState<number>(Math.min(3, room.maxLeverage || 5));
  const [futureDelay, setFutureDelay] = useState<number>(0);
  const [futureMaturity, setFutureMaturity] = useState<number>(10);
  const [futureAllocPct, setFutureAllocPct] = useState<number>(12);
  const [futureNote, setFutureNote] = useState<string>('');

  const [headline, setHeadline] = useState<string>('');
  const [severity, setSeverity] = useState<'INFO' | 'WARNING' | 'CRITICAL'>('CRITICAL');

  const [nextPresetId, setNextPresetId] = useState<string>(room.nextPresetId || presets[0]?.id || 'BLACK_MONDAY_1987');
  const [carryOver, setCarryOver] = useState<boolean>(true);

  const selectedAssetValid = room.assets.some((a) => a.symbol === futureSymbol)
    ? futureSymbol
    : room.assets[0]?.symbol || '^GSPC';

  return (
    <div className="rounded-2xl border border-amber-500/35 bg-gradient-to-br from-slate-950 via-slate-900/95 to-amber-950/20 p-4 shadow-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-amber-500/20">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300">
            <Crown className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white tracking-wide">
              Pupitre Meneur de Jeu (Game Master)
            </h3>
            <p className="text-[11px] text-amber-300/80">
              Moment de jeu · Lancement Achats Futurs · Passage de session
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold bg-amber-500/15 border border-amber-500/35 text-amber-300">
          Manche #{room.sessionIndex} · {room.status}
        </span>
      </div>

      {/* 1. Responsable du Moment de Jeu */}
      <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-cyan-400" />
            1. Moment de Jeu & Horloge
          </span>
          <span className="text-[11px] font-mono text-slate-400">
            Pas {room.currentStep} / {Math.max(1, room.totalSteps - 1)}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {room.status === 'LOBBY' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onMomentAction({ action: 'START' })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" /> Ouvrir la Séance
            </button>
          )}
          {(room.status === 'ACTIVE' || room.status === 'ORDERS_FROZEN') && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onMomentAction({ action: 'PAUSE' })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs font-semibold transition disabled:opacity-50"
            >
              <Pause className="w-3.5 h-3.5" /> Pause
            </button>
          )}
          {room.status === 'PAUSED' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onMomentAction({ action: 'RESUME' })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-xs font-semibold transition disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" /> Reprendre
            </button>
          )}

          {[1, 5, 15].map((n) => (
            <button
              key={n}
              type="button"
              disabled={busy || room.status === 'SETTLED'}
              onClick={() => onMomentAction({ action: 'STEP', steps: n })}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 text-xs font-mono font-semibold transition disabled:opacity-50"
            >
              <StepForward className="w-3.5 h-3.5" /> +{n}
            </button>
          ))}

          <button
            type="button"
            disabled={busy || room.status === 'SETTLED'}
            onClick={() => onMomentAction({ action: 'TOGGLE_AUTO_PLAY', autoPlay: !room.autoPlay })}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition disabled:opacity-50 ${
              room.autoPlay
                ? 'bg-emerald-500 text-slate-950 border-emerald-400 animate-pulse'
                : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
            }`}
          >
            {room.autoPlay ? 'Auto ON' : 'Auto OFF'}
          </button>

          <button
            type="button"
            disabled={busy || room.status === 'SETTLED'}
            onClick={() =>
              onMomentAction({ action: room.ordersFrozen ? 'UNFREEZE_ORDERS' : 'FREEZE_ORDERS' })
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition disabled:opacity-50 ${
              room.ordersFrozen
                ? 'bg-rose-500/25 border-rose-500/50 text-rose-200'
                : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
            }`}
          >
            {room.ordersFrozen ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            {room.ordersFrozen ? 'Dégeler Carnet' : 'Geler Carnet'}
          </button>

          <button
            type="button"
            disabled={busy || room.status === 'SETTLED'}
            onClick={() => onMomentAction({ action: 'SETTLE' })}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-rose-300 text-xs font-semibold transition disabled:opacity-50"
          >
            <Flag className="w-3.5 h-3.5" /> Clôturer
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
          <div className="flex items-center gap-1">
            <span className="text-slate-400 mr-1">Vitesse:</span>
            {[1, 2, 5, 10].map((spd) => (
              <button
                key={spd}
                type="button"
                disabled={busy}
                onClick={() => onMomentAction({ action: 'SET_SPEED', playbackSpeed: spd })}
                className={`px-2 py-0.5 rounded font-mono transition ${
                  room.playbackSpeed === spd
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <span className="text-slate-400 mr-1">Horloge salle:</span>
            <select
              value={room.activeTimeframe}
              disabled={busy}
              onChange={(e) =>
                onMomentAction({ action: 'SET_TIMEFRAME', timeframe: e.target.value as ArenaTimeframe })
              }
              className="bg-slate-900 border border-slate-700 rounded px-2 py-0.5 text-cyan-300 font-mono text-[11px]"
            >
              {ARENA_TIMEFRAMES.map((tf) => (
                <option key={tf} value={tf}>
                  {tf}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* 2. Lancer les Achats Futurs */}
      <div className="rounded-xl bg-slate-950/70 border border-indigo-500/30 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
            <Rocket className="w-3.5 h-3.5" />
            2. Lancer les Achats Futurs & Dérivés
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => onLaunchFuture({ mode: 'TOGGLE_FUTURES', enabled: !room.futuresEnabled })}
            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
              room.futuresEnabled
                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                : 'bg-rose-500/20 border-rose-500/40 text-rose-300'
            }`}
          >
            {room.futuresEnabled ? 'Futures OUVERTS' : 'Futures SUSPENDUS'}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Actif</label>
            <select
              value={selectedAssetValid}
              onChange={(e) => setFutureSymbol(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono text-xs"
            >
              {room.assets.map((a) => (
                <option key={a.symbol} value={a.symbol}>
                  {a.symbol} ({a.name})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Direction</label>
            <div className="grid grid-cols-2 gap-1">
              {(['LONG', 'SHORT'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setFutureDir(d)}
                  className={`py-1.5 rounded-lg text-[11px] font-bold border transition ${
                    futureDir === d
                      ? d === 'LONG'
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-rose-500 text-white border-rose-400'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Levier ({futureLev}x)</label>
            <input
              type="range"
              min={1}
              max={room.maxLeverage || 5}
              value={futureLev}
              onChange={(e) => setFutureLev(Number(e.target.value))}
              className="w-full accent-indigo-400 mt-1"
            />
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Alloc % ({futureAllocPct}%)</label>
            <input
              type="number"
              min={2}
              max={40}
              value={futureAllocPct}
              onChange={(e) => setFutureAllocPct(Number(e.target.value))}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Déclenchement Futur</label>
            <select
              value={futureDelay}
              onChange={(e) => setFutureDelay(Number(e.target.value))}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono text-xs"
            >
              <option value={0}>Immédiat (T+0)</option>
              <option value={2}>Programmé à T+2</option>
              <option value={5}>Programmé à T+5</option>
              <option value={10}>Programmé à T+10</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Échéance</label>
            <select
              value={futureMaturity}
              onChange={(e) => setFutureMaturity(Number(e.target.value))}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono text-xs"
            >
              <option value={5}>+5 bougies</option>
              <option value={10}>+10 bougies</option>
              <option value={20}>+20 bougies</option>
              <option value={30}>+30 bougies</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Directive / Note</label>
            <input
              type="text"
              value={futureNote}
              onChange={(e) => setFutureNote(e.target.value)}
              placeholder="Ex: Couverture pétrole"
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            disabled={busy || room.status === 'SETTLED'}
            onClick={() =>
              onLaunchFuture({
                mode: 'OPEN_CALL',
                symbol: selectedAssetValid,
                direction: futureDir,
                leverage: futureLev,
                executeDelaySteps: futureDelay,
                maturitySteps: futureMaturity,
                allocationPct: futureAllocPct,
                note: futureNote || undefined,
              })
            }
            className="flex-1 min-w-[160px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-400/50 text-indigo-200 text-xs font-semibold transition disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" /> Ouvrir Signal Futur
          </button>
          <button
            type="button"
            disabled={busy || room.status === 'SETTLED'}
            onClick={() =>
              onLaunchFuture({
                mode: 'COLLECTIVE_EXECUTE',
                symbol: selectedAssetValid,
                direction: futureDir,
                leverage: futureLev,
                executeDelaySteps: futureDelay,
                maturitySteps: futureMaturity,
                allocationPct: futureAllocPct,
                note: futureNote || undefined,
              })
            }
            className="flex-1 min-w-[175px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-indigo-500 to-cyan-500 hover:from-indigo-400 hover:to-cyan-400 text-slate-950 text-xs font-bold shadow-lg shadow-indigo-500/20 transition disabled:opacity-50"
          >
            <Rocket className="w-3.5 h-3.5" /> Lancer Achat Futur Collectif
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onLaunchFuture({ mode: 'SETTLE_MATURED' })}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs transition"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Dénouer Échus
          </button>
        </div>
      </div>

      {/* 3. Annonce / Choc Live & 4. Passer la Session */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 space-y-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
            <Megaphone className="w-3.5 h-3.5" />
            3. Flash News en Séance
          </span>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Ex: Hausses d'urgence des taux Fed..."
              className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
            />
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as 'INFO' | 'WARNING' | 'CRITICAL')}
              className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-[11px] text-white"
            >
              <option value="INFO">INFO</option>
              <option value="WARNING">ALERTE</option>
              <option value="CRITICAL">CRITIQUE</option>
            </select>
            <button
              type="button"
              disabled={busy || !headline.trim()}
              onClick={async () => {
                await onMomentAction({
                  action: 'INJECT_EVENT',
                  headline: headline.trim(),
                  severity,
                  assetSymbol: selectedAssetValid,
                });
                setHeadline('');
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-500/40 text-rose-200 text-xs font-semibold disabled:opacity-50"
            >
              Diffuser
            </button>
          </div>
        </div>

        <div className="rounded-xl bg-slate-950/70 border border-emerald-500/30 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
              <ArrowRightCircle className="w-3.5 h-3.5" />
              4. Passer à la Session Suivante
            </span>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={carryOver}
                onChange={(e) => setCarryOver(e.target.checked)}
                className="accent-emerald-400"
              />
              Garder capital
            </label>
          </div>
          <div className="flex gap-1.5">
            <select
              value={nextPresetId}
              onChange={(e) => setNextPresetId(e.target.value)}
              className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
            >
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.eraLabel} — {p.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={() => onPassSession({ nextPresetId, carryOverCapital: carryOver })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition disabled:opacity-50"
            >
              <ArrowRightCircle className="w-3.5 h-3.5" /> Passer Session
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

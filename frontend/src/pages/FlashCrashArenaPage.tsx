import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Client, IMessage } from '@stomp/stompjs';
import {
  ArrowLeft,
  Copy,
  Check,
  Crown,
  Wifi,
  WifiOff,
  Bot,
  Rocket,
  Clock,
  TrendingUp,
  TrendingDown,
  Lock,
  AlertTriangle,
  Newspaper,
  ListChecks,
  BarChart3,
  UserCheck,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { AssetLogo } from '../components/ui';
import { getAssetDisplay } from '../utils/assetCatalog';
import { useAuth } from '../context/AuthContext';
import {
  ArenaAssetMeta,
  ArenaPresetSession,
  ArenaRoomState,
  ArenaRoomSummary,
  ArenaSeriesResponse,
  ArenaTimeframe,
  CreateRoomPayload,
  GmLaunchFuturePayload,
  GmMomentPayload,
  GmPassSessionPayload,
  createArenaRoom,
  deleteArenaRoom,
  getArenaAssets,
  getArenaPresets,
  getArenaRoomCandles,
  getArenaRoomState,
  gmControlMoment,
  gmLaunchFuture,
  gmPassSession,
  joinArenaRoom,
  listArenaRooms,
  submitArenaFutureOrder,
  submitArenaSpotOrder,
} from '../api/arena';
import { HistoricalArenaChart } from '../components/arena/HistoricalArenaChart';
import { GameMasterPanel } from '../components/arena/GameMasterPanel';
import { ArenaLobbyView } from '../components/arena/ArenaLobbyView';

export const FlashCrashArenaPage: React.FC = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const roomParam = searchParams.get('room');

  // Lobby Catalog & Lists
  const [presets, setPresets] = useState<ArenaPresetSession[]>([]);
  const [assets, setAssets] = useState<ArenaAssetMeta[]>([]);
  const [rooms, setRooms] = useState<ArenaRoomSummary[]>([]);
  const [creating, setCreating] = useState(false);

  // Active Room State
  const [room, setRoom] = useState<ArenaRoomState | null>(null);
  const [selectedSymbol, setSelectedSymbol] = useState<string>('^GSPC');
  const [viewTimeframe, setViewTimeframe] = useState<ArenaTimeframe>('1D');
  const [chartSeries, setChartSeries] = useState<ArenaSeriesResponse | null>(null);
  const [chartLoading, setChartLoading] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [confirmDeleteActiveRoom, setConfirmDeleteActiveRoom] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Trader Execution Ticket
  const [orderTab, setOrderTab] = useState<'spot' | 'futures'>('spot');
  const [spotUsd, setSpotUsd] = useState<number>(15000);
  const [futDirection, setFutDirection] = useState<'LONG' | 'SHORT'>('LONG');
  const [futLeverage, setFutLeverage] = useState<number>(3);
  const [futMargin, setFutMargin] = useState<number>(10000);
  const [futDelay, setFutDelay] = useState<number>(0);
  const [futExpiry, setFutExpiry] = useState<number>(10);

  // Bottom Portfolio Tabs
  const [bottomTab, setBottomTab] = useState<'positions' | 'events' | 'trades'>('positions');
  const stompRef = useRef<Client | null>(null);

  const notify = (type: 'ok' | 'err', msg: string) => {
    setToast({ type, msg });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4500);
  };

  const loadLobby = useCallback(async () => {
    try {
      const [p, a, r] = await Promise.all([
        getArenaPresets(),
        getArenaAssets(),
        listArenaRooms().catch(() => []),
      ]);
      setPresets(p);
      setAssets(a);
      setRooms(r);
    } catch (err) {
      console.error('Arena lobby load error', err);
    }
  }, []);

  useEffect(() => {
    loadLobby();
  }, [loadLobby]);

  const syncStateFromRoom = useCallback((nextRoom: ArenaRoomState) => {
    setRoom(nextRoom);
    setSelectedSymbol((prev) =>
      nextRoom.assets.some((a) => a.symbol === prev) ? prev : nextRoom.assets[0]?.symbol || '^GSPC'
    );
  }, []);

  // Load room from URL ?room=ARENA-XXXX if present
  useEffect(() => {
    if (!roomParam) return;
    getArenaRoomState(roomParam)
      .then((r) => {
        syncStateFromRoom(r);
        setViewTimeframe(r.activeTimeframe);
      })
      .catch((err) => {
        notify('err', err?.response?.data?.message || 'Salle introuvable');
      });
  }, [roomParam, syncStateFromRoom]);

  // STOMP WebSocket subscription for live multi-player / GM synchronization
  useEffect(() => {
    if (!room?.roomCode) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.hostname || 'localhost';
    const wsUrl = `${protocol}//${host}:8081/ws`;

    const client = new Client({
      brokerURL: wsUrl,
      reconnectDelay: 3000,
      heartbeatIncoming: 4000,
      heartbeatOutgoing: 4000,
      debug: () => {},
      onConnect: () => {
        setWsConnected(true);
        client.subscribe(`/topic/arena-rooms/${room.roomCode}`, (message: IMessage) => {
          try {
            const payload = JSON.parse(message.body);
            if (payload?.deleted) {
              setRoom(null);
              setSearchParams({});
              setConfirmDeleteActiveRoom(false);
              loadLobby();
              notify('ok', `La salle ${payload.roomCode || room.roomCode} a été supprimée.`);
              return;
            }
            syncStateFromRoom(payload as ArenaRoomState);
          } catch (e) {
            console.error('STOMP Arena parse error', e);
          }
        });
      },
      onDisconnect: () => setWsConnected(false),
      onStompError: () => setWsConnected(false),
    });

    client.activate();
    stompRef.current = client;

    return () => {
      client.deactivate();
      stompRef.current = null;
      setWsConnected(false);
    };
  }, [room?.roomCode, syncStateFromRoom]);

  // Fetch multi-timeframe OHLCV candles clipped strictly at room's current cursor
  useEffect(() => {
    if (!room?.roomCode || !selectedSymbol) return;
    let active = true;
    setChartLoading(true);
    getArenaRoomCandles(room.roomCode, selectedSymbol, viewTimeframe)
      .then((res) => {
        if (active) setChartSeries(res);
      })
      .catch((err) => {
        console.error('Chart fetch error', err);
      })
      .finally(() => {
        if (active) setChartLoading(false);
      });
    return () => {
      active = false;
    };
  }, [room?.roomCode, room?.currentStep, room?.sessionIndex, selectedSymbol, viewTimeframe]);

  const handleCreateRoom = async (payload: CreateRoomPayload) => {
    setCreating(true);
    try {
      const created = await createArenaRoom(payload);
      syncStateFromRoom(created);
      setViewTimeframe(created.activeTimeframe);
      setSearchParams({ room: created.roomCode });
      notify('ok', `Salle ${created.roomCode} lancée ! Vous êtes Meneur de Jeu.`);
    } catch (err: any) {
      notify('err', err?.response?.data?.message || 'Erreur lors de la création de la room.');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinRoom = async (code: string) => {
    setCreating(true);
    try {
      const joined = await joinArenaRoom(code);
      syncStateFromRoom(joined);
      setViewTimeframe(joined.activeTimeframe);
      setSearchParams({ room: joined.roomCode });
      notify('ok', `Connecté à la salle ${joined.roomCode}.`);
    } catch (err: any) {
      notify('err', err?.response?.data?.message || 'Impossible de rejoindre cette room.');
    } finally {
      setCreating(false);
    }
  };

  const handleOpenRoom = async (code: string) => {
    setCreating(true);
    try {
      const state = await joinArenaRoom(code);
      syncStateFromRoom(state);
      setViewTimeframe(state.activeTimeframe);
      setSearchParams({ room: state.roomCode });
    } catch (err: any) {
      notify('err', err?.response?.data?.message || 'Erreur ouverture room.');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteRoom = async (code: string) => {
    setBusyAction(true);
    try {
      await deleteArenaRoom(code);
      setRooms((prev) => prev.filter((r) => r.roomCode !== code));
      if (room?.roomCode === code) {
        setRoom(null);
        setSearchParams({});
        setConfirmDeleteActiveRoom(false);
      }
      notify('ok', `Salle ${code} supprimée avec succès.`);
      loadLobby();
    } catch (err: any) {
      notify('err', err?.response?.data?.message || 'Impossible de supprimer cette salle.');
    } finally {
      setBusyAction(false);
    }
  };

  const runAction = async (fn: () => Promise<ArenaRoomState>, okMsg?: string) => {
    setBusyAction(true);
    try {
      const updated = await fn();
      syncStateFromRoom(updated);
      if (okMsg) notify('ok', okMsg);
    } catch (err: any) {
      notify('err', err?.response?.data?.message || 'Opération refusée');
    } finally {
      setBusyAction(false);
    }
  };

  const handleGmMoment = async (payload: GmMomentPayload) => {
    if (!room) return;
    await runAction(async () => {
      const next = await gmControlMoment(room.roomCode, payload);
      if (payload.action === 'SET_TIMEFRAME' && payload.timeframe) {
        setViewTimeframe(payload.timeframe);
      }
      return next;
    });
  };

  const handleGmLaunchFuture = async (payload: GmLaunchFuturePayload) => {
    if (!room) return;
    await runAction(
      () => gmLaunchFuture(room.roomCode, payload),
      payload.mode === 'COLLECTIVE_EXECUTE' ? 'Achat Futur collectif lancé !' : undefined
    );
  };

  const handleGmPassSession = async (payload: GmPassSessionPayload) => {
    if (!room) return;
    await runAction(async () => {
      const next = await gmPassSession(room.roomCode, payload);
      setViewTimeframe(next.activeTimeframe);
      return next;
    }, 'Passage à la session historique suivante effectué !');
  };

  const myParticipant = useMemo(() => {
    if (!room || !user) return null;
    return room.participants.find((p) => p.userId === user.id && !p.isAiBot) || null;
  }, [room, user]);

  const isGameMaster = Boolean(room && user && room.hostUserId === user.id);
  const currentQuote = room?.assetQuotes?.[selectedSymbol];
  const mySpotPos = myParticipant?.positions.find((p) => p.symbol === selectedSymbol);
  const tradingBlocked = Boolean(!room || room.ordersFrozen || room.status === 'SETTLED');

  const copyCode = () => {
    if (!room) return;
    navigator.clipboard.writeText(room.roomCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const fmtUsd = (val?: number | null) => {
    if (val == null || !Number.isFinite(val)) return '—';
    return `$${val.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const progressPct =
    room && room.totalSteps > 1
      ? Math.min(100, Math.round((room.currentStep / (room.totalSteps - 1)) * 100))
      : 0;

  return (
    <AppShell title="Flash Crash Arena · 1970–2023">
      <div className="max-w-[1560px] mx-auto px-3 md:px-6 py-5 space-y-5">
        {toast && (
          <div
            className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-2xl border shadow-2xl text-xs font-semibold flex items-center gap-2 backdrop-blur-xl ${
              toast.type === 'ok'
                ? 'bg-emerald-950/90 border-emerald-500/50 text-emerald-200'
                : 'bg-rose-950/90 border-rose-500/50 text-rose-200'
            }`}
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{toast.msg}</span>
          </div>
        )}

        {!room ? (
          <ArenaLobbyView
            presets={presets}
            assets={assets}
            rooms={rooms}
            creating={creating}
            currentUserId={user?.id}
            currentUserRole={user?.role}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
            onOpenRoom={handleOpenRoom}
            onDeleteRoom={handleDeleteRoom}
          />
        ) : (
          <div className="space-y-4">
            {/* Live Room Header */}
            <div className="rounded-2xl border border-slate-800 bg-slate-950/90 p-4 shadow-xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setRoom(null);
                      setSearchParams({});
                      loadLobby();
                    }}
                    className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white transition"
                    title="Retour au Lobby"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-lg font-black text-white">{room.title}</h1>
                      <button
                        type="button"
                        onClick={copyCode}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-cyan-500/15 border border-cyan-500/35 text-cyan-300 text-xs font-mono font-bold hover:bg-cyan-500/25 transition"
                      >
                        {room.roomCode}
                        {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      </button>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-bold ${
                          room.status === 'ACTIVE'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : room.status === 'ORDERS_FROZEN'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        }`}
                      >
                        {room.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 font-mono mt-0.5">
                      <span className="inline-flex items-center gap-1 text-amber-300">
                        <Crown className="w-3.5 h-3.5" /> GM: {room.hostName}
                      </span>
                      <span className="inline-flex items-center gap-1 text-cyan-300">
                        <Clock className="w-3.5 h-3.5" /> Curseur: {room.currentDateLabel}
                      </span>
                      <span>
                        Manche #{room.sessionIndex} · {room.startDate} → {room.endDate}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {(isGameMaster || user?.role === 'ADMIN') &&
                    (confirmDeleteActiveRoom ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => handleDeleteRoom(room.roomCode)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold transition disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Confirmer
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteActiveRoom(false)}
                          className="px-2 py-1 rounded-xl bg-slate-800 text-slate-300 text-[11px] font-semibold"
                        >
                          Annuler
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteActiveRoom(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-500/15 hover:bg-rose-600 border border-rose-500/35 text-rose-300 hover:text-white text-[11px] font-bold transition"
                        title="Supprimer cette salle"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Supprimer la salle
                      </button>
                    ))}
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-mono border ${
                      wsConnected
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    {wsConnected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                    {wsConnected ? 'EN DIRECT' : 'SYNCHRONISÉ'}
                  </span>
                </div>
              </div>

              {/* Session Timeline Progress Bar */}
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono text-slate-400">
                  <span>Avancement de la séance historique</span>
                  <span>
                    Bougie {room.currentStep} / {Math.max(1, room.totalSteps - 1)} ({progressPct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-500 via-indigo-500 to-emerald-400 transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {/* Multi-Asset Selector Strip */}
              <div className="flex gap-2 overflow-x-auto pb-1">
                {room.assets.map((meta) => {
                  const q = room.assetQuotes[meta.symbol];
                  const active = selectedSymbol === meta.symbol;
                  const up = (q?.changePct ?? 0) >= 0;
                  const heldSpot = myParticipant?.positions.find((p) => p.symbol === meta.symbol);
                  const openFutCount =
                    myParticipant?.futures.filter(
                      (f) => f.symbol === meta.symbol && (f.status === 'OPEN' || f.status === 'SCHEDULED')
                    ).length || 0;

                  const disp = getAssetDisplay(meta.symbol, meta.name);
                  return (
                    <button
                      key={meta.symbol}
                      type="button"
                      onClick={() => setSelectedSymbol(meta.symbol)}
                      className={`shrink-0 min-w-[175px] text-left rounded-xl p-2.5 border transition ${
                        active
                          ? 'bg-slate-900 border-cyan-400 shadow-lg shadow-cyan-500/15'
                          : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <AssetLogo symbol={meta.symbol} size="sm" />
                          <span className="font-bold text-xs text-white truncate">{meta.name}</span>
                        </div>
                        <span
                          className={`text-[10px] font-mono font-bold shrink-0 ${
                            up ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {up ? '+' : ''}
                          {(q?.changePct ?? 0).toFixed(2)}%
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-cyan-300/90 truncate mt-0.5 pl-6">
                        {disp.displaySymbol}
                      </div>
                      <div className="flex items-center justify-between mt-1">
                        <span className="font-mono text-xs font-bold text-cyan-200">
                          {q ? (q.price < 2 ? `$${q.price.toFixed(4)}` : `$${q.price.toFixed(2)}`) : '—'}
                        </span>
                        <div className="flex gap-1">
                          {heldSpot && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-mono">
                              SPOT
                            </span>
                          )}
                          {openFutCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-500/25 text-indigo-200 text-[9px] font-mono">
                              FUT×{openFutCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Game Master Command Center (Only for Room's Meneur de Jeu) */}
            {isGameMaster && (
              <GameMasterPanel
                room={room}
                presets={presets}
                busy={busyAction}
                onMomentAction={handleGmMoment}
                onLaunchFuture={handleGmLaunchFuture}
                onPassSession={handleGmPassSession}
              />
            )}

            {/* Latest GM Event Alert Banner */}
            {room.eventsLog[0] && (
              <div
                className={`rounded-xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                  room.eventsLog[0].severity === 'CRITICAL'
                    ? 'bg-rose-950/60 border-rose-500/40 text-rose-200'
                    : room.eventsLog[0].severity === 'FUTURES'
                    ? 'bg-indigo-950/60 border-indigo-500/40 text-indigo-200'
                    : 'bg-slate-900/80 border-slate-700 text-slate-200'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Newspaper className="w-4 h-4 shrink-0 text-amber-300" />
                  <strong className="font-bold">{room.eventsLog[0].title}</strong>
                  <span className="text-slate-300">— {room.eventsLog[0].detail}</span>
                </div>
                <span className="font-mono text-[11px] opacity-80">
                  {room.eventsLog[0].historicalDate} · {room.eventsLog[0].actor}
                </span>
              </div>
            )}

            {/* Main Trading Cockpit Grid */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              {/* Chart & Bottom Tables */}
              <div className="xl:col-span-8 space-y-4">
                <HistoricalArenaChart
                  series={chartSeries}
                  loading={chartLoading}
                  viewTimeframe={viewTimeframe}
                  onTimeframeChange={(tf) => setViewTimeframe(tf)}
                  openFutures={myParticipant?.futures || []}
                  roomColor={currentQuote?.color || '#38bdf8'}
                />

                {/* Bottom Drawer: Positions, Events, Trades */}
                <div className="rounded-2xl border border-slate-800 bg-slate-950/90 overflow-hidden shadow-xl">
                  <div className="flex border-b border-slate-800 bg-slate-900/60 px-3 pt-2 gap-1">
                    {[
                      {
                        id: 'positions',
                        label: `Positions & Contrats Futures (${(myParticipant?.positions.length || 0) + (myParticipant?.futures.filter((f) => f.status === 'OPEN' || f.status === 'SCHEDULED').length || 0)})`,
                        icon: BarChart3,
                      },
                      { id: 'events', label: `Flux Meneur de Jeu (${room.eventsLog.length})`, icon: Newspaper },
                      { id: 'trades', label: `Historique Ordres (${myParticipant?.trades.length || 0})`, icon: ListChecks },
                    ].map((t) => {
                      const Icon = t.icon;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setBottomTab(t.id as typeof bottomTab)}
                          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition ${
                            bottomTab === t.id
                              ? 'border-cyan-400 text-cyan-300'
                              : 'border-transparent text-slate-400 hover:text-white'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          {t.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="p-4 max-h-[300px] overflow-y-auto space-y-3 text-xs">
                    {bottomTab === 'positions' && (
                      <>
                        {myParticipant?.positions.length === 0 &&
                        myParticipant?.futures.filter((f) => f.status === 'OPEN' || f.status === 'SCHEDULED').length ===
                          0 ? (
                          <div className="text-center py-6 text-slate-500">
                            Aucune position ouverte sur votre compte. Utilisez le carnet Spot / Futures à droite.
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {(myParticipant?.positions || []).map((pos) => (
                              <div
                                key={pos.symbol}
                                className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-900/70 border border-slate-800"
                              >
                                <div>
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono font-bold text-white">{pos.symbol}</span>
                                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-mono">
                                      SPOT · {pos.quantity.toFixed(3)} unités
                                    </span>
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-400 mt-1">
                                    PRU {fmtUsd(pos.avgEntryPrice)} → Marché {fmtUsd(pos.marketPrice)} (Val:{' '}
                                    {fmtUsd(pos.marketValue)})
                                  </div>
                                </div>
                                <div className="flex items-center gap-3">
                                  <span
                                    className={`font-mono font-bold ${
                                      pos.unrealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                    }`}
                                  >
                                    {pos.unrealizedPnl >= 0 ? '+' : ''}
                                    {fmtUsd(pos.unrealizedPnl)} ({pos.returnPct.toFixed(2)}%)
                                  </span>
                                  <button
                                    type="button"
                                    disabled={busyAction || tradingBlocked}
                                    onClick={() =>
                                      runAction(() =>
                                        submitArenaSpotOrder(room.roomCode, { symbol: pos.symbol, side: 'CLOSE' })
                                      )
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-500/40 text-rose-200 font-semibold disabled:opacity-40"
                                  >
                                    Clôturer
                                  </button>
                                </div>
                              </div>
                            ))}

                            {(myParticipant?.futures || []).map((fc) => (
                              <div
                                key={fc.id}
                                className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-indigo-950/35 border border-indigo-500/30"
                              >
                                <div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-mono font-bold text-white">{fc.symbol}</span>
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                                        fc.contractType.includes('SHORT') || fc.contractType.includes('SELL')
                                          ? 'bg-rose-500/20 text-rose-300'
                                          : 'bg-emerald-500/20 text-emerald-300'
                                      }`}
                                    >
                                      {fc.contractType} · {fc.leverage}x
                                    </span>
                                    <span className="px-2 py-0.5 rounded bg-slate-800 text-amber-300 text-[10px] font-mono">
                                      {fc.status}
                                    </span>
                                    {fc.launchedByGm && (
                                      <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 text-[10px] font-mono">
                                        LANCÉ PAR GM
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-400 mt-1">
                                    Marge {fmtUsd(fc.margin)} · Notionnel {fmtUsd(fc.notional)} ·{' '}
                                    {fc.status === 'SCHEDULED'
                                      ? `Exécution pas #${fc.executeAtStep} (dans ${Math.max(0, fc.executeAtStep - room.currentStep)})`
                                      : `Échéance pas #${fc.expiryStep}`}
                                  </div>
                                </div>

                                <div className="flex items-center gap-3">
                                  {fc.status === 'OPEN' ? (
                                    <span
                                      className={`font-mono font-bold ${
                                        fc.unrealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                      }`}
                                    >
                                      {fc.unrealizedPnl >= 0 ? '+' : ''}
                                      {fmtUsd(fc.unrealizedPnl)}
                                    </span>
                                  ) : fc.status === 'SETTLED' || fc.status === 'LIQUIDATED' ? (
                                    <span
                                      className={`font-mono font-bold ${
                                        fc.realizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                      }`}
                                    >
                                      Réalisé: {fc.realizedPnl >= 0 ? '+' : ''}
                                      {fmtUsd(fc.realizedPnl)}
                                    </span>
                                  ) : null}

                                  {(fc.status === 'OPEN' || fc.status === 'SCHEDULED') && (
                                    <button
                                      type="button"
                                      disabled={busyAction || tradingBlocked}
                                      onClick={() =>
                                        runAction(() =>
                                          submitArenaFutureOrder(room.roomCode, {
                                            side: 'CLOSE',
                                            closeContractId: fc.id,
                                          })
                                        )
                                      }
                                      className="px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-400/40 text-indigo-200 font-semibold disabled:opacity-40"
                                    >
                                      {fc.status === 'SCHEDULED' ? 'Annuler' : 'Dénouer'}
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}

                    {bottomTab === 'events' && (
                      <div className="space-y-2">
                        {room.eventsLog.map((ev) => (
                          <div
                            key={ev.id}
                            className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800 flex justify-between gap-2"
                          >
                            <div>
                              <span className="font-mono text-[10px] text-cyan-400 mr-2">
                                [{ev.historicalDate}]
                              </span>
                              <strong className="text-white">{ev.title}</strong>
                              <p className="text-slate-400 text-[11px] mt-0.5">{ev.detail}</p>
                            </div>
                            <span className="text-[10px] font-mono text-amber-300 shrink-0">{ev.actor}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {bottomTab === 'trades' && (
                      <div className="space-y-1.5">
                        {(myParticipant?.trades || []).length === 0 ? (
                          <div className="text-center py-6 text-slate-500">Aucun ordre exécuté pour le moment.</div>
                        ) : (
                          myParticipant?.trades.map((tr) => (
                            <div
                              key={tr.id}
                              className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800 flex items-center justify-between gap-2 font-mono text-[11px]"
                            >
                              <div>
                                <span className="text-slate-400 mr-2">{tr.historicalDate}</span>
                                <span className="font-bold text-white mr-2">{tr.side}</span>
                                <span className="text-cyan-300">{tr.symbol}</span>
                                <span className="text-slate-400 ml-2">
                                  @ {fmtUsd(tr.price)} ({fmtUsd(tr.notional)})
                                </span>
                              </div>
                              <span
                                className={
                                  tr.realizedPnl > 0
                                    ? 'text-emerald-400 font-bold'
                                    : tr.realizedPnl < 0
                                    ? 'text-rose-400 font-bold'
                                    : 'text-slate-400'
                                }
                              >
                                {tr.realizedPnl !== 0 ? `${tr.realizedPnl > 0 ? '+' : ''}${fmtUsd(tr.realizedPnl)}` : tr.note}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Column: Account KPIs, GM Futures Signals, Order Ticket & Live Leaderboard */}
              <div className="xl:col-span-4 space-y-4">
                {/* Account Summary Card */}
                {myParticipant && (
                  <div className="rounded-2xl border border-slate-800 bg-slate-950/90 p-4 space-y-3 shadow-xl">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-[11px] uppercase tracking-wider text-slate-400">
                          Équité Totale Portefeuille
                        </span>
                        <div className="text-2xl font-mono font-black text-white">
                          {fmtUsd(myParticipant.equity)}
                        </div>
                      </div>
                      <span className="px-3 py-1 rounded-xl bg-amber-500/15 border border-amber-500/40 font-mono font-black text-amber-300 text-sm">
                        Rang {myParticipant.rankGrade} · {myParticipant.score} pts
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs font-mono pt-2 border-t border-slate-900">
                      <div>
                        <span className="text-slate-500 block text-[10px]">Liquidités</span>
                        <span className="text-slate-200 font-bold">{fmtUsd(myParticipant.cashBalance)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">Rendement</span>
                        <span
                          className={`font-bold ${
                            myParticipant.returnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {myParticipant.returnPct >= 0 ? '+' : ''}
                          {myParticipant.returnPct.toFixed(2)}%
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">Drawdown</span>
                        <span className="text-rose-400 font-bold">
                          {myParticipant.maxDrawdownPct.toFixed(2)}%
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Active GM Futures Calls (1-Click Join) */}
                {room.futuresCalls.filter((c) => c.status === 'ACTIVE').length > 0 && (
                  <div className="rounded-2xl border border-indigo-500/40 bg-indigo-950/30 p-3.5 space-y-2.5">
                    <div className="text-xs font-bold text-indigo-200 flex items-center gap-1.5">
                      <Rocket className="w-4 h-4 text-indigo-400" />
                      Appels Achat Futur du Meneur de Jeu
                    </div>
                    {room.futuresCalls
                      .filter((c) => c.status === 'ACTIVE')
                      .slice(0, 3)
                      .map((call) => (
                        <div
                          key={call.id}
                          className="rounded-xl bg-slate-950/80 border border-indigo-500/30 p-2.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="font-mono font-bold text-white">
                              {call.direction} {call.symbol} · {call.leverage}x
                            </div>
                            <div className="text-[11px] text-slate-400">{call.note}</div>
                          </div>
                          <button
                            type="button"
                            disabled={busyAction || tradingBlocked || !room.futuresEnabled}
                            onClick={() =>
                              runAction(
                                () =>
                                  submitArenaFutureOrder(room.roomCode, {
                                    symbol: call.symbol,
                                    side: call.direction === 'SHORT' ? 'SHORT_FUTURE' : 'LONG_FUTURE',
                                    leverage: call.leverage,
                                    marginAmount: Math.max(
                                      500,
                                      ((myParticipant?.cashBalance || 10000) * call.suggestedAllocationPct) / 100
                                    ),
                                    expirySteps: Math.max(3, (call.expiryStep || room.currentStep + 10) - room.currentStep),
                                    scheduledDelaySteps: Math.max(0, (call.executeAtStep || room.currentStep) - room.currentStep),
                                    directiveId: call.id,
                                  }),
                                `Contrat Future ${call.symbol} activé !`
                              )
                            }
                            className="px-3 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-slate-950 font-bold text-[11px] shrink-0 disabled:opacity-40"
                          >
                            Souscrire
                          </button>
                        </div>
                      ))}
                  </div>
                )}

                {/* Order Ticket: Spot & Futures */}
                <div className="rounded-2xl border border-slate-800 bg-slate-950/90 p-4 space-y-3 shadow-xl">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-sm text-white">
                      Passage d&apos;Ordre · {selectedSymbol}
                    </span>
                    {room.ordersFrozen && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-mono">
                        <Lock className="w-3 h-3" /> GELÉ PAR GM
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 bg-slate-900 rounded-xl p-1 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setOrderTab('spot')}
                      className={`py-1.5 rounded-lg transition ${
                        orderTab === 'spot' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Spot Direct
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrderTab('futures')}
                      className={`py-1.5 rounded-lg transition ${
                        orderTab === 'futures' ? 'bg-indigo-500 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Futures & Programmés
                    </button>
                  </div>

                  {orderTab === 'spot' ? (
                    <div className="space-y-3 text-xs">
                      <div>
                        <div className="flex justify-between text-slate-400 mb-1">
                          <span>Montant USD</span>
                          <span>Disp: {fmtUsd(myParticipant?.cashBalance)}</span>
                        </div>
                        <input
                          type="number"
                          min={100}
                          step={500}
                          value={spotUsd}
                          onChange={(e) => setSpotUsd(Number(e.target.value))}
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                        />
                        <div className="grid grid-cols-4 gap-1.5 mt-1.5">
                          {[0.1, 0.25, 0.5, 0.95].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() =>
                                setSpotUsd(Math.max(500, Math.round((myParticipant?.cashBalance || 10000) * pct)))
                              }
                              className="py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono text-slate-300 hover:border-cyan-500/50"
                            >
                              {pct === 0.95 ? 'MAX' : `${pct * 100}%`}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={busyAction || tradingBlocked}
                          onClick={() =>
                            runAction(
                              () =>
                                submitArenaSpotOrder(room.roomCode, {
                                  symbol: selectedSymbol,
                                  side: 'BUY',
                                  notionalUsd: spotUsd,
                                }),
                              `Achat Spot ${selectedSymbol} exécuté.`
                            )
                          }
                          className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold transition disabled:opacity-40"
                        >
                          <TrendingUp className="w-4 h-4" /> Acheter
                        </button>
                        <button
                          type="button"
                          disabled={busyAction || tradingBlocked || !mySpotPos}
                          onClick={() =>
                            runAction(
                              () =>
                                submitArenaSpotOrder(room.roomCode, {
                                  symbol: selectedSymbol,
                                  side: 'SELL',
                                  notionalUsd: spotUsd,
                                }),
                              `Vente Spot ${selectedSymbol} exécutée.`
                            )
                          }
                          className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold transition disabled:opacity-40"
                        >
                          <TrendingDown className="w-4 h-4" /> Vendre
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 text-xs">
                      {!room.futuresEnabled && (
                        <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[11px]">
                          Le Meneur de Jeu doit activer les Futures pour soumettre un nouveau contrat.
                        </div>
                      )}
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setFutDirection('LONG')}
                          className={`py-2 rounded-xl font-bold border ${
                            futDirection === 'LONG'
                              ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                              : 'bg-slate-900 border-slate-800 text-slate-400'
                          }`}
                        >
                          LONG FUTURE
                        </button>
                        <button
                          type="button"
                          onClick={() => setFutDirection('SHORT')}
                          className={`py-2 rounded-xl font-bold border ${
                            futDirection === 'SHORT'
                              ? 'bg-rose-500 text-white border-rose-400'
                              : 'bg-slate-900 border-slate-800 text-slate-400'
                          }`}
                        >
                          SHORT FUTURE
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-1">Marge ($)</label>
                          <input
                            type="number"
                            min={200}
                            step={500}
                            value={futMargin}
                            onChange={(e) => setFutMargin(Number(e.target.value))}
                            className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-1">
                            Levier ({futLeverage}x)
                          </label>
                          <input
                            type="range"
                            min={1}
                            max={room.maxLeverage}
                            value={futLeverage}
                            onChange={(e) => setFutLeverage(Number(e.target.value))}
                            className="w-full accent-indigo-400 mt-2"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-1">Déclenchement</label>
                          <select
                            value={futDelay}
                            onChange={(e) => setFutDelay(Number(e.target.value))}
                            className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2 py-1.5 text-white font-mono"
                          >
                            <option value={0}>Immédiat</option>
                            <option value={2}>Programmé T+2</option>
                            <option value={5}>Programmé T+5</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-1">Échéance</label>
                          <select
                            value={futExpiry}
                            onChange={(e) => setFutExpiry(Number(e.target.value))}
                            className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2 py-1.5 text-white font-mono"
                          >
                            <option value={5}>+5 bougies</option>
                            <option value={10}>+10 bougies</option>
                            <option value={20}>+20 bougies</option>
                          </select>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={busyAction || tradingBlocked || !room.futuresEnabled}
                        onClick={() =>
                          runAction(
                            () =>
                              submitArenaFutureOrder(room.roomCode, {
                                symbol: selectedSymbol,
                                side:
                                  futDelay > 0
                                    ? futDirection === 'SHORT'
                                      ? 'SCHEDULED_SELL'
                                      : 'SCHEDULED_BUY'
                                    : futDirection === 'SHORT'
                                    ? 'SHORT_FUTURE'
                                    : 'LONG_FUTURE',
                                leverage: futLeverage,
                                marginAmount: futMargin,
                                scheduledDelaySteps: futDelay,
                                expirySteps: futExpiry,
                              }),
                            futDelay > 0
                              ? `Achat Futur Programmé (T+${futDelay}) enregistré.`
                              : `Contrat Future ${futDirection} ${selectedSymbol} (${futLeverage}x) ouvert.`
                          )
                        }
                        className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 hover:from-indigo-400 hover:to-cyan-400 text-slate-950 font-bold transition disabled:opacity-40"
                      >
                        {futDelay > 0 ? `Programmer Achat Futur (T+${futDelay})` : `Ouvrir Contrat Future (${futLeverage}x)`}
                      </button>
                    </div>
                  )}
                </div>

                {/* Live Room Participants Leaderboard */}
                <div className="rounded-2xl border border-slate-800 bg-slate-950/90 p-4 space-y-3 shadow-xl">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      Classement Direct de la Salle ({room.participants.length})
                    </h3>
                  </div>
                  <div className="space-y-2">
                    {room.participants.map((p, idx) => (
                      <div
                        key={p.participantKey}
                        className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                          p.userId === user?.id && !p.isAiBot
                            ? 'bg-cyan-950/35 border-cyan-500/40'
                            : 'bg-slate-900/60 border-slate-800'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-amber-300">#{idx + 1}</span>
                            {p.isGameMaster && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                            {p.isAiBot && <Bot className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                            <span className="font-semibold text-white truncate">{p.displayName}</span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                            {fmtUsd(p.equity)} · DD {p.maxDrawdownPct.toFixed(1)}%
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right font-mono">
                            <div
                              className={`font-bold ${p.returnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}
                            >
                              {p.returnPct >= 0 ? '+' : ''}
                              {p.returnPct.toFixed(2)}%
                            </div>
                            <div className="text-[10px] text-cyan-300">{p.score} pts</div>
                          </div>
                          {isGameMaster && !p.isAiBot && p.userId && p.userId !== user?.id && (
                            <button
                              type="button"
                              title="Nommer Meneur de Jeu"
                              onClick={() =>
                                handleGmMoment({ action: 'TRANSFER_GM', transferToUserId: p.userId! })
                              }
                              className="p-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/30 text-amber-300"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
};

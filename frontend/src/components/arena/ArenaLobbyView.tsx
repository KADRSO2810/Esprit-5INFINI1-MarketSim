import React, { useMemo, useState } from 'react';
import {
  Flame,
  Calendar,
  PlusCircle,
  Users,
  Play,
  Sliders,
  KeyRound,
  Layers,
  Clock,
  ShieldCheck,
  Search,
  Trash2,
  X,
  Check,
  Filter,
} from 'lucide-react';
import {
  ARENA_TIMEFRAMES,
  ArenaAssetMeta,
  ArenaPresetSession,
  ArenaRoomSummary,
  ArenaTimeframe,
  CreateRoomPayload,
} from '../../api/arena';
import { AssetLogo } from '../ui';
import { getAssetDisplay } from '../../utils/assetCatalog';

interface ArenaLobbyViewProps {
  presets: ArenaPresetSession[];
  assets: ArenaAssetMeta[];
  rooms: ArenaRoomSummary[];
  creating: boolean;
  currentUserId?: number;
  currentUserRole?: string;
  onCreateRoom: (payload: CreateRoomPayload) => Promise<void>;
  onJoinRoom: (roomCode: string) => Promise<void>;
  onOpenRoom: (roomCode: string) => Promise<void>;
  onDeleteRoom: (roomCode: string) => Promise<void>;
}

type CategoryFilterId =
  | 'ALL'
  | 'INDICE'
  | 'ACTION'
  | 'FOREX'
  | 'MATIERE_PREMIERE'
  | 'OBLIGATION'
  | 'CRYPTO';

const CATEGORY_TABS: Array<{ id: CategoryFilterId; label: string; shortLabel: string; accent: string }> = [
  { id: 'ALL', label: 'Tous', shortLabel: 'Tous', accent: 'text-cyan-300' },
  { id: 'INDICE', label: 'Indices', shortLabel: 'Indices', accent: 'text-sky-300' },
  { id: 'ACTION', label: 'Actions (Stocks)', shortLabel: 'Actions', accent: 'text-emerald-300' },
  { id: 'FOREX', label: 'Forex & Devises', shortLabel: 'Forex', accent: 'text-teal-300' },
  { id: 'MATIERE_PREMIERE', label: 'Matières Premières', shortLabel: 'Matières 1ères', accent: 'text-amber-300' },
  { id: 'OBLIGATION', label: 'Obligations', shortLabel: 'Obligations', accent: 'text-indigo-300' },
  { id: 'CRYPTO', label: 'Crypto', shortLabel: 'Crypto', accent: 'text-violet-300' },
];

const CATEGORY_BADGE_LABELS: Record<string, string> = {
  INDICE: 'Indice',
  ACTION: 'Action',
  FOREX: 'Forex',
  MATIERE_PREMIERE: 'Matière 1ère',
  OBLIGATION: 'Obligation',
  CRYPTO: 'Crypto',
};

export const ArenaLobbyView: React.FC<ArenaLobbyViewProps> = ({
  presets,
  assets,
  rooms,
  creating,
  currentUserId,
  currentUserRole,
  onCreateRoom,
  onJoinRoom,
  onOpenRoom,
  onDeleteRoom,
}) => {
  const [tab, setTab] = useState<'presets' | 'custom' | 'rooms'>('presets');
  const [joinCode, setJoinCode] = useState('');

  // Custom 1970-2023 builder state
  const [customTitle, setCustomTitle] = useState('Session Multi-Actifs 1987–2023');
  const [startDate, setStartDate] = useState('1987-07-01');
  const [endDate, setEndDate] = useState('1988-06-30');
  const [timeframe, setTimeframe] = useState<ArenaTimeframe>('1D');
  const [selectedSymbols, setSelectedSymbols] = useState<string[]>([
    '^GSPC',
    'IBM',
    'AAPL',
    'GC=F',
    'GBPUSD=X',
    '^TNX',
  ]);
  const [capital, setCapital] = useState(100000);
  const [maxLeverage, setMaxLeverage] = useState(5);
  const [includeBots, setIncludeBots] = useState(true);
  const [futuresEnabled, setFuturesEnabled] = useState(true);

  // Category filter, search & period-availability filter
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilterId>('ALL');
  const [assetSearch, setAssetSearch] = useState('');
  const [onlyAvailableInPeriod, setOnlyAvailableInPeriod] = useState(true);

  // Room deletion confirmation state
  const [confirmDeleteCode, setConfirmDeleteCode] = useState<string | null>(null);
  const [deletingCode, setDeletingCode] = useState<string | null>(null);

  const startYear = Number(startDate.slice(0, 4)) || 1970;

  const handleStartDateChange = (nextDate: string) => {
    setStartDate(nextDate);
    const nextYear = Number(nextDate.slice(0, 4)) || 1970;
    setSelectedSymbols((prev) => {
      const stillValid = prev.filter((sym) => {
        const meta = assets.find((a) => a.symbol === sym);
        return !meta || meta.firstYear <= nextYear;
      });
      return stillValid.length > 0 ? stillValid : ['^GSPC'];
    });
  };

  const toggleAsset = (sym: string) => {
    setSelectedSymbols((prev) =>
      prev.includes(sym) ? (prev.length > 1 ? prev.filter((s) => s !== sym) : prev) : [...prev, sym]
    );
  };

  const availableCountsByCategory = useMemo(() => {
    const counts: Record<CategoryFilterId, number> = {
      ALL: 0,
      INDICE: 0,
      ACTION: 0,
      FOREX: 0,
      MATIERE_PREMIERE: 0,
      OBLIGATION: 0,
      CRYPTO: 0,
    };
    for (const a of assets) {
      if (a.firstYear <= startYear) {
        counts.ALL += 1;
        const cat = a.category as CategoryFilterId;
        if (cat in counts) counts[cat] += 1;
      }
    }
    return counts;
  }, [assets, startYear]);

  const filteredAssets = useMemo(() => {
    const q = assetSearch.trim().toLowerCase();
    return assets
      .filter((a) => {
        if (categoryFilter !== 'ALL' && a.category !== categoryFilter) return false;
        if (onlyAvailableInPeriod && a.firstYear > startYear) return false;
        if (!q) return true;
        const disp = getAssetDisplay(a.symbol, a.name);
        return (
          a.symbol.toLowerCase().includes(q) ||
          a.name.toLowerCase().includes(q) ||
          a.sector.toLowerCase().includes(q) ||
          disp.displaySymbol.toLowerCase().includes(q) ||
          disp.realName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aAvail = a.firstYear <= startYear ? 0 : 1;
        const bAvail = b.firstYear <= startYear ? 0 : 1;
        if (aAvail !== bAvail) return aAvail - bAvail;
        return a.name.localeCompare(b.name, 'fr');
      });
  }, [assets, categoryFilter, onlyAvailableInPeriod, startYear, assetSearch]);

  const handleConfirmDelete = async (roomCode: string) => {
    setDeletingCode(roomCode);
    try {
      await onDeleteRoom(roomCode);
      setConfirmDeleteCode(null);
    } finally {
      setDeletingCode(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-slate-800 bg-gradient-to-br from-slate-950 via-[#0a1326] to-cyan-950/35 p-6 md:p-8 shadow-2xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 text-xs font-mono">
              <Flame className="w-3.5 h-3.5 text-amber-400" />
              FLASH CRASH ARENA v2 · DONNÉES HISTORIQUES RÉELLES 1970 – 2023
            </div>
            <h1 className="text-2xl md:text-3xl font-black tracking-tight text-white">
              Salles de Trading Multi-Actifs &amp; Meneur de Jeu
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Affrontez les grands chocs boursiers de 1973 à 2023 sur courbes chandeliers{' '}
              <span className="font-mono text-cyan-300">1m → 1M</span>. Créez une salle prédéfinie ou sur mesure
              (Actions, Forex, Matières Premières, Obligations, Indices &amp; Crypto), devenez{' '}
              <strong className="text-amber-300">Meneur de Jeu</strong>, lancez des{' '}
              <strong className="text-indigo-300">Achats Futurs</strong> et orchestrez l&apos;horloge.
            </p>
          </div>

          {/* Join by Code Box */}
          <div className="rounded-2xl bg-slate-950/80 border border-slate-800 p-4 min-w-[280px] space-y-2.5">
            <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-cyan-400" />
              Rejoindre une Room existante
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="ARENA-XXXX"
                className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-white uppercase focus:outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                disabled={creating || !joinCode.trim()}
                onClick={() => onJoinRoom(joinCode.trim())}
                className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition disabled:opacity-50"
              >
                Rejoindre
              </button>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 mt-6 pt-4 border-t border-slate-800/80">
          {[
            { id: 'presets', label: 'Sessions Prédéfinies (1973–2023)', icon: Calendar },
            { id: 'custom', label: 'Créer une Session Libre (1970–2023)', icon: Sliders },
            { id: 'rooms', label: `Salles Actives (${rooms.length})`, icon: Users },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition ${
                  active
                    ? 'bg-cyan-500 text-slate-950 shadow-lg shadow-cyan-500/20'
                    : 'bg-slate-900/80 border border-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab 1: Predefined Historical Sessions */}
      {tab === 'presets' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {presets.map((preset) => (
            <div
              key={preset.id}
              className="group relative flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-950/85 p-5 hover:border-cyan-500/50 transition-all shadow-xl"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span
                      className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold mb-2 border"
                      style={{
                        backgroundColor: `${preset.themeColor}22`,
                        borderColor: `${preset.themeColor}55`,
                        color: preset.themeColor,
                      }}
                    >
                      {preset.eraLabel} · {preset.difficulty}
                    </span>
                    <h3 className="text-base font-bold text-white leading-snug">{preset.name}</h3>
                    <p className="text-xs text-slate-400 mt-0.5">{preset.subtitle}</p>
                  </div>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed line-clamp-3">{preset.lore}</p>

                <div className="flex flex-wrap gap-1.5">
                  {preset.assets.map((sym) => {
                    const disp = getAssetDisplay(sym);
                    return (
                      <span
                        key={sym}
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 text-[11px] text-cyan-300"
                        title={`${disp.realName} (${disp.displaySymbol})`}
                      >
                        <AssetLogo symbol={sym} size="xs" />
                        <span className="font-semibold text-white">{disp.shortName}</span>
                        <span className="font-mono text-[10px] text-slate-400">{disp.displaySymbol}</span>
                      </span>
                    );
                  })}
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-900 text-[11px] font-mono">
                  <div>
                    <span className="text-slate-500 block">Drawdown</span>
                    <span className="text-rose-400 font-bold">{preset.historicalMaxDrawdown}%</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">VIX Pic</span>
                    <span className="text-amber-300 font-bold">{preset.vixPeak}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Unité Reco</span>
                    <span className="text-cyan-300 font-bold">{preset.recommendedTimeframe}</span>
                  </div>
                </div>
              </div>

              <div className="pt-4 mt-4 border-t border-slate-900 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400 font-mono">
                  {preset.startDate} → {preset.endDate}
                </span>
                <button
                  type="button"
                  disabled={creating}
                  onClick={() =>
                    onCreateRoom({
                      presetId: preset.id,
                      title: preset.name,
                      activeTimeframe: preset.recommendedTimeframe,
                      initialCapital: 100000,
                      maxLeverage: 5,
                      includeAiBots: true,
                      futuresEnabled: true,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-400 hover:to-blue-400 text-slate-950 text-xs font-bold transition disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" /> Lancer (Meneur)
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 2: Custom Multi-Asset 1970-2023 Session Builder */}
      {tab === 'custom' && (
        <div className="rounded-2xl border border-slate-800 bg-slate-950/90 p-6 space-y-5 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-cyan-400" />
                Créateur de Salle Historique Multi-Actifs (1970–2023)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Configurez votre période historique, triez vos actifs par classe (Actions, Forex, Matières Premières, Obligations, Indices, Crypto) et lancez la salle.
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-xs font-mono font-bold text-cyan-300">
              {availableCountsByCategory.ALL} actifs disponibles dès {startYear}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="lg:col-span-2">
              <label className="block text-slate-400 mb-1.5">Nom de la salle</label>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1.5">Date début (≥ 1970-01-02)</label>
              <input
                type="date"
                min="1970-01-02"
                max="2023-12-15"
                value={startDate}
                onChange={(e) => handleStartDateChange(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1.5">Date fin (≤ 2023-12-31)</label>
              <input
                type="date"
                min="1970-02-01"
                max="2023-12-31"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
            <div>
              <label className="block text-slate-400 mb-1.5 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-cyan-400" /> Chandeliers initiaux (1m → 1M)
              </label>
              <select
                value={timeframe}
                onChange={(e) => setTimeframe(e.target.value as ArenaTimeframe)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-cyan-300 font-mono"
              >
                {ARENA_TIMEFRAMES.map((tf) => (
                  <option key={tf} value={tf}>
                    {tf}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1.5">Capital Initial ($)</label>
              <input
                type="number"
                min={5000}
                max={5000000}
                step={5000}
                value={capital}
                onChange={(e) => setCapital(Number(e.target.value))}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1.5">Levier Futures Max ({maxLeverage}x)</label>
              <input
                type="range"
                min={1}
                max={15}
                value={maxLeverage}
                onChange={(e) => setMaxLeverage(Number(e.target.value))}
                className="w-full accent-cyan-400 mt-2"
              />
            </div>
            <div className="flex flex-col justify-end gap-2">
              <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeBots}
                  onChange={(e) => setIncludeBots(e.target.checked)}
                  className="accent-cyan-400"
                />
                Inclure concurrents IA Quant
              </label>
              <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={futuresEnabled}
                  onChange={(e) => setFuturesEnabled(e.target.checked)}
                  className="accent-indigo-400"
                />
                Activer Achats Futurs &amp; Levier
              </label>
            </div>
          </div>

          {/* Multi-Asset Selector with Category Sorting & Search */}
          <div className="space-y-3 pt-2 border-t border-slate-800/80">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-cyan-400" />
                Sélection Multi-Actifs ({selectedSymbols.length} sélectionné{selectedSymbols.length > 1 ? 's' : ''})
              </span>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={onlyAvailableInPeriod}
                    onChange={(e) => setOnlyAvailableInPeriod(e.target.checked)}
                    className="accent-cyan-400"
                  />
                  Uniquement disponibles dès {startYear}
                </label>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={assetSearch}
                    onChange={(e) => setAssetSearch(e.target.value)}
                    placeholder="Rechercher : Apple, Or, EUR/USD, Bitcoin..."
                    className="bg-slate-900 border border-slate-700 rounded-xl pl-8 pr-7 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400 w-64"
                  />
                  {assetSearch && (
                    <button
                      type="button"
                      onClick={() => setAssetSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Category Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 mr-1">
                <Filter className="w-3 h-3 text-cyan-400" /> Trier :
              </span>
              {CATEGORY_TABS.map((cat) => {
                const isActive = categoryFilter === cat.id;
                const availCount = availableCountsByCategory[cat.id];
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition ${
                      isActive
                        ? 'bg-cyan-500 text-slate-950 border-cyan-400 shadow-sm'
                        : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                    }`}
                  >
                    <span>{cat.label}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                        isActive ? 'bg-slate-950/20 text-slate-950' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {availCount}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Selected Assets Preview Strip */}
            {selectedSymbols.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mr-1">
                  Panier salle :
                </span>
                {selectedSymbols.map((sym) => {
                  const meta = assets.find((a) => a.symbol === sym);
                  const disp = getAssetDisplay(sym, meta?.name);
                  return (
                    <span
                      key={sym}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-cyan-500/15 border border-cyan-400/40 text-[11px] text-white"
                    >
                      <AssetLogo symbol={sym} size="xs" />
                      <span className="font-semibold">{disp.shortName}</span>
                      <span className="font-mono text-[10px] text-cyan-300">{disp.displaySymbol}</span>
                      {selectedSymbols.length > 1 && (
                        <button
                          type="button"
                          onClick={() => toggleAsset(sym)}
                          className="text-slate-400 hover:text-rose-400 ml-0.5"
                          title="Retirer de la salle"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  );
                })}
              </div>
            )}

            {/* Assets Grid */}
            {filteredAssets.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6 text-center text-xs text-slate-400">
                Aucun actif dans cette catégorie n&apos;était encore coté en {startYear}. Avancez la date de début ou décochez le filtre de période.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
                {filteredAssets.map((a) => {
                  const available = a.firstYear <= startYear;
                  const active = selectedSymbols.includes(a.symbol);
                  const disp = getAssetDisplay(a.symbol, a.name);
                  const catLabel = CATEGORY_BADGE_LABELS[a.category] || a.category;
                  return (
                    <button
                      key={a.symbol}
                      type="button"
                      disabled={!available}
                      onClick={() => toggleAsset(a.symbol)}
                      title={`${a.name} (${disp.displaySymbol}) — ${a.description}`}
                      className={`text-left p-2.5 rounded-xl border transition flex items-start gap-2.5 ${
                        !available
                          ? 'bg-slate-900/30 border-slate-900 text-slate-600 cursor-not-allowed opacity-60'
                          : active
                          ? 'bg-cyan-500/15 border-cyan-400 text-white shadow-sm ring-1 ring-cyan-400/40'
                          : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-cyan-500/40'
                      }`}
                    >
                      <AssetLogo symbol={a.symbol} size="md" className="mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-xs text-white truncate">{a.name}</span>
                          {active && (
                            <Check className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-1 mt-0.5">
                          <span className="font-mono font-semibold text-[11px] text-cyan-300 truncate">
                            {disp.displaySymbol}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400 shrink-0">
                            ≥{a.firstYear}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 truncate mt-0.5">
                          {catLabel} · {a.sector}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={creating}
              onClick={() =>
                onCreateRoom({
                  title: customTitle,
                  presetId: 'CUSTOM',
                  assets: selectedSymbols,
                  startDate,
                  endDate,
                  activeTimeframe: timeframe,
                  initialCapital: capital,
                  maxLeverage,
                  includeAiBots: includeBots,
                  futuresEnabled,
                })
              }
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 text-slate-950 font-bold text-sm shadow-lg shadow-cyan-500/20 transition disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4" /> Créer la Room &amp; Devenir Meneur de Jeu
            </button>
          </div>
        </div>
      )}

      {/* Tab 3: Active Rooms */}
      {tab === 'rooms' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {rooms.length === 0 ? (
            <div className="md:col-span-2 rounded-2xl border border-slate-800 bg-slate-950/70 p-8 text-center text-sm text-slate-400">
              Aucune salle créée pour le moment. Lancez une session prédéfinie ou créez une room personnalisée !
            </div>
          ) : (
            rooms.map((r) => {
              const canDelete =
                currentUserRole === 'ADMIN' ||
                (currentUserId != null && r.hostUserId != null && r.hostUserId === currentUserId);
              const isConfirming = confirmDeleteCode === r.roomCode;
              const isDeleting = deletingCode === r.roomCode;

              return (
                <div
                  key={r.roomCode}
                  className="rounded-2xl border border-slate-800 bg-slate-950/85 p-4 flex flex-col justify-between gap-3 shadow-lg"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                          {r.roomCode}
                        </span>
                        <span className="text-[11px] font-mono text-amber-300">GM: {r.gameMasterName}</span>
                      </div>
                      <h4 className="font-bold text-white mt-1.5">{r.title}</h4>
                      <p className="text-xs text-slate-400 font-mono">
                        {r.startDate} → {r.endDate} · {r.activeTimeframe} · Manche #{r.sessionIndex}
                      </p>
                    </div>
                    <span className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono text-slate-300 shrink-0">
                      {r.status}
                    </span>
                  </div>

                  {/* Asset pills with real logos & names */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {r.assets.map((sym) => {
                      const disp = getAssetDisplay(sym);
                      return (
                        <span
                          key={sym}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 text-[10px] text-slate-300"
                          title={`${disp.realName} (${disp.displaySymbol})`}
                        >
                          <AssetLogo symbol={sym} size="xs" />
                          <span className="font-semibold text-white">{disp.shortName}</span>
                        </span>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-900">
                    <span className="text-xs text-slate-400">
                      {r.participantCount} participant{r.participantCount > 1 ? 's' : ''}
                    </span>

                    <div className="flex items-center gap-2">
                      {canDelete &&
                        (isConfirming ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => handleConfirmDelete(r.roomCode)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              {isDeleting ? 'Suppression...' : 'Confirmer'}
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteCode(null)}
                              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition"
                            >
                              Annuler
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCode(r.roomCode)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-600 border border-rose-500/35 text-rose-300 hover:text-white text-xs font-bold transition"
                            title="Supprimer définitivement cette salle"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Supprimer
                          </button>
                        ))}

                      <button
                        type="button"
                        onClick={() => onOpenRoom(r.roomCode)}
                        className="px-3.5 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition"
                      >
                        Entrer
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};

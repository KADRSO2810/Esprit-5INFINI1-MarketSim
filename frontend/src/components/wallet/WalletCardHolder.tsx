import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CreditCard,
  Plus,
  RotateCw,
  Wifi,
  ShieldCheck,
  Shield,
  Trash2,
  Sparkles,
  Check,
  X,
  ArrowDownLeft,
  ArrowUpRight,
  Zap,
  SlidersHorizontal,
  Wallet,
} from 'lucide-react';
import {
  PortfolioSummary,
  PositionItem,
  WalletAssetCardItem,
  WalletAssetClass,
  WalletDeckResponse,
  getWalletDeck,
  createWalletCard,
  deleteWalletCard,
  fundWalletCard,
  withdrawAllFromWalletCard,
  applyStructurerToWallet,
} from '../../api/trading';
import { useTheme } from '../../context/ThemeContext';
import { AnimatedNumber, StatusAlert } from '../ui';

interface WalletCardHolderProps {
  summary: PortfolioSummary | null;
  positions: PositionItem[];
  holderEmail?: string;
  onSwitchToAssets?: () => void;
  onOpenLimits?: () => void;
  onDeckUpdated?: (deck: WalletDeckResponse) => void;
  deckVersion?: number;
}

const THEME_STYLES: Record<
  string,
  { gradient: string; glow: string; badge: string; textAccent: string; dot: string }
> = {
  obsidian: {
    gradient: 'from-[#161E2E] via-[#0B101B] to-[#1D283A]',
    glow: 'rgba(139, 92, 246, 0.28)',
    badge: 'bg-violet-500/20 text-violet-200 border-violet-400/35',
    textAccent: 'text-violet-300',
    dot: 'bg-violet-400',
  },
  gold: {
    gradient: 'from-[#422D0B] via-[#261905] to-[#573B0C]',
    glow: 'rgba(245, 158, 11, 0.30)',
    badge: 'bg-amber-400/20 text-amber-200 border-amber-400/40',
    textAccent: 'text-amber-300',
    dot: 'bg-amber-400',
  },
  emerald: {
    gradient: 'from-[#073327] via-[#051F18] to-[#0B4A38]',
    glow: 'rgba(16, 185, 129, 0.28)',
    badge: 'bg-emerald-400/20 text-emerald-200 border-emerald-400/40',
    textAccent: 'text-emerald-300',
    dot: 'bg-emerald-400',
  },
  sapphire: {
    gradient: 'from-[#132654] via-[#0B1531] to-[#1E3A7A]',
    glow: 'rgba(56, 189, 248, 0.30)',
    badge: 'bg-sky-400/20 text-sky-200 border-sky-400/40',
    textAccent: 'text-sky-300',
    dot: 'bg-sky-400',
  },
  crimson: {
    gradient: 'from-[#451120] via-[#240812] to-[#5E172B]',
    glow: 'rgba(244, 63, 94, 0.28)',
    badge: 'bg-rose-400/20 text-rose-200 border-rose-400/40',
    textAccent: 'text-rose-200',
    dot: 'bg-rose-400',
  },
};

const ASSET_CLASS_META: Record<
  WalletAssetClass,
  { name: string; defaultLabel: string; defaultTheme: 'sapphire' | 'obsidian' | 'emerald' | 'gold' | 'crimson' }
> = {
  EQUITY: { name: 'Actions & ETFs', defaultLabel: 'Carte Actions & ETFs', defaultTheme: 'sapphire' },
  CRYPTO: { name: 'Crypto 24/7', defaultLabel: 'Carte Crypto 24/7', defaultTheme: 'obsidian' },
  FOREX: { name: 'Devises Forex', defaultLabel: 'Carte Devises Forex', defaultTheme: 'emerald' },
  COMMODITY: { name: 'Matières Premières', defaultLabel: 'Carte Matières Premières', defaultTheme: 'gold' },
  BOND: { name: 'Obligations & Taux', defaultLabel: 'Carte Obligations & Taux', defaultTheme: 'crimson' },
};

const fmtUsd = (n: number) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const WalletCardHolder: React.FC<WalletCardHolderProps> = ({
  summary,
  positions,
  holderEmail,
  onSwitchToAssets,
  onOpenLimits,
  onDeckUpdated,
  deckVersion = 0,
}) => {
  const { isDark } = useTheme();
  const holderName = useMemo(() => {
    if (!holderEmail) return 'TRADER VIP';
    return holderEmail.split('@')[0].replace(/[._-]/g, ' ').toUpperCase().slice(0, 22);
  }, [holderEmail]);

  const [deck, setDeck] = useState<WalletDeckResponse | null>(null);
  const [loadingDeck, setLoadingDeck] = useState(true);
  const [selectedSlotId, setSelectedSlotId] = useState<string>('liquidity');
  const [isFlipped, setIsFlipped] = useState(false);

  // Create card drawer
  const [showAddForm, setShowAddForm] = useState(false);
  const [newClass, setNewClass] = useState<WalletAssetClass>('CRYPTO');
  const [newLabel, setNewLabel] = useState('');
  const [newTheme, setNewTheme] = useState<'obsidian' | 'gold' | 'emerald' | 'sapphire' | 'crimson'>('obsidian');

  // Transfer funding state
  const [transferDir, setTransferDir] = useState<'FROM_LIQUIDITY' | 'TO_LIQUIDITY'>('FROM_LIQUIDITY');
  const [fundAmount, setFundAmount] = useState('5000');
  const [busyAction, setBusyAction] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [transferAnimKey, setTransferAnimKey] = useState<number>(0);

  const loadDeck = useCallback(async () => {
    try {
      const res = await getWalletDeck(0);
      setDeck(res);
      setSelectedSlotId((prev) => {
        if (prev === 'liquidity' || prev === 'vip') return prev;
        const stillExists = res.cards.some((c) => `asset-${c.id}` === prev);
        if (stillExists) return prev;
        return res.cards.length > 0 ? `asset-${res.cards[0].id}` : 'liquidity';
      });
    } catch {
      // Keep previous deck if offline
    } finally {
      setLoadingDeck(false);
    }
  }, []);

  useEffect(() => {
    loadDeck();
  }, [loadDeck, deckVersion, summary?.cash, summary?.equity, positions.length]);

  useEffect(() => {
    if (deck && deck.availableAssetClasses.length > 0) {
      const nextCls = deck.availableAssetClasses[0];
      setNewClass(nextCls);
      setNewTheme(ASSET_CLASS_META[nextCls].defaultTheme);
    }
  }, [deck?.availableAssetClasses.join(',')]);

  const activeAssetCard = useMemo<WalletAssetCardItem | null>(() => {
    if (!deck || !selectedSlotId.startsWith('asset-')) return null;
    const rawId = Number(selectedSlotId.replace('asset-', ''));
    return deck.cards.find((c) => c.id === rawId) ?? null;
  }, [deck, selectedSlotId]);

  const cashTotal = deck?.totalCash ?? summary?.cash ?? 0;
  const freeLiquidity = deck?.freeLiquidityCash ?? cashTotal;
  const allocatedCardsTotal = deck?.allocatedCardsTotal ?? 0;
  const equity = deck?.portfolioEquity ?? summary?.equity ?? 0;
  const cashShieldAmount = deck?.cashShieldAmount ?? 0;
  const cashShieldPct = deck?.cashShieldPct ?? 10;

  const handleSelectSlot = (slotId: string) => {
    setFeedback(null);
    if (slotId === selectedSlotId) {
      setIsFlipped((f) => !f);
    } else {
      setSelectedSlotId(slotId);
      setIsFlipped(false);
      if (slotId.startsWith('asset-') && deck) {
        const card = deck.cards.find((c) => `asset-${c.id}` === slotId);
        if (card) {
          const suggested = Math.min(card.maxFundableNow, Math.max(500, card.structurerTargetAmount));
          if (suggested >= 1) setFundAmount(String(Math.round(suggested)));
        }
      }
    }
  };

  const handleCreateCard = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setBusyAction(true);
      setFeedback(null);
      const updated = await createWalletCard({
        assetClass: newClass,
        cardLabel: newLabel.trim() || ASSET_CLASS_META[newClass].defaultLabel,
        cardTheme: newTheme,
      });
      setDeck(updated);
      onDeckUpdated?.(updated);
      const created = updated.cards.find((c) => c.assetClass === newClass);
      if (created) setSelectedSlotId(`asset-${created.id}`);
      setNewLabel('');
      setShowAddForm(false);
      setFeedback({ ok: true, msg: `Carte ${ASSET_CLASS_META[newClass].name} ajoutée au portefeuille.` });
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Impossible de créer la carte.';
      setFeedback({ ok: false, msg });
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteCard = async (card: WalletAssetCardItem) => {
    try {
      setBusyAction(true);
      setFeedback(null);
      const updated = await deleteWalletCard(card.id);
      setDeck(updated);
      onDeckUpdated?.(updated);
      setSelectedSlotId(updated.cards.length > 0 ? `asset-${updated.cards[0].id}` : 'liquidity');
      setIsFlipped(false);
      setFeedback({
        ok: true,
        msg:
          card.allocatedCash > 0
            ? `Carte ${card.cardLabel} supprimée : ${fmtUsd(card.allocatedCash)} restitués sur la Carte Liquidité.`
            : `Carte ${card.cardLabel} supprimée du portefeuille.`,
      });
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Suppression impossible.';
      setFeedback({ ok: false, msg });
    } finally {
      setBusyAction(false);
    }
  };

  const handleFundTransfer = async (
    card: WalletAssetCardItem,
    customAmt?: number,
    overrideDirection?: 'FROM_LIQUIDITY' | 'TO_LIQUIDITY'
  ) => {
    const dir = overrideDirection ?? transferDir;
    const val = customAmt ?? Number(fundAmount);
    if (!Number.isFinite(val) || val < 0.01) {
      setFeedback({ ok: false, msg: 'Montant minimum de transfert : $0.01.' });
      return;
    }
    try {
      setBusyAction(true);
      setFeedback(null);
      const updated = await fundWalletCard(card.id, Number(val.toFixed(2)), dir);
      setDeck(updated);
      onDeckUpdated?.(updated);
      setTransferAnimKey(Date.now());
      setFeedback({
        ok: true,
        msg:
          dir === 'FROM_LIQUIDITY'
            ? `+${fmtUsd(val)} transférés de Carte Liquidité vers ${card.cardLabel}.`
            : `${fmtUsd(val)} renvoyés de ${card.cardLabel} vers Carte Liquidité.`,
      });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Transfert bloqué par la politique de risque.';
      setFeedback({ ok: false, msg });
    } finally {
      setBusyAction(false);
    }
  };

  const handleWithdrawAll = async (card: WalletAssetCardItem) => {
    if (card.allocatedCash <= 0) {
      setFeedback({ ok: false, msg: `La carte ${card.cardLabel} est déjà vide ($0.00).` });
      return;
    }
    try {
      setBusyAction(true);
      setFeedback(null);
      const previous = card.allocatedCash;
      const updated = await withdrawAllFromWalletCard(card.id);
      setDeck(updated);
      onDeckUpdated?.(updated);
      setTransferAnimKey(Date.now());
      setFeedback({
        ok: true,
        msg: `Tout le solde de ${card.cardLabel} (${fmtUsd(previous)}) a été transféré automatiquement vers la Carte Liquidité.`,
      });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Impossible de vider la carte vers Carte Liquidité.';
      setFeedback({ ok: false, msg });
    } finally {
      setBusyAction(false);
    }
  };

  const handleApplyStructurer = async () => {
    try {
      setBusyAction(true);
      setFeedback(null);
      const updated = await applyStructurerToWallet(null);
      setDeck(updated);
      onDeckUpdated?.(updated);
      setTransferAnimKey(Date.now());
      setFeedback({
        ok: true,
        msg: `Allocation Structureur HDSF appliquée (${fmtUsd(updated.allocatedCardsTotal)} sur cartes, ${updated.cashShieldPct.toFixed(1)}% bouclier conservés en liquidités).`,
      });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Impossible d’appliquer le structureur HDSF.';
      setFeedback({ ok: false, msg });
    } finally {
      setBusyAction(false);
    }
  };

  // Resolve active 3D card presentation
  const activeVisual = useMemo(() => {
    if (selectedSlotId === 'vip') {
      const totalPnl = (summary?.unrealizedPnl ?? 0) + (summary?.realizedPnl ?? 0);
      return {
        id: 'vip',
        label: 'MarketSim Black Metal',
        subtitle: 'PATRIMOINE TOTAL DU PORTEFEUILLE',
        amountLabel: 'EQUITY GLOBALE',
        amountValue: fmtUsd(equity),
        network: 'QUANT VIP',
        theme: 'obsidian',
        last4: '2026',
        back1: `PnL Net : ${totalPnl >= 0 ? '+' : '-'}${fmtUsd(Math.abs(totalPnl))}`,
        back2: `${deck?.cards.length ?? 0} cartes d'actifs · Plafond portefeuille ${deck?.maxPortfolioExposurePct ?? 100}%`,
      };
    }
    if (!activeAssetCard) {
      return {
        id: 'liquidity',
        label: 'Carte Liquidité Platinum',
        subtitle: 'RÉSERVOIR SOURCE POUR ALIMENTER VOS CARTES',
        amountLabel: 'LIQUIDITÉS LIBRES',
        amountValue: fmtUsd(freeLiquidity),
        network: 'FUNDING USD',
        theme: 'emerald',
        last4: '9011',
        back1: `Total cash : ${fmtUsd(cashTotal)} (${fmtUsd(allocatedCardsTotal)} déjà placés sur cartes)`,
        back2: `Bouclier CPPI Structureur conseillé : ${fmtUsd(cashShieldAmount)} (${cashShieldPct.toFixed(1)}%)`,
      };
    }
    return {
      id: `asset-${activeAssetCard.id}`,
      label: activeAssetCard.cardLabel,
      subtitle: `TYPE D'ACTIF · ${activeAssetCard.assetClassLabel.toUpperCase()}`,
      amountLabel: 'SOLDE ALLOUÉ SUR CARTE',
      amountValue: fmtUsd(activeAssetCard.allocatedCash),
      network: activeAssetCard.assetClass,
      theme: activeAssetCard.cardTheme,
      last4: activeAssetCard.last4,
      back1: `Plafond Gestion Risque : ${activeAssetCard.riskMaxPct.toFixed(0)}% (${fmtUsd(activeAssetCard.riskMaxAmount)})`,
      back2: `Cible Structureur HDSF : ${activeAssetCard.structurerTargetPct.toFixed(1)}% (${fmtUsd(activeAssetCard.structurerTargetAmount)})`,
    };
  }, [selectedSlotId, activeAssetCard, summary, equity, deck, freeLiquidity, cashTotal, allocatedCardsTotal, cashShieldAmount, cashShieldPct]);

  const activeStyle = THEME_STYLES[activeVisual.theme] ?? THEME_STYLES.obsidian;

  return (
    <div className="space-y-4">
      {/* Top Governance Bar: Carte Liquidités -> Alimenter via Risque & Structureur */}
      <div
        className={`rounded-2xl border p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 ${
          isDark
            ? 'bg-gradient-to-r from-[#0B1926] via-[#0C1423] to-[#12162A] border-emerald-500/25'
            : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold flex items-center gap-1">
              <Wallet className="w-3 h-3" /> Carte Liquidité Disponible
            </div>
            <div className={`text-lg font-black font-mono tabular-nums ${isDark ? 'text-white' : 'text-slate-900'}`}>
              <AnimatedNumber value={freeLiquidity} format={fmtUsd} />
              <span className="text-[11px] font-normal text-slate-400 ml-2">
                / {fmtUsd(cashTotal)} cash ({fmtUsd(allocatedCardsTotal)} alloués)
              </span>
            </div>
          </div>

          <div className="hidden sm:block h-8 w-px bg-white/10" />

          <div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-sky-400 font-bold flex items-center gap-1">
              <Shield className="w-3 h-3" /> Bouclier Structureur CPPI
            </div>
            <div className="text-xs font-mono text-slate-300 tabular-nums mt-0.5">
              Réserve recommandée : <strong className="text-sky-300">{fmtUsd(cashShieldAmount)}</strong> ({cashShieldPct.toFixed(1)}%)
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenLimits && (
            <button
              type="button"
              onClick={onOpenLimits}
              className="px-3 py-1.5 rounded-xl bg-[#101A2B] hover:bg-[#192841] border border-sky-500/30 text-xs font-semibold text-sky-300 flex items-center gap-1.5 transition"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" /> Limites Risque
            </button>
          )}
          <button
            type="button"
            disabled={busyAction || loadingDeck}
            onClick={handleApplyStructurer}
            className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500/20 to-amber-500/20 hover:from-emerald-500/30 hover:to-amber-500/30 border border-emerald-400/45 text-xs font-bold text-emerald-200 flex items-center gap-1.5 transition-colors duration-150 active:scale-[0.98] disabled:opacity-40"
            title="Alimente automatiquement les cartes depuis la Carte Liquidité selon le Structureur HDSF et vos plafonds Gestion de Risque"
          >
            <Zap className="w-3.5 h-3.5 text-amber-300" />
            <span>Répartir via Structureur HDSF</span>
          </button>
        </div>
      </div>

      {/* Main Two-Column Wallet Card Slots + 3D Funding & Control Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT: Leather Card Slots */}
        <div
          className={`lg:col-span-5 rounded-2xl border p-4 relative overflow-hidden ${
            isDark
              ? 'bg-gradient-to-b from-[#121A28] to-[#0A101B] border-subtle'
              : 'bg-slate-100 border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-[10px] font-mono uppercase tracking-widest text-sky-400 font-bold flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5" /> Casiers Cartes ({(deck?.cards.length ?? 0) + 2})
            </span>
            {deck && deck.availableAssetClasses.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAddForm((s) => !s)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-[10px] font-mono font-bold text-sky-300 transition"
              >
                {showAddForm ? <X className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                {showAddForm ? 'Fermer' : 'Ajouter carte'}
              </button>
            )}
          </div>

          {/* Add Asset Class Card Drawer */}
          <AnimatePresence>
            {showAddForm && deck && deck.availableAssetClasses.length > 0 && (
              <motion.form
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                onSubmit={handleCreateCard}
                className="mb-3 p-3 rounded-xl bg-[#070B14]/90 border border-sky-500/30 space-y-2.5 overflow-hidden"
              >
                <div className="text-[11px] font-bold text-white flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3 text-sky-400" /> Créer une carte par type d’actif
                </div>
                <select
                  value={newClass}
                  onChange={(e) => {
                    const cls = e.target.value as WalletAssetClass;
                    setNewClass(cls);
                    setNewTheme(ASSET_CLASS_META[cls].defaultTheme);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#0E1626] border border-subtle text-xs font-mono text-white"
                >
                  {deck.availableAssetClasses.map((cls) => (
                    <option key={cls} value={cls}>
                      {ASSET_CLASS_META[cls]?.name ?? cls} ({cls})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  maxLength={40}
                  placeholder={ASSET_CLASS_META[newClass]?.defaultLabel}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#0E1626] border border-subtle text-xs text-white focus:outline-none focus:border-sky-500"
                />
                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-1.5">
                    {(['obsidian', 'gold', 'emerald', 'sapphire', 'crimson'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setNewTheme(t)}
                        className={`w-5 h-5 rounded-full bg-gradient-to-br ${THEME_STYLES[t].gradient} border-2 transition ${
                          newTheme === t ? 'border-white scale-110' : 'border-white/25'
                        }`}
                      />
                    ))}
                  </div>
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="px-3 py-1 rounded-lg btn-primary-cyan text-[11px] font-bold flex items-center gap-1"
                  >
                    <Check className="w-3 h-3" /> Créer carte
                  </button>
                </div>
              </motion.form>
            )}
          </AnimatePresence>

          {/* Stacked Slots List (hitbox stable : aucune vibration au survol) */}
          <div className="space-y-1.5">
            {/* Fixed Master Funding Slot: Carte Liquidités */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => handleSelectSlot('liquidity')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleSelectSlot('liquidity');
                }
              }}
              className={`keep-dark rounded-xl bg-gradient-to-r ${THEME_STYLES.emerald.gradient} border px-3.5 py-2.5 cursor-pointer select-none shadow-md transition-[border-color,box-shadow,opacity] duration-150 ${
                selectedSlotId === 'liquidity'
                  ? 'border-white/70 ring-2 ring-emerald-400/40 opacity-100'
                  : 'border-white/15 opacity-92 hover:opacity-100 hover:border-emerald-300/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">Carte Liquidité Platinum</div>
                  <div className="text-[9px] font-mono text-emerald-200/75">
                    SOURCE FINANCEMENT · •••• 9011
                  </div>
                </div>
                <span className="text-xs font-mono font-black text-emerald-300 tabular-nums">
                  {fmtUsd(freeLiquidity)}
                </span>
              </div>
            </div>

            {/* Fixed VIP Patrimoine Slot */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => handleSelectSlot('vip')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleSelectSlot('vip');
                }
              }}
              className={`keep-dark rounded-xl bg-gradient-to-r from-[#172133] via-[#0B101A] to-[#202D44] border px-3.5 py-2 cursor-pointer select-none shadow-md transition-[border-color,box-shadow,opacity] duration-150 ${
                selectedSlotId === 'vip'
                  ? 'border-white/70 ring-2 ring-sky-400/40 opacity-100'
                  : 'border-white/15 opacity-92 hover:opacity-100 hover:border-sky-300/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">MarketSim Black Metal</div>
                  <div className="text-[9px] font-mono text-slate-300/75">
                    EQUITY GLOBALE · •••• 2026
                  </div>
                </div>
                <span className="text-xs font-mono font-bold text-sky-300 tabular-nums">
                  {fmtUsd(equity)}
                </span>
              </div>
            </div>

            {/* Divider Label */}
            <div className="pt-1.5 pb-0.5 flex items-center justify-between text-[9px] font-mono uppercase tracking-wider text-slate-400">
              <span>Cartes par Type d’Actif</span>
              <span>Alloué / Max Risque</span>
            </div>

            {/* Dynamic Asset Class Cards */}
            <AnimatePresence initial={false}>
              {(deck?.cards ?? []).map((card) => {
                const slotId = `asset-${card.id}`;
                const isSelected = selectedSlotId === slotId;
                const style = THEME_STYLES[card.cardTheme] ?? THEME_STYLES.obsidian;
                const pctOfCap =
                  card.riskMaxAmount > 0
                    ? Math.min(100, (card.totalClassExposure / card.riskMaxAmount) * 100)
                    : 0;
                return (
                  <motion.div
                    key={card.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: -24 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    onClick={() => handleSelectSlot(slotId)}
                    className={`keep-dark rounded-xl bg-gradient-to-r ${style.gradient} border px-3.5 py-2.5 cursor-pointer select-none shadow-lg transition-[border-color,box-shadow,opacity] duration-150 ${
                      isSelected
                        ? 'border-white/75 ring-2 ring-sky-400/50 opacity-100'
                        : 'border-white/15 opacity-92 hover:opacity-100 hover:border-white/45'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-5 h-3.5 rounded-sm bg-gradient-to-br from-amber-300 to-amber-500 border border-amber-100/60 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{card.cardLabel}</div>
                          <div className="text-[9px] font-mono text-white/70 truncate">
                            {card.assetClass} · Max {card.riskMaxPct.toFixed(0)}% · HDSF {card.structurerTargetPct.toFixed(1)}%
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <div className={`text-xs font-mono font-bold tabular-nums ${style.textAccent}`}>
                            {fmtUsd(card.allocatedCash)}
                          </div>
                          <div className="text-[9px] font-mono text-white/60 tabular-nums">
                            / {fmtUsd(card.riskMaxAmount)}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteCard(card);
                          }}
                          className="p-1.5 rounded-lg bg-black/25 hover:bg-rose-500/35 text-white/75 hover:text-rose-200 transition"
                          title="Supprimer cette carte (restitue le solde vers Carte Liquidité)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Mini progress gauge */}
                    <div className="mt-2 h-1 rounded-full bg-black/35 overflow-hidden">
                      <div
                        style={{ width: `${pctOfCap}%` }}
                        className={`h-full rounded-full transition-all duration-300 ${style.dot}`}
                      />
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>

            {(!deck || deck.cards.length === 0) && !loadingDeck && (
              <div className="py-5 text-center border border-dashed border-white/15 rounded-xl text-[11px] font-mono text-slate-400">
                Toutes les cartes d’actifs ont été supprimées — cliquez « Ajouter carte » ci-dessus pour en créer une.
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: 3D Pulled-Out Active Card + Funding / Governance Panel */}
        <div className="lg:col-span-7 flex flex-col items-center gap-4">
          <div className="w-full max-w-[420px] [perspective:1200px] relative">
            {/* Animated incoming cash flow indicator */}
            <AnimatePresence>
              {transferAnimKey > 0 && (
                <motion.div
                  key={transferAnimKey}
                  initial={{ y: -26, opacity: 0, scale: 0.9 }}
                  animate={{ y: 6, opacity: [0, 1, 1, 0], scale: 1 }}
                  transition={{ duration: 0.95 }}
                  className="pointer-events-none absolute -top-4 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-full bg-emerald-500 text-slate-950 text-[11px] font-mono font-bold shadow-xl"
                >
                  Flux Liquidité Synchronisé ✓
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence mode="wait">
              <motion.div
                key={activeVisual.id}
                initial={{ opacity: 0, y: 24, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1, rotateY: isFlipped ? 180 : 0 }}
                exit={{ opacity: 0, y: -14, scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 260, damping: 24 }}
                onClick={() => setIsFlipped((f) => !f)}
                style={{
                  transformStyle: 'preserve-3d',
                  boxShadow: `0 22px 45px -14px ${activeStyle.glow}, 0 10px 24px rgba(0,0,0,0.45)`,
                }}
                className="relative w-full aspect-[1.68/1] rounded-2xl cursor-pointer select-none"
              >
                {/* FRONT */}
                <div
                  style={{ backfaceVisibility: 'hidden' }}
                  className={`keep-dark group absolute inset-0 rounded-2xl bg-gradient-to-br ${activeStyle.gradient} border border-white/25 p-5 flex flex-col justify-between overflow-hidden`}
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/[0.06] to-transparent opacity-60 group-hover:opacity-100 transition-opacity duration-200"
                  />
                  <div className="relative z-10 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[9px] font-mono tracking-widest uppercase text-white/65 truncate">
                        {activeVisual.subtitle}
                      </div>
                      <div className="text-base font-extrabold text-white truncate mt-0.5">
                        {activeVisual.label}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Wifi className="w-4 h-4 text-white/75 rotate-90" />
                      <span className={`px-2 py-0.5 rounded-md border text-[9px] font-mono font-bold ${activeStyle.badge}`}>
                        {activeVisual.network}
                      </span>
                    </div>
                  </div>

                  <div className="relative z-10 flex items-center justify-between">
                    <div className="w-11 h-8 rounded-lg bg-gradient-to-br from-amber-200 via-yellow-300 to-amber-500 border border-amber-100/80 shadow-inner" />
                    <div className="text-right">
                      <div className="text-[9px] font-mono uppercase text-white/65">{activeVisual.amountLabel}</div>
                      <div className="text-xl sm:text-2xl font-black font-mono tabular-nums text-white">
                        {activeVisual.amountValue}
                      </div>
                    </div>
                  </div>

                  <div className="relative z-10 flex items-end justify-between text-xs font-mono">
                    <div>
                      <div className="text-[11px] tracking-[0.22em] text-white/80">
                        •••• •••• •••• {activeVisual.last4}
                      </div>
                      <div className="text-[10px] text-white/70 font-semibold">{holderName}</div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[10px] text-white/80 bg-black/25 px-2 py-1 rounded-lg border border-white/15">
                      <RotateCw className="w-3 h-3" /> Verso
                    </span>
                  </div>
                </div>

                {/* BACK */}
                <div
                  style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
                  className={`keep-dark absolute inset-0 rounded-2xl bg-gradient-to-bl ${activeStyle.gradient} border border-white/25 py-5 flex flex-col justify-between`}
                >
                  <div className="h-9 w-full bg-black/75 border-y border-white/10" />
                  <div className="px-5 space-y-2">
                    <div className="flex items-center justify-between bg-white/10 rounded-lg px-3 py-1.5 border border-white/15">
                      <span className="text-[10px] font-mono text-white/75">CONTRÔLE RISQUE &amp; HDSF</span>
                      <span className="text-xs font-mono font-bold text-emerald-300 flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" /> CVV {activeVisual.last4.slice(0, 3)}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-white font-semibold">{activeVisual.back1}</div>
                    <div className="text-[11px] text-white/75">{activeVisual.back2}</div>
                  </div>
                  <div className="px-5 flex items-center justify-between text-[10px] font-mono text-white/65">
                    <span>Cliquer pour retourner</span>
                    {selectedSlotId === 'liquidity' && (
                      <span className="text-[10px] font-mono text-emerald-200/90">
                        Reçoit toutes vos ventes &amp; retraits cartes
                      </span>
                    )}
                    {activeAssetCard && onSwitchToAssets && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSwitchToAssets();
                        }}
                        className="px-3 py-1 rounded-lg bg-white text-slate-950 font-bold"
                      >
                        Voir positions ({activeAssetCard.positionsCount})
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Interactive Risk-Governed Funding Controls when an Asset Class Card is Selected */}
          {activeAssetCard ? (
            <div
              className={`w-full rounded-2xl border p-4 space-y-3.5 ${
                isDark ? 'bg-[#0C1423] border-subtle' : 'bg-white border-slate-200 shadow-sm'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className={`text-xs font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    « {activeAssetCard.cardLabel} » · Carte dédiée aux achats
                  </div>
                  <div className="text-[11px] font-mono text-slate-400">
                    Plafond Risque : <strong className="text-amber-300">{activeAssetCard.riskMaxPct.toFixed(0)}%</strong> ({fmtUsd(activeAssetCard.riskMaxAmount)}) · Cible Structureur : <strong className="text-emerald-300">{activeAssetCard.structurerTargetPct.toFixed(1)}%</strong> ({fmtUsd(activeAssetCard.structurerTargetAmount)})
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {activeAssetCard.allocatedCash > 0 && (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => handleWithdrawAll(activeAssetCard)}
                      className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-[11px] font-mono font-bold text-amber-300 flex items-center gap-1 transition"
                      title="Retirer tout l'argent de cette carte et le transférer vers la Carte Liquidité"
                    >
                      <ArrowUpRight className="w-3 h-3" /> Tout → Liquidité
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => handleDeleteCard(activeAssetCard)}
                    className="px-2.5 py-1 rounded-lg bg-rose-500/12 hover:bg-rose-500/25 border border-rose-500/30 text-[11px] font-mono text-rose-300 flex items-center gap-1 transition"
                  >
                    <Trash2 className="w-3 h-3" /> Supprimer
                  </button>
                </div>
              </div>

              {/* Risk Meter Bar with HDSF Target Marker */}
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-mono text-slate-400">
                  <span>
                    Engagé : {fmtUsd(activeAssetCard.totalClassExposure)} (Positions {fmtUsd(activeAssetCard.investedValue)} + Carte {fmtUsd(activeAssetCard.allocatedCash)})
                  </span>
                  <span className="text-emerald-300 font-bold">
                    Alimentable max : {fmtUsd(activeAssetCard.maxFundableNow)}
                  </span>
                </div>
                <div className="relative h-2.5 rounded-full bg-slate-800 overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{
                      width: `${
                        activeAssetCard.riskMaxAmount > 0
                          ? Math.min(100, (activeAssetCard.totalClassExposure / activeAssetCard.riskMaxAmount) * 100)
                          : 0
                      }%`,
                    }}
                    transition={{ duration: 0.45 }}
                    className="h-full bg-gradient-to-r from-sky-400 via-emerald-400 to-amber-400 rounded-full"
                  />
                </div>
              </div>

              {/* Transfer Direction & Presets */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex p-0.5 rounded-lg bg-[#070B14] border border-subtle">
                  <button
                    type="button"
                    onClick={() => setTransferDir('FROM_LIQUIDITY')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold flex items-center gap-1 transition ${
                      transferDir === 'FROM_LIQUIDITY'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <ArrowDownLeft className="w-3 h-3" /> Liquidité → Carte
                  </button>
                  <button
                    type="button"
                    onClick={() => setTransferDir('TO_LIQUIDITY')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold flex items-center gap-1 transition ${
                      transferDir === 'TO_LIQUIDITY'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/35'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <ArrowUpRight className="w-3 h-3" /> Carte → Liquidité
                  </button>
                </div>

                {transferDir === 'FROM_LIQUIDITY' ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeAssetCard.maxFundableNow >= 1 && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => handleFundTransfer(activeAssetCard, activeAssetCard.maxFundableNow)}
                        className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-[10px] font-mono font-bold text-amber-300 transition"
                      >
                        Max Risque ({fmtUsd(activeAssetCard.maxFundableNow)})
                      </button>
                    )}
                    {activeAssetCard.structurerTargetAmount > activeAssetCard.totalClassExposure &&
                      activeAssetCard.maxFundableNow >= 1 && (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => {
                            const delta = Math.min(
                              activeAssetCard.maxFundableNow,
                              Math.max(1, activeAssetCard.structurerTargetAmount - activeAssetCard.totalClassExposure)
                            );
                            handleFundTransfer(activeAssetCard, Number(delta.toFixed(2)));
                          }}
                          className="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-[10px] font-mono font-bold text-emerald-300 transition"
                        >
                          Cible HDSF ({activeAssetCard.structurerTargetPct.toFixed(1)}%)
                        </button>
                      )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeAssetCard.allocatedCash > 0 && (
                      <>
                        {[0.25, 0.5].map((ratio) => {
                          const part = Number((activeAssetCard.allocatedCash * ratio).toFixed(2));
                          if (part < 0.01) return null;
                          return (
                            <button
                              key={ratio}
                              type="button"
                              disabled={busyAction}
                              onClick={() => handleFundTransfer(activeAssetCard, part, 'TO_LIQUIDITY')}
                              className="px-2 py-1 rounded-lg bg-[#121C2E] hover:bg-[#192841] border border-white/15 text-[10px] font-mono font-bold text-slate-200 transition"
                            >
                              {Math.round(ratio * 100)}% ({fmtUsd(part)})
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => handleWithdrawAll(activeAssetCard)}
                          className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-[10px] font-mono font-bold text-amber-200 transition"
                        >
                          Tout retirer ({fmtUsd(activeAssetCard.allocatedCash)})
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Amount input + Submit */}
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400">$</span>
                  <input
                    type="number"
                    min={0.01}
                    step="any"
                    value={fundAmount}
                    onChange={(e) => setFundAmount(e.target.value)}
                    className={`w-full pl-7 pr-3 py-2 rounded-xl border text-xs font-mono tabular-nums focus:outline-none focus:border-sky-500 ${
                      isDark ? 'bg-[#070B14] border-subtle text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => handleFundTransfer(activeAssetCard)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition active:scale-[0.98] disabled:opacity-40 ${
                    transferDir === 'FROM_LIQUIDITY'
                      ? 'btn-bullish text-slate-950'
                      : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                  }`}
                >
                  {busyAction ? '…' : transferDir === 'FROM_LIQUIDITY' ? 'Alimenter la carte' : 'Renvoyer en liquidité'}
                </button>
              </div>
            </div>
          ) : (
            <p className="text-[11px] font-mono text-slate-400 text-center max-w-md">
              Sélectionnez une carte de type d’actif (Actions, Crypto, Forex, Matières Premières, Obligations) à gauche pour l’alimenter depuis la Carte Liquidité selon vos limites de risque.
            </p>
          )}

          {feedback && (
            <StatusAlert
              variant={feedback.ok ? 'success' : 'error'}
              compact
              title={feedback.ok ? 'Transfert effectué' : 'Transfert bloqué'}
              message={<span className="font-mono">{feedback.msg}</span>}
              animKey={feedback.msg}
              onDismiss={() => setFeedback(null)}
              className="w-full"
            />
          )}
        </div>
      </div>
    </div>
  );
};

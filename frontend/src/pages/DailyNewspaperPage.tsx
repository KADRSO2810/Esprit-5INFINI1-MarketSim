import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { PageTransition, StatusAlert, useToast } from '../components/ui';
import {
  getDailyNewspaperEdition,
  getNewspaperArchives,
  NewspaperArticle,
  NewspaperEdition,
  NewspaperEditionSummary,
  NewspaperLang,
} from '../api/newspaper';
import { HandsNewspaperFrame } from '../components/newspaper/HandsNewspaperFrame';
import { NewspaperSinglePage } from '../components/newspaper/NewspaperSpreadContent';
import { NewspaperArticleReaderModal } from '../components/newspaper/NewspaperArticleReaderModal';
import { NEWSPAPER_COPY } from '../utils/newspaperText';
import '../styles/newspaper.css';
import {
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Columns2,
  FileText,
  Languages,
  Newspaper,
  RefreshCw,
} from 'lucide-react';

const LANG_STORAGE_KEY = 'marketsim_newspaper_lang';

const LANG_OPTIONS: Array<{ id: NewspaperLang; label: string; shortLabel: string }> = [
  { id: 'fr', label: 'Français', shortLabel: 'FR' },
  { id: 'en', label: 'English', shortLabel: 'EN' },
  { id: 'ar', label: 'العربية', shortLabel: 'AR' },
];

function getInitialLang(): NewspaperLang {
  if (typeof window === 'undefined') return 'fr';
  const stored = window.localStorage.getItem(LANG_STORAGE_KEY);
  if (stored === 'en' || stored === 'ar' || stored === 'fr') return stored;
  return 'fr';
}

export const DailyNewspaperPage: React.FC = () => {
  const toast = useToast();
  const [lang, setLang] = useState<NewspaperLang>(getInitialLang);
  const [edition, setEdition] = useState<NewspaperEdition | null>(null);
  const [archives, setArchives] = useState<NewspaperEditionSummary[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [singlePageMode, setSinglePageMode] = useState<boolean>(false);
  const [spreadIdx, setSpreadIdx] = useState<number>(0);
  const [singlePage, setSinglePage] = useState<number>(1);

  const [flipDirection, setFlipDirection] = useState<'next' | 'prev' | null>(null);
  const [flipKey, setFlipKey] = useState<number>(0);
  const [activeArticle, setActiveArticle] = useState<NewspaperArticle | null>(null);

  const copy = NEWSPAPER_COPY[lang];
  const isRtl = lang === 'ar';
  const requestSeqRef = useRef<number>(0);

  const loadEdition = useCallback(
    async (date?: string, forceRefresh: boolean = false, targetLang: NewspaperLang = lang) => {
      const seq = ++requestSeqRef.current;
      if (forceRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setErrorMsg(null);
      try {
        // Load edition first, then archives so initial day creation never races with /archives
        const ed = await getDailyNewspaperEdition(date || undefined, forceRefresh, targetLang);
        if (seq !== requestSeqRef.current) return;
        setEdition(ed);
        if (!date && ed.editionDate) {
          setSelectedDate(ed.editionDate);
        }
        const arch = await getNewspaperArchives().catch(() => [] as NewspaperEditionSummary[]);
        if (seq !== requestSeqRef.current) return;
        setArchives(arch);

        if (forceRefresh) {
          const langCopy = NEWSPAPER_COPY[targetLang];
          toast.success(
            langCopy.refreshSuccessTitle,
            langCopy.refreshSuccessMsg(ed.editionNumber)
          );
        }
      } catch (err: any) {
        if (seq !== requestSeqRef.current) return;
        const langCopy = NEWSPAPER_COPY[targetLang];
        const msg = err?.response?.data?.message || langCopy.loadErrorMsg;
        setErrorMsg(msg);
        toast.error(langCopy.loadErrorTitle, msg);
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [lang, toast]
  );

  useEffect(() => {
    loadEdition(selectedDate || undefined, false, lang);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  const handleLangSwitch = (nextLang: NewspaperLang) => {
    if (nextLang === lang) return;
    setActiveArticle(null);
    setLang(nextLang);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LANG_STORAGE_KEY, nextLang);
    }
  };

  const totalPages = edition?.totalPages || 6;
  const spreadLabels = copy.spreadLabels;

  const triggerFlip = useCallback((dir: 'next' | 'prev') => {
    setFlipDirection(dir);
    setFlipKey((k) => k + 1);
  }, []);

  useEffect(() => {
    if (!flipDirection) return;
    const t = window.setTimeout(() => setFlipDirection(null), 720);
    return () => window.clearTimeout(t);
  }, [flipDirection, flipKey]);

  const canGoPrev = singlePageMode ? singlePage > 1 : spreadIdx > 0;
  const canGoNext = singlePageMode ? singlePage < totalPages : spreadIdx < spreadLabels.length - 1;

  const handlePrev = useCallback(() => {
    if (!canGoPrev) return;
    triggerFlip('prev');
    if (singlePageMode) {
      setSinglePage((p) => Math.max(1, p - 1));
    } else {
      setSpreadIdx((s) => Math.max(0, s - 1));
    }
  }, [canGoPrev, singlePageMode, triggerFlip]);

  const handleNext = useCallback(() => {
    if (!canGoNext) return;
    triggerFlip('next');
    if (singlePageMode) {
      setSinglePage((p) => Math.min(totalPages, p + 1));
    } else {
      setSpreadIdx((s) => Math.min(spreadLabels.length - 1, s + 1));
    }
  }, [canGoNext, singlePageMode, spreadLabels.length, totalPages, triggerFlip]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeArticle) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'ArrowRight') handleNext();
      if (e.key === 'ArrowLeft') handlePrev();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeArticle, handleNext, handlePrev]);

  const currentPages = useMemo<[number, number | null]>(() => {
    if (singlePageMode) return [singlePage, null];
    const spread = spreadLabels[spreadIdx] || spreadLabels[0];
    return [spread.pages[0], spread.pages[1]];
  }, [singlePageMode, singlePage, spreadIdx, spreadLabels]);

  const handleDateChange = (newDate: string) => {
    setSelectedDate(newDate);
    setSpreadIdx(0);
    setSinglePage(1);
    loadEdition(newDate, false, lang);
  };

  return (
    <AppShell
      section={copy.appSection}
      title={copy.appTitle}
      badge={copy.appBadge}
      maxWidthClass="max-w-[1460px]"
    >
      <PageTransition className="flex flex-col gap-4">
        {/* Vintage Newsroom Control Bar + Trilingual Switcher */}
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          className="workstation-panel rounded-xl p-3.5 sm:p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3 border-l-2 border-l-amber-400"
        >
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0">
              <Newspaper className="w-4 h-4 text-amber-300" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white tracking-tight">
                {copy.headerTitle(edition?.editionDate, edition?.coverageDate)}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">{copy.headerSubtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Trilingual Selector: FR | EN | AR */}
            <div
              role="group"
              aria-label="Newspaper language"
              className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#070B14] border border-subtle"
            >
              <Languages className="w-3.5 h-3.5 text-amber-400 mx-1.5 shrink-0" />
              {LANG_OPTIONS.map((opt) => {
                const active = lang === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={loading && !active}
                    onClick={() => handleLangSwitch(opt.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-amber-500/20 text-amber-200 border border-amber-400/50'
                        : 'text-slate-400 hover:text-white border border-transparent'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Edition Date Archive Picker */}
            <div className="flex items-center gap-1.5 bg-[#070B14] border border-subtle rounded-lg px-2.5 py-1.5">
              <Calendar className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => handleDateChange(e.target.value)}
                aria-label="Edition date"
                className="bg-transparent text-xs font-mono text-slate-200 focus:outline-none"
              />
              {archives.length > 0 && (
                <select
                  value={selectedDate}
                  onChange={(e) => handleDateChange(e.target.value)}
                  aria-label="Recent archives"
                  className="bg-[#0B1220] border-l border-subtle pl-2 text-[11px] font-mono text-amber-200 focus:outline-none"
                >
                  {archives.map((arch) => (
                    <option key={arch.editionDate} value={arch.editionDate}>
                      {copy.issuePrefix} {arch.editionNumber} · {arch.editionDate}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Single vs Double-Spread Toggle */}
            <button
              type="button"
              onClick={() => {
                setSinglePageMode((prev) => {
                  const next = !prev;
                  if (next) {
                    setSinglePage(spreadLabels[spreadIdx].pages[0]);
                  } else {
                    setSpreadIdx(Math.floor((singlePage - 1) / 2));
                  }
                  return next;
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-subtle bg-[#0B1220] text-slate-200 hover:border-amber-400/50 transition-colors"
            >
              {singlePageMode ? (
                <>
                  <Columns2 className="w-3.5 h-3.5 text-amber-300" />
                  {copy.twoPagesBtn}
                </>
              ) : (
                <>
                  <FileText className="w-3.5 h-3.5 text-amber-300" />
                  {copy.singlePageBtn}
                </>
              )}
            </button>

            {/* Force Live Refresh */}
            <button
              type="button"
              disabled={refreshing || loading}
              onClick={() => loadEdition(selectedDate || undefined, true, lang)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500/15 border border-amber-400/40 text-amber-200 hover:bg-amber-500/25 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              {refreshing ? copy.refreshingBtn : copy.refreshBtn}
            </button>
          </div>
        </div>

        {/* Spread Navigation Strip */}
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          className="flex flex-wrap items-center justify-between gap-2 workstation-panel rounded-xl px-3.5 py-2.5"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {!singlePageMode
              ? spreadLabels.map((sp, idx) => (
                  <button
                    key={sp.label}
                    type="button"
                    onClick={() => {
                      if (idx !== spreadIdx) {
                        triggerFlip(idx > spreadIdx ? 'next' : 'prev');
                        setSpreadIdx(idx);
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      spreadIdx === idx
                        ? 'bg-amber-500/20 text-amber-200 border border-amber-400/50'
                        : 'text-slate-400 hover:text-white border border-transparent hover:border-subtle'
                    }`}
                  >
                    {sp.label}
                  </button>
                ))
              : Array.from({ length: totalPages }, (_, i) => i + 1).map((pg) => (
                  <button
                    key={pg}
                    type="button"
                    onClick={() => {
                      if (pg !== singlePage) {
                        triggerFlip(pg > singlePage ? 'next' : 'prev');
                        setSinglePage(pg);
                      }
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-mono font-bold transition-colors ${
                      singlePage === pg
                        ? 'bg-amber-500/20 text-amber-200 border border-amber-400/50'
                        : 'text-slate-400 hover:text-white border border-transparent hover:border-subtle'
                    }`}
                  >
                    {copy.pageWord} {pg}
                  </button>
                ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!canGoPrev}
              onClick={handlePrev}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border border-subtle bg-[#0B1220] text-slate-200 hover:border-amber-400/40 disabled:opacity-35 transition-colors"
            >
              <ChevronLeft className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
              {copy.prevPageBtn}
            </button>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              {singlePageMode
                ? `${copy.pageWord} ${singlePage} / ${totalPages}`
                : `${copy.pagesWord} ${currentPages[0]}–${currentPages[1]} / ${totalPages}`}
            </span>
            <button
              type="button"
              disabled={!canGoNext}
              onClick={handleNext}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border border-subtle bg-[#0B1220] text-slate-200 hover:border-amber-400/40 disabled:opacity-35 transition-colors"
            >
              {copy.nextPageBtn}
              <ChevronRight className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        {errorMsg && (
          <StatusAlert
            variant="error"
            title={copy.loadErrorTitle}
            message={errorMsg}
            onDismiss={() => setErrorMsg(null)}
            action={
              <button
                type="button"
                onClick={() => loadEdition(selectedDate || undefined, false, lang)}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-500/20 border border-rose-400/40 text-rose-200 hover:bg-rose-500/30 transition-colors"
              >
                {copy.retryBtn}
              </button>
            }
          />
        )}

        {/* Newspaper Stage */}
        {loading && (!edition || (edition.language != null && edition.language !== lang)) ? (
          <div className="newspaper-desk-stage rounded-2xl border border-amber-500/20 p-12 flex flex-col items-center justify-center min-h-[540px] gap-3">
            <BookOpen className="w-10 h-10 text-amber-300 animate-pulse" />
            <p className="text-sm font-newspaper-serif text-amber-100">{copy.composingMsg}</p>
          </div>
        ) : edition ? (
          <HandsNewspaperFrame
            singlePageMode={singlePageMode}
            lang={lang}
            canGoPrev={canGoPrev}
            canGoNext={canGoNext}
            onPrevSpread={handlePrev}
            onNextSpread={handleNext}
            flipDirection={flipDirection}
            flipKey={flipKey}
            leftPage={
              <NewspaperSinglePage
                edition={edition}
                pageNumber={currentPages[0]}
                lang={lang}
                onSelectArticle={setActiveArticle}
              />
            }
            rightPage={
              currentPages[1] ? (
                <NewspaperSinglePage
                  edition={edition}
                  pageNumber={currentPages[1]}
                  lang={lang}
                  onSelectArticle={setActiveArticle}
                />
              ) : undefined
            }
          />
        ) : null}
      </PageTransition>

      <NewspaperArticleReaderModal
        article={activeArticle}
        lang={lang}
        onClose={() => setActiveArticle(null)}
      />
    </AppShell>
  );
};

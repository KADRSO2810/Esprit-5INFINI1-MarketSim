import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { NewspaperLang } from '../../api/newspaper';
import { NEWSPAPER_COPY } from '../../utils/newspaperText';

export interface HandsNewspaperFrameProps {
  leftPage: React.ReactNode;
  rightPage?: React.ReactNode;
  singlePageMode?: boolean;
  lang?: NewspaperLang;
  canGoPrev: boolean;
  canGoNext: boolean;
  onPrevSpread: () => void;
  onNextSpread: () => void;
  flipDirection: 'next' | 'prev' | null;
  flipKey: number;
}

export const HandsNewspaperFrame: React.FC<HandsNewspaperFrameProps> = ({
  leftPage,
  rightPage,
  singlePageMode = false,
  lang = 'fr',
  canGoPrev,
  canGoNext,
  onPrevSpread,
  onNextSpread,
  flipDirection,
  flipKey,
}) => {
  const isRtl = lang === 'ar';
  const copy = NEWSPAPER_COPY[lang];

  return (
    <div className="newspaper-desk-stage relative rounded-2xl border border-amber-500/20 px-3 sm:px-8 md:px-10 py-6 sm:py-8 overflow-hidden shadow-2xl">
      {/* Subtle vintage desk top guide */}
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className="flex items-center justify-between text-[11px] font-mono text-amber-200/75 mb-4 px-1"
      >
        <span>{copy.frameHeaderLeft}</span>
        <span className="hidden sm:inline">{copy.frameHeaderRight}</span>
      </div>

      {/* Main open broadsheet spread */}
      <div className="relative mx-auto max-w-[1260px] newspaper-perspective">
        {/* Multi-sheet newsprint stack border */}
        <div className="relative rounded-sm bg-[#d7cab0] p-[3px] shadow-[0_28px_60px_rgba(0,0,0,0.85)]">
          <div
            dir={isRtl ? 'rtl' : 'ltr'}
            className="relative newsprint-sheet rounded-[2px] overflow-hidden border border-[#b5a382]"
          >
            {/* Central spine fold */}
            {!singlePageMode && rightPage && (
              <div
                aria-hidden="true"
                className="hidden md:block pointer-events-none absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-8 z-20 newsprint-spine-crease"
              />
            )}

            {/* 3D Animated Turning Page Leaf */}
            {flipDirection && (
              <div
                key={flipKey}
                aria-hidden="true"
                className={`pointer-events-none hidden md:block absolute top-0 bottom-0 w-1/2 z-20 newsprint-sheet border border-[#bfa982] shadow-2xl ${
                  flipDirection === 'next'
                    ? 'right-0 page-flip-leaf-next newsprint-sheet-right'
                    : 'left-0 page-flip-leaf-prev newsprint-sheet-left'
                }`}
              >
                <div className="w-full h-full bg-gradient-to-r from-black/10 via-transparent to-amber-950/10 p-8 opacity-65">
                  <div className="h-3 w-2/3 bg-[#1b1916]/15 mb-3" />
                  <div className="h-2 w-full bg-[#1b1916]/10 mb-2" />
                  <div className="h-2 w-11/12 bg-[#1b1916]/10 mb-2" />
                  <div className="h-2 w-5/6 bg-[#1b1916]/10 mb-6" />
                  <div className="h-36 w-full bg-[#1b1916]/10 mb-4" />
                  <div className="h-2 w-full bg-[#1b1916]/10 mb-2" />
                  <div className="h-2 w-4/5 bg-[#1b1916]/10" />
                </div>
              </div>
            )}

            {/* Open Broadsheet Content */}
            <div
              className={`grid grid-cols-1 ${
                singlePageMode || !rightPage ? '' : 'md:grid-cols-2'
              }`}
            >
              <div
                className={`relative px-5 sm:px-8 lg:px-10 py-6 sm:py-7 ${
                  !singlePageMode && rightPage
                    ? isRtl
                      ? 'newsprint-sheet-right md:border-l md:border-[#c8b896]'
                      : 'newsprint-sheet-left md:border-r md:border-[#c8b896]'
                    : ''
                }`}
              >
                {leftPage}

                {canGoPrev && (
                  <button
                    type="button"
                    onClick={onPrevSpread}
                    title={copy.prevPageBtn}
                    className={`group absolute bottom-0 z-20 flex items-end gap-1.5 p-2 text-[10px] font-bold uppercase tracking-wider text-[#5a4e3c] hover:text-[#9E221D] transition-colors ${
                      isRtl ? 'right-0' : 'left-0'
                    }`}
                  >
                    <span className="w-8 h-8 paper-corner-curl-left group-hover:w-10 group-hover:h-10 block border-r border-t border-[#bfa980]/60" />
                    <span className="inline-flex items-center gap-0.5 mb-1 bg-[#ede2c8]/95 px-2 py-0.5 rounded border border-[#bfa980] shadow-sm">
                      <ChevronLeft className={`w-3 h-3 ${isRtl ? 'rotate-180' : ''}`} />
                      {copy.cornerPrev}
                    </span>
                  </button>
                )}
              </div>

              {!singlePageMode && rightPage && (
                <div
                  className={`relative px-5 sm:px-8 lg:px-10 py-6 sm:py-7 border-t md:border-t-0 border-[#c8b896] ${
                    isRtl ? 'newsprint-sheet-left' : 'newsprint-sheet-right'
                  }`}
                >
                  {rightPage}

                  {canGoNext && (
                    <button
                      type="button"
                      onClick={onNextSpread}
                      title={copy.nextPageBtn}
                      className={`group absolute bottom-0 z-20 flex items-end gap-1.5 p-2 text-[10px] font-bold uppercase tracking-wider text-[#5a4e3c] hover:text-[#9E221D] transition-colors ${
                        isRtl ? 'left-0' : 'right-0'
                      }`}
                    >
                      <span className="inline-flex items-center gap-0.5 mb-1 bg-[#ede2c8]/95 px-2 py-0.5 rounded border border-[#bfa980] shadow-sm">
                        {copy.cornerNext}
                        <ChevronRight className={`w-3 h-3 ${isRtl ? 'rotate-180' : ''}`} />
                      </span>
                      <span className="w-8 h-8 paper-corner-curl-right group-hover:w-10 group-hover:h-10 block border-l border-t border-[#bfa980]/60" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

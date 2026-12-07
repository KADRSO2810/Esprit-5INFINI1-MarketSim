import React, { useEffect, useState } from 'react';
import { NewspaperArticle, NewspaperLang } from '../../api/newspaper';
import { getPhotoSubjectCaption, resolveArticlePhoto } from '../../utils/newspaperPhoto';
import { dateLocaleForLang, NEWSPAPER_COPY, sanitizeNewspaperText } from '../../utils/newspaperText';
import { ExternalLink, TrendingUp, TrendingDown, Minus, X, ArrowUpRight, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface NewspaperArticleReaderModalProps {
  article: NewspaperArticle | null;
  lang?: NewspaperLang;
  onClose: () => void;
}

export const NewspaperArticleReaderModal: React.FC<NewspaperArticleReaderModalProps> = ({
  article,
  lang = 'fr',
  onClose,
}) => {
  const navigate = useNavigate();
  const [imgBroken, setImgBroken] = useState(false);

  useEffect(() => {
    setImgBroken(false);
  }, [article?.id, article?.imageUrl]);

  if (!article) return null;

  const isRtl = lang === 'ar';
  const copy = NEWSPAPER_COPY[lang];
  const locale = dateLocaleForLang(lang);

  const impactMeta: Record<string, { label: string; cls: string }> = {
    POSITIVE: {
      label: copy.polPosFull,
      cls: 'border-[#156B3D] text-[#156B3D] bg-[#156B3D]/10',
    },
    NEGATIVE: {
      label: copy.polNegFull,
      cls: 'border-[#9E221D] text-[#9E221D] bg-[#9E221D]/10',
    },
    MIXED: {
      label: copy.polMixFull,
      cls: 'border-[#8C5810] text-[#8C5810] bg-[#8C5810]/10',
    },
    NEUTRAL: {
      label: copy.polNeuFull,
      cls: 'border-[#4a4338] text-[#4a4338] bg-[#4a4338]/10',
    },
  };

  const impact = impactMeta[article.politicalImpact] || impactMeta.NEUTRAL;
  const pct = article.priceMovePct;
  const activePhoto = imgBroken ? null : resolveArticlePhoto(article);
  const subjectCaption = getPhotoSubjectCaption(article, lang);
  const sentimentText =
    article.sentimentLabel === 'POSITIVE'
      ? copy.bullish
      : article.sentimentLabel === 'NEGATIVE'
      ? copy.bearish
      : copy.neutral;

  const headline = sanitizeNewspaperText(article.headline);
  const kicker = sanitizeNewspaperText(article.kicker || article.category);
  const summary = sanitizeNewspaperText(article.summary);
  const body = sanitizeNewspaperText(article.body);
  const whyMoved = sanitizeNewspaperText(article.whyPriceMoved);
  const actor = sanitizeNewspaperText(article.politicalActor);
  const tweetExcerpt = sanitizeNewspaperText(article.originalTweetExcerpt);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className="newsprint-sheet relative w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-sm border-2 border-[#2a251d] p-6 sm:p-8 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className={`absolute top-4 ${isRtl ? 'left-4' : 'right-4'} w-8 h-8 rounded border border-[#7c6d54] bg-[#e9dec2] text-[#2a251d] hover:bg-[#9E221D] hover:text-white flex items-center justify-center transition-colors`}
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Top Newspaper Kicker */}
        <div
          className={`border-b-2 border-[#1b1916] pb-2 mb-4 ${isRtl ? 'pl-10' : 'pr-10'} flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-widest text-[#9E221D]`}
        >
          <span>{kicker}</span>
          <span className="font-mono text-[#4a4338]">
            {copy.pageWord} {article.pageNumber}
          </span>
        </div>

        {/* Headline */}
        <h2 className="font-newspaper-headline text-2xl sm:text-3xl font-black uppercase leading-tight text-[#161411]">
          {headline}
        </h2>

        {/* Attribution & Stamp Row */}
        <div className="mt-3 mb-4 flex flex-wrap items-center gap-2 text-xs font-newspaper-serif text-[#4a4338] border-y border-[#b5a382] py-2">
          <span className="font-bold text-[#1b1916]">{article.sourceName}</span>
          {article.publishedAt && (
            <>
              <span>·</span>
              <span className="font-mono text-[11px]">
                {new Date(article.publishedAt).toLocaleString(locale, {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </>
          )}
          {actor && (
            <>
              <span>·</span>
              <span>
                {copy.actorPrefix} {actor}
              </span>
            </>
          )}
          <span
            className={`${isRtl ? 'mr-auto' : 'ml-auto'} px-2 py-0.5 border text-[10px] font-sans font-extrabold uppercase tracking-wider ${impact.cls}`}
          >
            {impact.label}
          </span>
        </div>

        {/* Authentic article photograph only (zero generated artwork) */}
        {activePhoto && (
          <div className="mb-4 border border-[#3a3328] p-1 bg-[#ebe0c6]">
            <img
              src={activePhoto}
              alt={headline}
              onError={() => setImgBroken(true)}
              className="w-full h-56 object-cover object-center newspaper-photo"
            />
            <div className="mt-1 px-1 flex items-center justify-between text-[9px] font-mono uppercase text-[#4a4338]">
              <span>{subjectCaption}</span>
              <span>{copy.pressArchiveStamp}</span>
            </div>
          </div>
        )}

        {/* Restyled Dispatch Box */}
        {tweetExcerpt && (
          <div className="mb-4 border-2 border-dashed border-[#6b5d47] bg-[#ebe1c7] p-3.5 rounded-sm">
            <div className="flex items-center justify-between text-[11px] font-mono font-bold text-[#9E221D] mb-1">
              <span>{article.twitterHandle || '@MarketWire'}</span>
              <span>{copy.wireRepostTag}</span>
            </div>
            <p className="font-newspaper-serif italic text-sm text-[#1f1c18] leading-relaxed">
              {tweetExcerpt}
            </p>
          </div>
        )}

        {/* Lead Summary & Body */}
        {summary && (
          <p className="font-newspaper-serif font-bold text-sm text-[#24201a] leading-relaxed mb-3">
            {summary}
          </p>
        )}
        {body && (
          <p className="newspaper-dropcap font-newspaper-serif text-sm text-[#24201a] leading-relaxed text-justify whitespace-pre-line">
            {body}
          </p>
        )}

        {/* Why Price Moved Box */}
        {whyMoved && (
          <div
            className={`mt-5 ${isRtl ? 'border-r-4' : 'border-l-4'} border-[#9E221D] bg-[#e9dec2] p-3.5`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#9E221D] mb-1">
              {pct != null && pct > 0 ? (
                <TrendingUp className="w-3.5 h-3.5 text-[#156B3D]" />
              ) : pct != null && pct < 0 ? (
                <TrendingDown className="w-3.5 h-3.5 text-[#9E221D]" />
              ) : (
                <Minus className="w-3.5 h-3.5" />
              )}
              <span>{copy.whyPriceMovesFull}</span>
            </div>
            <p className="font-newspaper-serif text-xs sm:text-sm text-[#1f1c18] leading-relaxed">
              {whyMoved}
            </p>
          </div>
        )}

        {/* Sentiment & Actions Footer */}
        <div className="mt-5 pt-4 border-t border-[#b5a382] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold px-2 py-1 border border-[#7c6d54] bg-[#ebe1c7] text-[#2a251d]">
              <Sparkles className="w-3 h-3 text-[#9E221D]" />
              {sentimentText} ({Math.round((article.sentimentScore || 0.5) * 100)}%)
            </span>
            {article.relatedSymbols.map((sym) => (
              <button
                key={sym}
                type="button"
                onClick={() => {
                  onClose();
                  navigate(`/app?symbol=${encodeURIComponent(sym)}`);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-mono font-bold px-2 py-1 border border-[#1b1916] bg-[#1b1916] text-[#f4edd9] hover:bg-[#9E221D] hover:border-[#9E221D] transition-colors"
              >
                <span>{sym}</span>
                <ArrowUpRight className="w-3 h-3" />
              </button>
            ))}
          </div>

          {article.externalUrl && (
            <a
              href={article.externalUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-[#9E221D] hover:underline"
            >
              {copy.sourceArticleBtn}
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
};

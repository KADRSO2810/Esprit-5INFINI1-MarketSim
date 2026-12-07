import React, { useState } from 'react';
import {
  NewspaperArticle,
  NewspaperEdition,
  NewspaperLang,
  NewspaperPriceDriver,
} from '../../api/newspaper';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  TrendingUp,
  TrendingDown,
  BookOpenText,
  Sparkles,
  Scale,
  AtSign,
} from 'lucide-react';
import { getPhotoSubjectCaption, resolveArticlePhoto } from '../../utils/newspaperPhoto';
import {
  dateLocaleForLang,
  NEWSPAPER_COPY,
  sanitizeNewspaperText,
  smartExcerpt,
} from '../../utils/newspaperText';

interface NewspaperPageProps {
  edition: NewspaperEdition;
  pageNumber: number;
  lang?: NewspaperLang;
  onSelectArticle: (article: NewspaperArticle) => void;
}

const NewspaperPhotoFrame: React.FC<{
  article: Pick<NewspaperArticle, 'imageUrl' | 'category' | 'headline' | 'sourceName'>;
  lang: NewspaperLang;
  heightClass?: string;
  captionOverride?: string;
  onClick?: () => void;
}> = ({ article, lang, heightClass = 'h-32', captionOverride, onClick }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const activeSrc = imgFailed ? null : resolveArticlePhoto(article);
  if (!activeSrc) {
    return null;
  }

  const copy = NEWSPAPER_COPY[lang];
  const caption = captionOverride || getPhotoSubjectCaption(article, lang);

  return (
    <div
      onClick={onClick}
      className={`border border-[#2b2722] p-1 bg-[#eae0c7] mb-2 ${
        onClick ? 'cursor-pointer hover:border-[#9E221D] transition-colors' : ''
      }`}
    >
      <img
        src={activeSrc}
        alt={sanitizeNewspaperText(article.headline)}
        loading="lazy"
        onError={() => setImgFailed(true)}
        className={`w-full ${heightClass} object-cover object-center newspaper-photo`}
      />
      <div className="mt-1 px-0.5 flex items-center justify-between text-[8px] font-mono uppercase text-[#4a4338] truncate">
        <span className="truncate">{caption}</span>
        <span className="shrink-0 mx-2">{copy.editionStamp}</span>
      </div>
    </div>
  );
};

const PoliticalStamp: React.FC<{
  impact: NewspaperArticle['politicalImpact'];
  lang: NewspaperLang;
}> = ({ impact, lang }) => {
  const copy = NEWSPAPER_COPY[lang];
  const cfg =
    impact === 'POSITIVE'
      ? { text: copy.polPos, cls: 'border-[#156B3D] text-[#156B3D] bg-[#156B3D]/10' }
      : impact === 'NEGATIVE'
      ? { text: copy.polNeg, cls: 'border-[#9E221D] text-[#9E221D] bg-[#9E221D]/10' }
      : impact === 'MIXED'
      ? { text: copy.polMix, cls: 'border-[#8C5810] text-[#8C5810] bg-[#8C5810]/10' }
      : { text: copy.polNeu, cls: 'border-[#5a4e3c] text-[#5a4e3c] bg-[#5a4e3c]/10' };

  return (
    <span
      className={`inline-block px-1.5 py-0.5 border text-[9px] font-extrabold uppercase tracking-wider ${cfg.cls}`}
    >
      {cfg.text}
    </span>
  );
};

const SentimentBadge: React.FC<{
  label: NewspaperArticle['sentimentLabel'];
  score: number;
  lang: NewspaperLang;
}> = ({ label, score, lang }) => {
  const copy = NEWSPAPER_COPY[lang];
  const pct = Math.round((score || 0.5) * 100);
  const cls =
    label === 'POSITIVE'
      ? 'text-[#156B3D] border-[#156B3D]/40'
      : label === 'NEGATIVE'
      ? 'text-[#9E221D] border-[#9E221D]/40'
      : 'text-[#524839] border-[#524839]/40';

  const labelText =
    label === 'POSITIVE' ? copy.bullish : label === 'NEGATIVE' ? copy.bearish : copy.neutral;

  return (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 border text-[9px] font-mono font-bold uppercase ${cls}`}
    >
      <Sparkles className="w-2.5 h-2.5" />
      {labelText} · {pct}%
    </span>
  );
};

const PageFolio: React.FC<{ pageNumber: number; align: 'left' | 'right'; section: string }> = ({
  pageNumber,
  align,
  section,
}) => (
  <div
    className={`mt-5 pt-2 border-t-2 border-[#1b1916] flex items-center justify-between text-[10px] font-mono uppercase tracking-widest text-[#4a4338] ${
      align === 'left' ? 'pl-14 sm:pl-20' : 'pr-14 sm:pr-20'
    }`}
  >
    <span>{section}</span>
    <span className="inline-flex items-center justify-center w-6 h-6 bg-[#1b1916] text-[#f4edd9] font-bold text-xs">
      {pageNumber}
    </span>
  </div>
);

const ArticleCardBlock: React.FC<{
  article: NewspaperArticle;
  lang: NewspaperLang;
  onSelect: (a: NewspaperArticle) => void;
  dropcap?: boolean;
  compact?: boolean;
  showPhoto?: boolean;
  photoHeightClass?: string;
}> = ({
  article,
  lang,
  onSelect,
  dropcap = false,
  compact = false,
  showPhoto = true,
  photoHeightClass = 'h-32',
}) => {
  const navigate = useNavigate();
  const isRtl = lang === 'ar';
  const copy = NEWSPAPER_COPY[lang];
  const locale = dateLocaleForLang(lang);

  const headline = sanitizeNewspaperText(article.headline);
  const kicker = sanitizeNewspaperText(article.kicker || article.category);
  const summary = sanitizeNewspaperText(article.summary);
  const body = sanitizeNewspaperText(article.body);
  const whyMoved = sanitizeNewspaperText(article.whyPriceMoved);
  const actor = sanitizeNewspaperText(article.politicalActor);
  const tweetExcerpt = sanitizeNewspaperText(article.originalTweetExcerpt);

  const displayBody = compact
    ? smartExcerpt(summary || body, 220)
    : summary && body && !body.startsWith(summary.slice(0, 40))
    ? smartExcerpt(`${summary} ${body}`, 320)
    : smartExcerpt(body || summary, 320);

  return (
    <article className="flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
        <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-[#9E221D]">
          {kicker}
        </span>
        <SentimentBadge label={article.sentimentLabel} score={article.sentimentScore} lang={lang} />
      </div>

      <h3
        onClick={() => onSelect(article)}
        className={`font-newspaper-headline font-black uppercase text-[#161411] hover:text-[#9E221D] cursor-pointer leading-[1.16] transition-colors ${
          compact ? 'text-[13.5px]' : 'text-[16px] sm:text-[17px]'
        }`}
      >
        {headline}
      </h3>

      <div className="mt-1 mb-2 flex flex-wrap items-center gap-1.5 text-[10px] font-newspaper-serif text-[#5a4e3c]">
        <span className="font-bold text-[#2a251d]">{article.sourceName}</span>
        {article.publishedAt && (
          <span className="font-mono text-[9px] text-[#6b5d47]">
            ·{' '}
            {new Date(article.publishedAt).toLocaleString(locale, {
              day: '2-digit',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
        )}
        {actor && <span>· {actor}</span>}
        {article.category === 'POLITICS' && <PoliticalStamp impact={article.politicalImpact} lang={lang} />}
      </div>

      {showPhoto && (
        <NewspaperPhotoFrame
          article={article}
          lang={lang}
          heightClass={photoHeightClass}
          onClick={() => onSelect(article)}
        />
      )}

      {tweetExcerpt && (
        <div className="mb-2 border border-dashed border-[#6b5d47] bg-[#e9dec2]/80 px-2.5 py-2 rounded-[2px]">
          <div className="flex items-center justify-between text-[9px] font-mono font-bold text-[#9E221D] mb-0.5">
            <span className="inline-flex items-center gap-1">
              <AtSign className="w-2.5 h-2.5" />
              {article.twitterHandle || '@MarketWire'}
            </span>
            <span>{copy.wireRepostTag}</span>
          </div>
          <p className="font-newspaper-serif italic text-[11px] leading-snug text-[#1f1c18]">
            {tweetExcerpt}
          </p>
        </div>
      )}

      <p
        className={`font-newspaper-serif text-[11.5px] leading-[1.55] text-[#24201a] text-justify ${
          dropcap ? 'newspaper-dropcap' : ''
        }`}
      >
        {displayBody}
      </p>

      {whyMoved && (
        <div
          className={`mt-2 ${isRtl ? 'border-r-2' : 'border-l-2'} border-[#9E221D] bg-[#e8dcc0]/70 px-2.5 py-1.5`}
        >
          <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#9E221D]">
            {copy.whyPriceMovesLabel}
          </div>
          <p className="font-newspaper-serif text-[10.5px] leading-snug text-[#262119]">
            {whyMoved}
          </p>
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#d2c3a4]">
        <div className="flex flex-wrap items-center gap-1">
          {article.relatedSymbols.slice(0, 3).map((sym) => (
            <button
              key={sym}
              type="button"
              onClick={() => navigate(`/app?symbol=${encodeURIComponent(sym)}`)}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 border border-[#4a4338] text-[9px] font-mono font-bold text-[#1b1916] hover:bg-[#1b1916] hover:text-[#f4edd9] transition-colors"
            >
              {sym}
              <ArrowUpRight className="w-2.5 h-2.5" />
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onSelect(article)}
          className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#9E221D] hover:underline"
        >
          <BookOpenText className="w-3 h-3" />
          {copy.readMoreBtn}
        </button>
      </div>
    </article>
  );
};

export const NewspaperSinglePage: React.FC<NewspaperPageProps> = ({
  edition,
  pageNumber,
  lang = 'fr',
  onSelectArticle,
}) => {
  const navigate = useNavigate();
  const isRtl = lang === 'ar';
  const copy = NEWSPAPER_COPY[lang];
  const pageArticles = edition.articles.filter((a) => a.pageNumber === pageNumber);

  // =========================================================================
  // PAGE 1 : LA UNE (Grand Titre lié à l'article le plus influent + Photo article)
  // =========================================================================
  if (pageNumber === 1) {
    const hero = pageArticles.find((a) => a.columnSlot === 'HERO') || pageArticles[0];
    const sidebar = pageArticles.find((a) => a.columnSlot === 'SIDEBAR') || pageArticles[1];
    const topMovers = edition.priceDrivers.slice(0, 4);
    const frontHeadline = sanitizeNewspaperText(edition.frontHeadline);
    const frontSubheadline = sanitizeNewspaperText(edition.frontSubheadline);
    const frontLead = sanitizeNewspaperText(edition.frontLeadStory);

    return (
      <div className="flex flex-col h-full justify-between">
        <div>
          <div className="border-t-2 border-b border-[#1b1916] py-1 flex items-center justify-between text-[9px] font-mono font-bold uppercase tracking-widest text-[#3a3328]">
            <span>
              {copy.editionOfPrefix} {edition.editionDate} · {copy.recapPrefix} (
              {edition.coverageDate || copy.yesterdayFallback})
            </span>
            <span>
              {copy.issuePrefix} {edition.editionNumber}
            </span>
          </div>

          <div className="text-center py-2">
            <h1 className="font-newspaper-masthead font-black uppercase text-[30px] sm:text-[38px] lg:text-[42px] leading-none tracking-tight">
              <span className="text-[#9E221D]">{copy.mastheadLeft}</span>{' '}
              <span className="text-[#181613]">{copy.mastheadRight}</span>
            </h1>
          </div>

          <div className="bg-[#9E221D] text-[#f9f3e3] px-2.5 py-1 text-center text-[9px] sm:text-[9.5px] font-bold uppercase tracking-[0.12em] mb-2">
            {edition.bannerKicker}
          </div>

          <div className="newspaper-ink-rule-double py-2 text-center mb-3">
            <div className="mb-1 inline-block px-2 py-0.5 bg-[#9E221D]/10 border border-[#9E221D]/40 text-[9px] font-mono font-bold uppercase tracking-wider text-[#9E221D]">
              {copy.heroBadge}
            </div>
            <h2
              onClick={() => hero && onSelectArticle(hero)}
              className="font-newspaper-headline font-black uppercase text-[20px] sm:text-[23px] leading-[1.15] text-[#161411] hover:text-[#9E221D] cursor-pointer transition-colors"
            >
              {frontHeadline}
            </h2>
            <p className="mt-1 font-newspaper-serif italic text-[11px] text-[#3a3328] leading-snug">
              {frontSubheadline}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 flex flex-col">
              {hero && (
                <NewspaperPhotoFrame
                  article={hero}
                  lang={lang}
                  captionOverride={`${copy.photoPrefix} ${hero.sourceName}`}
                  heightClass="h-40 sm:h-44"
                  onClick={() => onSelectArticle(hero)}
                />
              )}

              <p className="newspaper-dropcap font-newspaper-serif text-[11.5px] leading-[1.55] text-[#1f1c18] text-justify">
                {frontLead}
              </p>

              {hero && (
                <div className="mt-2.5 pt-2 border-t border-[#c8b896] flex items-center justify-between">
                  <span className="text-[9.5px] font-mono text-[#5a4e3c]">
                    {copy.sourcePrefix} {hero.sourceName}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectArticle(hero)}
                    className="text-[10px] font-extrabold uppercase tracking-wider text-[#9E221D] hover:underline"
                  >
                    {copy.readFrontBtn}
                  </button>
                </div>
              )}
            </div>

            <div
              className={`lg:col-span-5 ${
                isRtl ? 'lg:border-r lg:pr-3.5' : 'lg:border-l lg:pl-3.5'
              } lg:border-[#38332c] flex flex-col justify-between gap-2.5`}
            >
              {sidebar && (
                <div>
                  <span className="text-[9px] font-extrabold uppercase tracking-widest text-[#9E221D]">
                    {sanitizeNewspaperText(sidebar.kicker)}
                  </span>
                  <h3
                    onClick={() => onSelectArticle(sidebar)}
                    className="font-newspaper-headline font-black uppercase text-[13.5px] leading-tight text-[#161411] hover:text-[#9E221D] cursor-pointer mt-0.5 mb-1.5"
                  >
                    {sanitizeNewspaperText(sidebar.headline)}
                  </h3>
                  <NewspaperPhotoFrame
                    article={sidebar}
                    lang={lang}
                    heightClass="h-24"
                    onClick={() => onSelectArticle(sidebar)}
                  />
                  <p className="font-newspaper-serif text-[10.5px] leading-[1.45] text-[#24201a] text-justify">
                    {smartExcerpt(sidebar.summary, 210)}
                  </p>
                  <button
                    type="button"
                    onClick={() => onSelectArticle(sidebar)}
                    className="mt-1 text-[9.5px] font-extrabold uppercase tracking-wider text-[#9E221D] hover:underline"
                  >
                    {copy.readAnalysisBtn}
                  </button>
                </div>
              )}

              <div className="border-y-2 border-[#1b1916] py-1.5 bg-[#ebe0c6]/60 px-2">
                <div className="flex items-start gap-1.5">
                  <span className="font-newspaper-headline text-2xl leading-none font-black text-[#9E221D]">
                    “
                  </span>
                  <p className="font-newspaper-serif italic font-bold text-[10px] leading-snug text-[#1b1916]">
                    {copy.dailyMaxim}
                  </p>
                </div>
              </div>

              <div className="border border-[#38332c] bg-[#eae0c7]/75 p-2">
                <div className="text-[9px] font-mono font-bold uppercase tracking-wider text-[#1b1916] border-b border-[#8c7b60] pb-1 mb-1">
                  {copy.liveBarometer}
                </div>
                <div className="space-y-1">
                  {topMovers.map((d) => {
                    const isUp = d.changePct >= 0;
                    return (
                      <div
                        key={d.symbol}
                        className="flex items-center justify-between text-[10px] font-mono"
                      >
                        <button
                          type="button"
                          onClick={() => navigate(`/app?symbol=${encodeURIComponent(d.symbol)}`)}
                          className="font-bold text-[#1b1916] hover:text-[#9E221D] truncate max-w-[115px]"
                        >
                          {d.symbol}
                        </button>
                        <span
                          className={`font-bold ${isUp ? 'text-[#156B3D]' : 'text-[#9E221D]'}`}
                        >
                          {isUp ? '+' : ''}
                          {Number(d.changePct).toFixed(2)}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        <PageFolio pageNumber={1} align={isRtl ? 'right' : 'left'} section={copy.folios[0]} />
      </div>
    );
  }

  // =========================================================================
  // PAGE 2 : ACTIONS, TECH & CRYPTO-ACTIFS
  // =========================================================================
  if (pageNumber === 2) {
    return (
      <div className="flex flex-col h-full justify-between">
        <div>
          <div className="border-t-2 border-b-2 border-[#1b1916] py-1.5 mb-3 flex items-center justify-between">
            <h2 className="font-newspaper-headline font-black uppercase text-[18px] tracking-tight text-[#161411]">
              {copy.pageTitles.p2Left}{' '}
              <span className="text-[#9E221D]">{copy.pageTitles.p2Accent}</span>
            </h2>
            <span className="text-[9.5px] font-mono uppercase text-[#4a4338]">
              {copy.pageTitles.p2Right}
            </span>
          </div>

          <div className="space-y-4 divide-y divide-[#b5a382]">
            {pageArticles.map((art, i) => (
              <div key={art.id} className={i > 0 ? 'pt-3.5' : ''}>
                <ArticleCardBlock
                  article={art}
                  lang={lang}
                  onSelect={onSelectArticle}
                  dropcap={i === 0}
                  photoHeightClass="h-32 sm:h-36"
                />
              </div>
            ))}
          </div>

          <div className="mt-3.5 border-y border-[#38332c] py-2 px-3 bg-[#eae0c7]/65 flex items-center justify-between gap-3">
            <div>
              <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#9E221D]">
                {copy.operatorNoteTitle}
              </div>
              <p className="font-newspaper-serif text-[10.5px] text-[#24201a]">
                {copy.operatorNoteDesc}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/app/wallet')}
              className="shrink-0 px-2.5 py-1 border border-[#1b1916] bg-[#1b1916] text-[#f4edd9] text-[9.5px] font-bold uppercase tracking-wider hover:bg-[#9E221D] hover:border-[#9E221D] transition-colors"
            >
              {copy.myCardsBtn}
            </button>
          </div>
        </div>

        <PageFolio pageNumber={2} align={isRtl ? 'left' : 'right'} section={copy.folios[1]} />
      </div>
    );
  }

  // =========================================================================
  // PAGE 3 : DEVISES FOREX, OBLIGATIONS & MATIÈRES PREMIÈRES
  // =========================================================================
  if (pageNumber === 3) {
    const leadFx = pageArticles[0];
    const others = pageArticles.slice(1);

    return (
      <div className="flex flex-col h-full justify-between">
        <div>
          <div className="border-t-2 border-b-2 border-[#1b1916] py-1.5 mb-3 flex items-center justify-between">
            <h2 className="font-newspaper-headline font-black uppercase text-[18px] tracking-tight text-[#161411]">
              {copy.pageTitles.p3Left}{' '}
              <span className="text-[#9E221D]">{copy.pageTitles.p3Accent}</span>
            </h2>
            <span className="text-[9.5px] font-mono uppercase text-[#4a4338]">
              {copy.pageTitles.p3Right}
            </span>
          </div>

          {leadFx && (
            <div className="pb-3 mb-3 border-b border-[#b5a382]">
              <ArticleCardBlock
                article={leadFx}
                lang={lang}
                onSelect={onSelectArticle}
                dropcap
                photoHeightClass="h-32"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {others.map((art, idx) => (
              <div
                key={art.id}
                className={
                  idx === 1
                    ? isRtl
                      ? 'sm:border-r sm:border-[#c8b896] sm:pr-3.5'
                      : 'sm:border-l sm:border-[#c8b896] sm:pl-3.5'
                    : ''
                }
              >
                <ArticleCardBlock
                  article={art}
                  lang={lang}
                  onSelect={onSelectArticle}
                  compact
                  photoHeightClass="h-24"
                />
              </div>
            ))}
          </div>
        </div>

        <PageFolio pageNumber={3} align={isRtl ? 'right' : 'left'} section={copy.folios[2]} />
      </div>
    );
  }

  // =========================================================================
  // PAGE 4 : POLITIQUE, BANQUES CENTRALES & GÉOPOLITIQUE
  // =========================================================================
  if (pageNumber === 4) {
    const firstPol = pageArticles[0];
    const restPol = pageArticles.slice(1);

    return (
      <div className="flex flex-col h-full justify-between">
        <div>
          <div className="border-t-2 border-b-2 border-[#1b1916] py-1.5 mb-3 flex items-center justify-between">
            <h2 className="font-newspaper-headline font-black uppercase text-[17px] sm:text-[18px] tracking-tight text-[#161411]">
              {copy.pageTitles.p4Left}{' '}
              <span className="text-[#9E221D]">{copy.pageTitles.p4Accent}</span>
            </h2>
            <span className="inline-flex items-center gap-1 text-[9.5px] font-mono uppercase text-[#4a4338]">
              <Scale className="w-3 h-3 text-[#9E221D]" />
              {copy.pageTitles.p4Right}
            </span>
          </div>

          {firstPol && (
            <div className="pb-3 mb-3 border-b border-[#b5a382]">
              <ArticleCardBlock
                article={firstPol}
                lang={lang}
                onSelect={onSelectArticle}
                dropcap
                photoHeightClass="h-32"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {restPol.map((art, i) => (
              <div
                key={art.id}
                className={
                  i === 1
                    ? isRtl
                      ? 'sm:border-r sm:border-[#c8b896] sm:pr-3.5'
                      : 'sm:border-l sm:border-[#c8b896] sm:pl-3.5'
                    : ''
                }
              >
                <ArticleCardBlock
                  article={art}
                  lang={lang}
                  onSelect={onSelectArticle}
                  compact
                  photoHeightClass="h-24"
                />
              </div>
            ))}
          </div>
        </div>

        <PageFolio pageNumber={4} align={isRtl ? 'left' : 'right'} section={copy.folios[3]} />
      </div>
    );
  }

  // =========================================================================
  // PAGE 5 : TÉLÉGRAPHE FINANCIER & DÉPÊCHES FLASH
  // =========================================================================
  if (pageNumber === 5) {
    return (
      <div className="flex flex-col h-full justify-between">
        <div>
          <div className="border-t-2 border-b-2 border-[#1b1916] py-1.5 mb-2.5 flex items-center justify-between">
            <h2 className="font-newspaper-headline font-black uppercase text-[17px] sm:text-[18px] tracking-tight text-[#161411]">
              {copy.pageTitles.p5Left}{' '}
              <span className="text-[#9E221D]">{copy.pageTitles.p5Accent}</span>
            </h2>
            <span className="text-[9.5px] font-mono uppercase text-[#4a4338]">
              {copy.pageTitles.p5Right}
            </span>
          </div>

          <p className="font-newspaper-serif italic text-[10.5px] text-[#3a3328] mb-3 border-b border-[#b5a382] pb-2">
            {copy.pageTitles.p5Intro}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {pageArticles.map((art, idx) => (
              <div
                key={art.id}
                className={`pb-2.5 border-b border-[#d2c3a4] ${
                  idx % 2 === 1
                    ? isRtl
                      ? 'sm:border-r sm:border-[#c8b896] sm:pr-3.5'
                      : 'sm:border-l sm:border-[#c8b896] sm:pl-3.5'
                    : ''
                }`}
              >
                <ArticleCardBlock
                  article={art}
                  lang={lang}
                  onSelect={onSelectArticle}
                  compact
                  photoHeightClass="h-20"
                />
              </div>
            ))}
          </div>
        </div>

        <PageFolio pageNumber={5} align={isRtl ? 'right' : 'left'} section={copy.folios[4]} />
      </div>
    );
  }

  // =========================================================================
  // PAGE 6 : CAUSALITÉS DES PRIX & SYNTHÈSE
  // =========================================================================
  const closingArticle = pageArticles[0];
  const drivers: NewspaperPriceDriver[] = edition.priceDrivers || [];

  return (
    <div className="flex flex-col h-full justify-between">
      <div>
        <div className="border-t-2 border-b-2 border-[#1b1916] py-1.5 mb-3 flex items-center justify-between">
          <h2 className="font-newspaper-headline font-black uppercase text-[17px] sm:text-[18px] tracking-tight text-[#161411]">
            {copy.pageTitles.p6Left}{' '}
            <span className="text-[#9E221D]">{copy.pageTitles.p6Accent}</span>
          </h2>
          <span className="text-[9.5px] font-mono uppercase text-[#4a4338]">
            {copy.pageTitles.p6Right}
          </span>
        </div>

        <div className="border border-[#2b2722] bg-[#ece1c5]/75 mb-3.5">
          <div className="bg-[#1b1916] text-[#f4edd9] px-2.5 py-1.5 flex items-center justify-between text-[9.5px] font-mono uppercase tracking-wider">
            <span>{copy.pageTitles.p6TableLeft(edition.coverageDate)}</span>
            <span>{copy.pageTitles.p6TableRight}</span>
          </div>
          <div className="divide-y divide-[#c8b896]">
            {drivers.slice(0, 7).map((drv) => {
              const isUp = drv.changePct >= 0;
              return (
                <div
                  key={drv.symbol}
                  className="px-2.5 py-1.5 flex flex-col gap-0.5 hover:bg-[#e5d7b4]/70 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => navigate(`/app?symbol=${encodeURIComponent(drv.symbol)}`)}
                        className="font-mono font-extrabold text-[11px] text-[#161411] hover:text-[#9E221D] inline-flex items-center gap-0.5"
                      >
                        {drv.symbol}
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                      <span className="text-[8.5px] font-mono uppercase px-1 border border-[#8c7b60] text-[#4a4338]">
                        {copy.assetClassLabels[drv.assetClass] || drv.assetClass}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                      <span className="text-[#3a3328]">
                        ${Number(drv.price).toLocaleString('en-US', { maximumFractionDigits: 4 })}
                      </span>
                      <span
                        className={`inline-flex items-center gap-0.5 font-extrabold px-1.5 py-0.5 border text-[10px] ${
                          isUp
                            ? 'text-[#156B3D] border-[#156B3D]/40 bg-[#156B3D]/10'
                            : 'text-[#9E221D] border-[#9E221D]/40 bg-[#9E221D]/10'
                        }`}
                      >
                        {isUp ? (
                          <TrendingUp className="w-3 h-3" />
                        ) : (
                          <TrendingDown className="w-3 h-3" />
                        )}
                        {isUp ? '+' : ''}
                        {Number(drv.changePct).toFixed(2)}%
                      </span>
                    </div>
                  </div>
                  <p className="font-newspaper-serif text-[10px] text-[#2a251d] leading-snug">
                    {sanitizeNewspaperText(drv.causalExplanation)}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {closingArticle && (
          <div className="pt-2 border-t border-[#b5a382]">
            <ArticleCardBlock
              article={closingArticle}
              lang={lang}
              onSelect={onSelectArticle}
              dropcap
              photoHeightClass="h-24"
            />
          </div>
        )}
      </div>

      <PageFolio pageNumber={6} align={isRtl ? 'left' : 'right'} section={copy.folios[5]} />
    </div>
  );
};

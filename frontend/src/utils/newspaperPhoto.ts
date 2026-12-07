import { NewspaperArticle, NewspaperLang } from '../api/newspaper';

const SOURCE_LOGO_PATTERNS = [
  '/newspaper/',
  'yimg.com/rz',
  's.yimg.com/rz/',
  'yahoo_finance',
  'static2.finnhub.io/file/finnhub/logo',
  'static2.finnhub.io/file/publicdatany/hmpimage',
  'res.cloudinary.com/whirlpooldata',
  'cointelegraph.webp',
  '/logo',
  '_logo.',
  '-logo.',
  'favicon',
  'placeholder',
  'default_image',
  'default-image',
  'brand-icon',
  'avatar',
  '.svg',
  '.ico',
];

export function isSourceLogoUrl(url?: string | null): boolean {
  if (!url || !url.trim()) return true;
  const lower = url.trim().toLowerCase();
  return SOURCE_LOGO_PATTERNS.some((pattern) => lower.includes(pattern));
}

/**
 * Returns only an authentic photo attached to the news article itself,
 * strictly refusing publisher logos and never returning AI-generated placeholders.
 */
export function resolveArticlePhoto(
  article: Pick<NewspaperArticle, 'imageUrl'>
): string | null {
  if (article.imageUrl && !isSourceLogoUrl(article.imageUrl)) {
    const trimmed = article.imageUrl.trim();
    if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
      return trimmed;
    }
  }
  return null;
}

export function getPhotoSubjectCaption(
  article: Pick<NewspaperArticle, 'sourceName' | 'category'>,
  lang: NewspaperLang = 'fr'
): string {
  const source = (article.sourceName || '').trim();
  if (lang === 'en') {
    return source ? `PRESS PHOTO · ${source.toUpperCase()}` : 'AUTHENTIC ARTICLE PHOTO';
  }
  if (lang === 'ar') {
    return source ? `صورة المقال · ${source}` : 'صورة صحفية أصلية';
  }
  return source ? `PHOTO ARTICLE · ${source.toUpperCase()}` : 'PHOTO ORIGINALE DE LA DÉPÊCHE';
}

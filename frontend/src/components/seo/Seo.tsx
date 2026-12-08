import { useEffect } from 'react';
import landingData from '../../content/landingData.json';

export interface SeoProps {
  title: string;
  description: string;
  canonicalPath?: string;
  noIndex?: boolean;
  ogType?: 'website' | 'article';
  ogImage?: string;
  ogImageAlt?: string;
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>>;
}

export function getSiteUrl(): string {
  const configured = (import.meta.env.VITE_SITE_URL as string | undefined)?.trim();
  const base = configured && configured.length > 0 ? configured : landingData.brand.defaultSiteUrl;
  return base.replace(/\/+$/, '');
}

function upsertMeta(attrName: 'name' | 'property', attrValue: string, content: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href?: string): void {
  const existing = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!href) {
    existing?.remove();
    return;
  }
  let link = existing;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function replaceJsonLd(schemas?: Record<string, unknown> | Array<Record<string, unknown>>): void {
  const existing = document.head.querySelectorAll('script[data-seo-jsonld="true"]');
  existing.forEach((node) => node.remove());

  if (!schemas) {
    return;
  }

  const list = Array.isArray(schemas) ? schemas : [schemas];
  for (const schema of list) {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-seo-jsonld', 'true');
    script.textContent = JSON.stringify(schema);
    document.head.appendChild(script);
  }
}

/**
 * Composant SEO léger sans dépendance externe.
 * Met à jour dynamiquement <title>, meta description, robots, canonical, Open Graph,
 * Twitter Card et données structurées JSON-LD lors de la navigation SPA.
 */
export const Seo: React.FC<SeoProps> = ({
  title,
  description,
  canonicalPath,
  noIndex = false,
  ogType = 'website',
  ogImage,
  ogImageAlt = landingData.brand.ogImageAlt,
  jsonLd,
}) => {
  const jsonLdSerialized = jsonLd ? JSON.stringify(jsonLd) : '';

  useEffect(() => {
    const siteUrl = getSiteUrl();
    const normalizedPath = canonicalPath
      ? canonicalPath === '/'
        ? '/'
        : `/${canonicalPath.replace(/^\/+/, '')}`
      : undefined;
    const canonicalUrl = normalizedPath ? `${siteUrl}${normalizedPath === '/' ? '/' : normalizedPath}` : undefined;
    const resolvedImage = ogImage
      ? ogImage.startsWith('http')
        ? ogImage
        : `${siteUrl}${ogImage.startsWith('/') ? ogImage : `/${ogImage}`}`
      : `${siteUrl}${landingData.brand.ogImagePath}`;

    document.title = title;
    upsertMeta('name', 'description', description);
    upsertMeta('name', 'robots', noIndex ? 'noindex, nofollow' : 'index, follow');

    if (canonicalUrl && !noIndex) {
      upsertCanonical(canonicalUrl);
      upsertMeta('property', 'og:url', canonicalUrl);
    } else {
      upsertCanonical(undefined);
    }

    upsertMeta('property', 'og:type', ogType);
    upsertMeta('property', 'og:locale', 'fr_FR');
    upsertMeta('property', 'og:site_name', landingData.brand.fullName);
    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', description);
    upsertMeta('property', 'og:image', resolvedImage);
    upsertMeta('property', 'og:image:width', '1200');
    upsertMeta('property', 'og:image:height', '630');
    upsertMeta('property', 'og:image:alt', ogImageAlt);

    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', title);
    upsertMeta('name', 'twitter:description', description);
    upsertMeta('name', 'twitter:image', resolvedImage);
    upsertMeta('name', 'twitter:image:alt', ogImageAlt);

    if (jsonLdSerialized) {
      replaceJsonLd(JSON.parse(jsonLdSerialized));
    } else {
      replaceJsonLd(undefined);
    }
  }, [title, description, canonicalPath, noIndex, ogType, ogImage, ogImageAlt, jsonLdSerialized]);

  return null;
};

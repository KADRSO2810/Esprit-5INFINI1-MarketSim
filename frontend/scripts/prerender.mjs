import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(FRONTEND_DIR, 'dist');
const DATA_PATH = path.join(FRONTEND_DIR, 'src', 'content', 'landingData.json');

const landingData = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));

const rawSiteUrl = (process.env.VITE_SITE_URL || '').trim();
const siteUrl = (rawSiteUrl || landingData.brand.defaultSiteUrl).replace(/\/+$/, '');
const todayIso = new Date().toISOString().slice(0, 10);

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function escapeJsonForScript(obj) {
  return JSON.stringify(obj).replaceAll('<', '\\u003c');
}

function buildHomeJsonLd(baseUrl) {
  const ogImage = `${baseUrl}${landingData.brand.ogImagePath}`;
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: landingData.brand.fullName,
      alternateName: landingData.brand.name,
      url: `${baseUrl}/`,
      inLanguage: 'fr-FR',
      description: landingData.seo.home.description,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: landingData.brand.fullName,
      url: `${baseUrl}/`,
      logo: `${baseUrl}/icon-512.png`,
      description: landingData.brand.tagline,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: landingData.brand.fullName,
      url: `${baseUrl}/`,
      image: ogImage,
      applicationCategory: 'FinanceApplication',
      operatingSystem: 'Web',
      browserRequirements: 'Requires JavaScript. Modern HTML5 browser.',
      inLanguage: 'fr-FR',
      isAccessibleForFree: true,
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'EUR',
      },
      description: landingData.seo.home.description,
      featureList: landingData.features.map((f) => f.title),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: landingData.faq.items.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    },
  ];
}

function buildLandingPrerenderHtml() {
  const statsHtml = landingData.hero.stats
    .map(
      (s) =>
        `<div class="rounded-2xl p-3.5 bg-surface-1/90 border border-subtle"><div class="font-display font-bold text-lg text-ink-primary">${escapeHtml(
          s.value
        )}</div><div class="text-xs text-ink-tertiary">${escapeHtml(s.label)}</div></div>`
    )
    .join('');

  const featuresHtml = landingData.features
    .map(
      (f) =>
        `<article class="workstation-panel rounded-2xl p-6 space-y-3"><p class="text-[11px] font-mono text-ink-tertiary">${escapeHtml(
          f.category
        )}</p><h3 class="font-display text-lg font-bold text-ink-primary">${escapeHtml(
          f.title
        )}</h3><p class="text-sm text-ink-secondary leading-relaxed">${escapeHtml(
          f.description
        )}</p></article>`
    )
    .join('');

  const stepsHtml = landingData.howItWorks.steps
    .map(
      (st) =>
        `<li class="workstation-panel rounded-2xl p-6 space-y-3"><span class="font-mono font-bold text-sm text-accent">${escapeHtml(
          st.step
        )}</span><h3 class="font-display text-lg font-bold text-ink-primary">${escapeHtml(
          st.title
        )}</h3><p class="text-sm text-ink-secondary leading-relaxed">${escapeHtml(
          st.description
        )}</p></li>`
    )
    .join('');

  const faqHtml = landingData.faq.items
    .map(
      (q) =>
        `<details class="workstation-panel rounded-2xl px-6 py-4"><summary class="cursor-pointer font-semibold text-ink-primary">${escapeHtml(
          q.question
        )}</summary><p class="mt-3 pt-3 border-t border-subtle text-sm text-ink-secondary leading-relaxed">${escapeHtml(
          q.answer
        )}</p></details>`
    )
    .join('');

  const year = new Date().getUTCFullYear();

  return `
    <div class="min-h-screen bg-surface-0 text-ink-primary flex flex-col">
      <header class="sticky top-0 z-header glass-header">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <a href="/" class="font-display font-bold text-lg text-ink-primary">${escapeHtml(
            landingData.brand.fullName
          )}</a>
          <nav aria-label="Navigation principale" class="hidden md:flex items-center gap-6 text-sm text-ink-secondary">
            <a href="#fonctionnalites">Fonctionnalités</a>
            <a href="#comment-ca-marche">Comment ça marche</a>
            <a href="#faq">FAQ</a>
            <a href="/privacy">Confidentialité</a>
          </nav>
          <div class="flex items-center gap-2">
            <a href="/login" class="px-3.5 py-2 rounded-xl text-sm font-semibold text-ink-secondary border border-subtle">${escapeHtml(
              landingData.hero.secondaryCta
            )}</a>
            <a href="/register" class="btn-primary-cyan px-4 py-2 rounded-xl text-sm font-bold">Démarrer</a>
          </div>
        </div>
      </header>
      <main id="main-content" class="flex-1">
        <section class="pt-12 pb-16 sm:pt-16 sm:pb-24 px-4 sm:px-6">
          <div class="max-w-7xl mx-auto space-y-6">
            <p class="text-xs font-mono text-accent">${escapeHtml(landingData.hero.badge)}</p>
            <h1 class="font-display text-3xl sm:text-5xl font-bold text-ink-primary leading-tight">${escapeHtml(
              landingData.hero.h1
            )}</h1>
            <p class="text-base sm:text-lg text-ink-secondary max-w-3xl leading-relaxed">${escapeHtml(
              landingData.hero.subtitle
            )}</p>
            <div class="flex flex-wrap gap-3">
              <a href="/register" class="btn-primary-cyan px-6 py-3.5 rounded-xl font-bold">${escapeHtml(
                landingData.hero.primaryCta
              )}</a>
              <a href="/login" class="px-5 py-3.5 rounded-xl font-semibold text-ink-primary border border-strong">${escapeHtml(
                landingData.hero.secondaryCta
              )}</a>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">${statsHtml}</div>
          </div>
        </section>
        <section id="fonctionnalites" class="py-16 px-4 sm:px-6 border-t border-subtle">
          <div class="max-w-7xl mx-auto space-y-8">
            <h2 class="font-display text-2xl sm:text-4xl font-bold text-ink-primary">${escapeHtml(
              landingData.featuresSection.title
            )}</h2>
            <p class="text-sm sm:text-base text-ink-secondary max-w-3xl">${escapeHtml(
              landingData.featuresSection.subtitle
            )}</p>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">${featuresHtml}</div>
          </div>
        </section>
        <section id="comment-ca-marche" class="py-16 px-4 sm:px-6 border-t border-subtle">
          <div class="max-w-7xl mx-auto space-y-8">
            <h2 class="font-display text-2xl sm:text-4xl font-bold text-ink-primary">${escapeHtml(
              landingData.howItWorks.title
            )}</h2>
            <ol class="grid grid-cols-1 md:grid-cols-3 gap-6">${stepsHtml}</ol>
          </div>
        </section>
        <section id="faq" class="py-16 px-4 sm:px-6 border-t border-subtle">
          <div class="max-w-4xl mx-auto space-y-6">
            <h2 class="font-display text-2xl sm:text-4xl font-bold text-ink-primary text-center">${escapeHtml(
              landingData.faq.title
            )}</h2>
            <div class="space-y-3">${faqHtml}</div>
          </div>
        </section>
      </main>
      <footer class="border-t border-subtle py-10 px-4 sm:px-6">
        <div class="max-w-7xl mx-auto space-y-4">
          <nav aria-label="Liens de pied de page" class="flex flex-wrap gap-6 text-xs text-ink-secondary">
            <a href="#fonctionnalites">Fonctionnalités</a>
            <a href="#comment-ca-marche">Comment ça marche</a>
            <a href="#faq">FAQ</a>
            <a href="/register">Créer un compte</a>
            <a href="/login">Connexion</a>
            <a href="/privacy">Politique de confidentialité</a>
          </nav>
          <p class="text-xs text-ink-tertiary">${escapeHtml(landingData.footer.disclaimer)}</p>
          <p class="text-xs text-ink-tertiary font-mono">© ${year} ${escapeHtml(landingData.brand.fullName)}</p>
        </div>
      </footer>
    </div>
  `.trim();
}

function buildPrivacyPrerenderHtml() {
  return `
    <div class="min-h-screen bg-surface-0 text-ink-primary py-12 px-4 sm:px-6">
      <div class="max-w-3xl mx-auto space-y-6">
        <header class="flex items-center justify-between">
          <a href="/" class="font-display font-bold text-xl text-ink-primary">${escapeHtml(
            landingData.brand.fullName
          )}</a>
          <a href="/" class="text-xs font-semibold text-ink-secondary">Accueil</a>
        </header>
        <main class="workstation-panel rounded-3xl p-8 space-y-6">
          <h1 class="text-2xl font-bold text-ink-primary">Règles de Confidentialité — MarketSim</h1>
          <p class="text-xs text-ink-tertiary">Plateforme pédagogique de simulation de salle de marché &amp; AI Risk Terminal</p>
          <section class="space-y-2">
            <h2 class="text-base font-bold text-ink-primary">1. Données collectées</h2>
            <p class="text-sm text-ink-secondary">Lors de la création de compte ou de la connexion via Google OAuth, MarketSim collecte uniquement votre adresse email, votre nom d’affichage Google et le pseudonyme unique (@pseudo) que vous choisissez. Aucun accès à vos emails Gmail, fichiers Google Drive ou contacts n’est demandé.</p>
          </section>
          <section class="space-y-2">
            <h2 class="text-base font-bold text-ink-primary">2. Utilisation des données</h2>
            <p class="text-sm text-ink-secondary">Vos données servent exclusivement à sécuriser votre session utilisateur, sauvegarder votre portefeuille de Paper Trading simulé, suivre vos certifications et récompenses de l’Académie Financière, et vous envoyer les emails officiels MarketSim.</p>
          </section>
          <section class="space-y-2">
            <h2 class="text-base font-bold text-ink-primary">3. Sécurité &amp; Conservation</h2>
            <p class="text-sm text-ink-secondary">Les mots de passe sont chiffrés avec BCrypt et ne sont jamais stockés en clair. Vos données ne sont jamais vendues ni partagées avec des tiers publicitaires.</p>
          </section>
          <section class="space-y-2">
            <h2 class="text-base font-bold text-ink-primary">4. Contact &amp; Suppression</h2>
            <p class="text-sm text-ink-secondary">Pour toute demande liée à vos données personnelles ou à la suppression de votre compte, contactez l’administrateur via le module Réclamations ou l’adresse d’assistance indiquée sur l’écran de consentement Google.</p>
          </section>
        </main>
      </div>
    </div>
  `.trim();
}

function buildDownloadPrerenderHtml() {
  return `
    <div class="min-h-screen bg-surface-0 text-ink-primary py-12 px-4 sm:px-6">
      <div class="max-w-4xl mx-auto space-y-6">
        <header class="flex items-center justify-between">
          <a href="/" class="font-display font-bold text-xl text-ink-primary">${escapeHtml(
            landingData.brand.fullName
          )}</a>
          <a href="/" class="text-xs font-semibold text-ink-secondary">Accueil</a>
        </header>
        <main class="workstation-panel rounded-3xl p-8 space-y-5">
          <h1 class="text-2xl sm:text-3xl font-bold text-ink-primary">Télécharger MarketSim Quant sur Mobile</h1>
          <p class="text-sm text-ink-secondary">Téléchargez gratuitement l’APK Android officiel signé via GitHub Releases (vérification SHA-256 incluse) ou installez la PWA gratuite sur iPhone depuis Safari.</p>
          <p class="text-xs text-ink-tertiary">Simulation pédagogique à capital virtuel — aucun conseil en investissement financier.</p>
          <p><a href="https://github.com/KADRSO2810/Esprit-5INFINI1-MarketSim/releases" class="text-accent font-semibold">Accéder aux releases GitHub officielles</a></p>
        </main>
      </div>
    </div>
  `.trim();
}

function buildSupportPrerenderHtml() {
  return `
    <div class="min-h-screen bg-surface-0 text-ink-primary py-12 px-4 sm:px-6">
      <div class="max-w-3xl mx-auto space-y-6">
        <header class="flex items-center justify-between">
          <a href="/" class="font-display font-bold text-xl text-ink-primary">${escapeHtml(
            landingData.brand.fullName
          )}</a>
          <a href="/" class="text-xs font-semibold text-ink-secondary">Accueil</a>
        </header>
        <main class="workstation-panel rounded-3xl p-8 space-y-5">
          <h1 class="text-2xl font-bold text-ink-primary">Support &amp; Suppression de compte — MarketSim Quant</h1>
          <p class="text-sm text-ink-secondary">Assistance officielle pour la Web App, l’APK Android et la PWA iOS, signalement de bugs et procédure publique de suppression définitive de compte et de données personnelles (sous 30 jours maximum).</p>
          <section id="suppression-compte" class="space-y-2">
            <h2 class="text-base font-bold text-ink-primary">Supprimer votre compte</h2>
            <p class="text-sm text-ink-secondary">Depuis l’application mobile : Menu → Profil &amp; Réglages → Supprimer mon compte. Depuis le Web : module Réclamations ou adresse d’assistance affichée sur l’écran Google OAuth.</p>
          </section>
          <p class="text-xs text-ink-tertiary">Simulation pédagogique à capital virtuel — aucun conseil en investissement financier.</p>
        </main>
      </div>
    </div>
  `.trim();
}

function replaceMetaAndCanonical(html, { title, description, canonicalUrl, ogImage, jsonLdTags }) {
  let out = html;

  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(title)}</title>`);
  out = out.replace(
    /<meta\s+name="description"\s+content="[\s\S]*?"\s*\/>/i,
    `<meta name="description" content="${escapeHtml(description)}" />`
  );
  out = out.replace(
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/>/i,
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:title"\s+content="[\s\S]*?"\s*\/>/i,
    `<meta property="og:title" content="${escapeHtml(title)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:description"\s+content="[\s\S]*?"\s*\/>/i,
    `<meta property="og:description" content="${escapeHtml(description)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/>/i,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:image"\s+content="[^"]*"\s*\/>/i,
    `<meta property="og:image" content="${escapeHtml(ogImage)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:title"\s+content="[\s\S]*?"\s*\/>/i,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:description"\s+content="[\s\S]*?"\s*\/>/i,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/>/i,
    `<meta name="twitter:image" content="${escapeHtml(ogImage)}" />`
  );

  const jsonLdReplacement = jsonLdTags
    ? `<!-- SEO_JSONLD_START -->\n${jsonLdTags}\n    <!-- SEO_JSONLD_END -->`
    : `<!-- SEO_JSONLD_START -->\n    <!-- SEO_JSONLD_END -->`;

  out = out.replace(/<!-- SEO_JSONLD_START -->[\s\S]*?<!-- SEO_JSONLD_END -->/, jsonLdReplacement);

  return out;
}

function injectRootHtml(html, innerHtml) {
  const rootPattern = /<div id="root"><\/div>/;
  if (!rootPattern.test(html)) {
    throw new Error('Could not find <div id="root"></div> in built dist/index.html');
  }
  return html.replace(rootPattern, `<div id="root">${innerHtml}</div>`);
}

function updateRobotsAndSitemap(baseUrl) {
  const robotsContent = [
    "# MarketSim Quant — Directives d'indexation robots.txt",
    'User-agent: *',
    'Allow: /',
    'Allow: /telecharger',
    'Allow: /support',
    'Allow: /privacy',
    'Allow: /login',
    'Allow: /register',
    'Disallow: /app',
    'Disallow: /app/',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    `Sitemap: ${baseUrl}/sitemap.xml`,
    '',
  ].join('\n');

  const sitemapContent = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${baseUrl}/</loc>
    <lastmod>${todayIso}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${baseUrl}/telecharger</loc>
    <lastmod>${todayIso}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>
  <url>
    <loc>${baseUrl}/support</loc>
    <lastmod>${todayIso}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.6</priority>
  </url>
  <url>
    <loc>${baseUrl}/privacy</loc>
    <lastmod>${todayIso}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.5</priority>
  </url>
  <url>
    <loc>${baseUrl}/register</loc>
    <lastmod>${todayIso}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.7</priority>
  </url>
  <url>
    <loc>${baseUrl}/login</loc>
    <lastmod>${todayIso}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.6</priority>
  </url>
</urlset>
`;

  fs.writeFileSync(path.join(DIST_DIR, 'robots.txt'), robotsContent, 'utf8');
  fs.writeFileSync(path.join(DIST_DIR, 'sitemap.xml'), sitemapContent, 'utf8');
}

function main() {
  const indexHtmlPath = path.join(DIST_DIR, 'index.html');
  if (!fs.existsSync(indexHtmlPath)) {
    throw new Error(`Built index.html not found at ${indexHtmlPath}`);
  }

  const baseTemplate = fs.readFileSync(indexHtmlPath, 'utf8');
  const ogImage = `${siteUrl}${landingData.brand.ogImagePath}`;

  // 1. Prérendu de la page d'accueil (/)
  const homeSchemas = buildHomeJsonLd(siteUrl);
  const homeJsonLdTags = homeSchemas
    .map(
      (schema) =>
        `    <script type="application/ld+json" data-seo-jsonld="true">${escapeJsonForScript(
          schema
        )}</script>`
    )
    .join('\n');

  const homeWithHead = replaceMetaAndCanonical(baseTemplate, {
    title: landingData.seo.home.title,
    description: landingData.seo.home.description,
    canonicalUrl: `${siteUrl}/`,
    ogImage,
    jsonLdTags: homeJsonLdTags,
  });
  const homeFinal = injectRootHtml(homeWithHead, buildLandingPrerenderHtml());
  fs.writeFileSync(indexHtmlPath, homeFinal, 'utf8');

  // 2. Prérendu de la politique de confidentialité (/privacy)
  const privacyDir = path.join(DIST_DIR, 'privacy');
  fs.mkdirSync(privacyDir, { recursive: true });
  const privacyWithHead = replaceMetaAndCanonical(baseTemplate, {
    title: landingData.seo.privacy.title,
    description: landingData.seo.privacy.description,
    canonicalUrl: `${siteUrl}/privacy`,
    ogImage,
    jsonLdTags: '',
  });
  const privacyFinal = injectRootHtml(privacyWithHead, buildPrivacyPrerenderHtml());
  const privacyHtmlPath = path.join(privacyDir, 'index.html');
  fs.writeFileSync(privacyHtmlPath, privacyFinal, 'utf8');

  // 2b. Prérendu de la page de téléchargement mobile (/telecharger)
  const downloadDir = path.join(DIST_DIR, 'telecharger');
  fs.mkdirSync(downloadDir, { recursive: true });
  const downloadWithHead = replaceMetaAndCanonical(baseTemplate, {
    title: 'Télécharger MarketSim Quant Mobile — APK Android signé & PWA iOS',
    description:
      'Téléchargez gratuitement l’application Android MarketSim Quant (APK signé officiel via GitHub Releases avec checksum SHA-256) ou installez la PWA sur iPhone depuis Safari.',
    canonicalUrl: `${siteUrl}/telecharger`,
    ogImage,
    jsonLdTags: '',
  });
  const downloadFinal = injectRootHtml(downloadWithHead, buildDownloadPrerenderHtml());
  const downloadHtmlPath = path.join(downloadDir, 'index.html');
  fs.writeFileSync(downloadHtmlPath, downloadFinal, 'utf8');

  // 2c. Prérendu de la page Support & Suppression de compte (/support)
  const supportDir = path.join(DIST_DIR, 'support');
  fs.mkdirSync(supportDir, { recursive: true });
  const supportWithHead = replaceMetaAndCanonical(baseTemplate, {
    title: 'Support & Suppression de compte — MarketSim Quant',
    description:
      'Assistance MarketSim Quant (Web, APK Android, PWA iOS), signalement de bugs et procédure publique de suppression définitive de compte et données.',
    canonicalUrl: `${siteUrl}/support`,
    ogImage,
    jsonLdTags: '',
  });
  const supportFinal = injectRootHtml(supportWithHead, buildSupportPrerenderHtml());
  const supportHtmlPath = path.join(supportDir, 'index.html');
  fs.writeFileSync(supportHtmlPath, supportFinal, 'utf8');

  // 3. Synchronisation dynamique de robots.txt et sitemap.xml avec VITE_SITE_URL
  updateRobotsAndSitemap(siteUrl);

  console.log(
    `[prerender] OK (siteUrl=${siteUrl}) -> dist/index.html (${Buffer.byteLength(
      homeFinal,
      'utf8'
    )} B), dist/privacy/index.html (${Buffer.byteLength(
      privacyFinal,
      'utf8'
    )} B), dist/telecharger/index.html (${Buffer.byteLength(
      downloadFinal,
      'utf8'
    )} B), dist/support/index.html (${Buffer.byteLength(
      supportFinal,
      'utf8'
    )} B), robots.txt & sitemap.xml mis à jour.`
  );
}

main();

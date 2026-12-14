import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Bug,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  Lock,
  RefreshCw,
  Share,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { Seo } from '../components/seo/Seo';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { isStandaloneMode } from '../utils/pwa';

const GITHUB_REPO = 'KADRSO2810/Esprit-5INFINI1-MarketSim';
const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases`;
const GITHUB_ISSUES_URL = `https://github.com/${GITHUB_REPO}/issues/new`;
const GITHUB_LATEST_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const PACKAGE_ID = 'com.marketsimulator.quant';

interface GitHubAsset {
  name: string;
  size: number;
  browser_download_url: string;
  download_count: number;
}

interface GitHubRelease {
  tag_name: string;
  name: string;
  body: string;
  published_at: string;
  html_url: string;
  assets: GitHubAsset[];
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} Mo`;
}

function formatDateFr(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function extractSha256ByFilename(body: string | undefined): Record<string, string> {
  const map: Record<string, string> = {};
  if (!body) return map;
  const regex = /([a-fA-F0-9]{64})\s+\*?([^\s`<>]+\.apk)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(body)) !== null) {
    map[match[2].trim()] = match[1].toLowerCase();
  }
  return map;
}

const INSTALL_STEPS = [
  {
    step: '01',
    title: 'Télécharger l’APK officiel',
    detail:
      'Touchez le bouton « Télécharger l’APK Android » ci-dessus depuis votre smartphone. Choisissez la version arm64-v8a (recommandée pour 99 % des téléphones Android récents) ou la version Universelle.',
    visual: 'download',
  },
  {
    step: '02',
    title: 'Confirmer le téléchargement navigateur',
    detail:
      'Chrome ou votre navigateur affiche un avertissement standard : « Le fichier peut être dangereux ». C’est le comportement normal d’Android pour tout APK hors Google Play. Touchez « Télécharger quand même ».',
    visual: 'browser-warn',
  },
  {
    step: '03',
    title: 'Autoriser « Sources inconnues » pour cette installation',
    detail:
      'Ouvrez le fichier téléchargé. Si Android affiche « Pour votre sécurité, votre téléphone n’est pas autorisé à installer des applis inconnues », touchez « Paramètres » → activez « Autoriser depuis cette source » puis revenez en arrière.',
    visual: 'settings-toggle',
  },
  {
    step: '04',
    title: 'Installer puis sécuriser à nouveau',
    detail:
      'Touchez « Installer » puis « Ouvrir ». Bonne pratique : vous pouvez désactiver ensuite l’autorisation « Sources inconnues » dans les paramètres Android — MarketSim Quant fonctionnera normalement.',
    visual: 'done',
  },
] as const;

export const DownloadAppPage: React.FC = () => {
  const [release, setRelease] = useState<GitHubRelease | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [fetchState, setFetchState] = useState<'ok' | 'none' | 'error'>('ok');
  const [copiedHash, setCopiedHash] = useState<string | null>(null);
  const runningAsPwa = useMemo(() => isStandaloneMode(), []);

  const loadLatestRelease = async () => {
    setLoading(true);
    try {
      const resp = await fetch(GITHUB_LATEST_API, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (resp.status === 404) {
        setRelease(null);
        setFetchState('none');
        return;
      }
      if (!resp.ok) {
        setRelease(null);
        setFetchState('error');
        return;
      }
      const data = (await resp.json()) as GitHubRelease;
      setRelease(data);
      setFetchState('ok');
    } catch {
      setRelease(null);
      setFetchState('error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLatestRelease();
  }, []);

  const apkAssets = useMemo(() => {
    const assets = release?.assets ?? [];
    return assets.filter((a) => a.name.toLowerCase().endsWith('.apk'));
  }, [release]);

  const primaryApk = useMemo(() => {
    if (apkAssets.length === 0) return null;
    return (
      apkAssets.find((a) => /arm64/i.test(a.name)) ||
      apkAssets.find((a) => /universal/i.test(a.name)) ||
      apkAssets[0]
    );
  }, [apkAssets]);

  const secondaryApks = useMemo(() => {
    if (!primaryApk) return [];
    return apkAssets.filter((a) => a.name !== primaryApk.name);
  }, [apkAssets, primaryApk]);

  const shaAsset = useMemo(() => {
    return (release?.assets ?? []).find((a) => /sha256/i.test(a.name)) || null;
  }, [release]);

  const hashesByFile = useMemo(() => extractSha256ByFilename(release?.body), [release]);
  const primaryHash = primaryApk ? hashesByFile[primaryApk.name] || null : null;

  const copyHash = async (hash: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      setCopiedHash(hash);
      window.setTimeout(() => setCopiedHash(null), 2000);
    } catch {
      // Clipboard API non disponible
    }
  };

  return (
    <div className="min-h-screen bg-surface-0 text-ink-primary flex flex-col">
      <Seo
        title="Télécharger MarketSim Quant Mobile — APK Android signé & PWA iOS"
        description="Téléchargez gratuitement l’application Android MarketSim Quant (APK signé officiel via GitHub Releases avec checksum SHA-256) ou installez la PWA sur iPhone depuis Safari."
        canonicalPath="/telecharger"
      />

      {/* En-tête */}
      <header className="sticky top-0 z-header glass-header bg-surface-0/90 border-b border-subtle">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500/20 to-violet-500/20 border border-accent flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4 text-accent" aria-hidden="true" />
            </div>
            <span className="font-display font-bold text-base sm:text-lg text-ink-primary truncate">
              MarketSim <span className="text-accent font-mono text-xs">QUANT</span>
            </span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeToggle compact />
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl border border-subtle text-ink-secondary hover:text-ink-primary transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Accueil
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
        {/* Hero Téléchargement Android */}
        <section className="workstation-panel rounded-3xl p-6 sm:p-8 border border-accent/25 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-xs font-mono font-semibold px-3 py-1 rounded-full bg-accent/10 text-accent border border-accent/30">
              <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
              Application Android · Distribution directe officielle (0 €)
            </span>
            <span className="text-xs font-mono text-ink-tertiary">
              Package ID : <strong className="text-ink-secondary">{PACKAGE_ID}</strong>
            </span>
          </div>

          <div className="space-y-3">
            <h1 className="font-display text-2xl sm:text-4xl font-bold text-ink-primary leading-tight">
              Télécharger MarketSim Quant sur Mobile
            </h1>
            <p className="text-sm sm:text-base text-ink-secondary max-w-3xl leading-relaxed">
              Installez l’APK Android officiel signé et compilé de manière reproductible par GitHub Actions
              (sans publicité, sans traceur, sans compte payant), ou ajoutez la version Web App (PWA) sur votre iPhone depuis Safari.
            </p>
          </div>

          {/* Carte Release GitHub dynamique */}
          <div className="rounded-2xl bg-surface-1/90 border border-subtle p-5 space-y-4">
            {loading ? (
              <div className="flex items-center gap-3 text-sm text-ink-secondary py-2">
                <RefreshCw className="w-4 h-4 animate-spin text-accent" aria-hidden="true" />
                Récupération de la dernière version officielle sur GitHub Releases…
              </div>
            ) : release && primaryApk ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display font-bold text-xl text-ink-primary">
                        Version {release.tag_name}
                      </span>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                        APK signé officiel
                      </span>
                    </div>
                    <p className="text-xs text-ink-tertiary mt-1">
                      Publiée le {formatDateFr(release.published_at)} · Taille :{' '}
                      <strong className="text-ink-secondary">{formatBytes(primaryApk.size)}</strong> · Android 7.0+ (API 24 à 36)
                    </p>
                  </div>

                  <a
                    href={release.html_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline"
                  >
                    Voir sur GitHub Releases
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                </div>

                {/* Boutons de téléchargement */}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <a
                    href={primaryApk.browser_download_url}
                    className="btn-primary-cyan inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-bold shadow-glow-cyan"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    Télécharger {primaryApk.name} ({formatBytes(primaryApk.size)})
                  </a>

                  {secondaryApks.map((apk) => (
                    <a
                      key={apk.name}
                      href={apk.browser_download_url}
                      className="inline-flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold border border-strong bg-surface-0 text-ink-primary hover:border-accent transition-colors"
                    >
                      <Download className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                      {apk.name} ({formatBytes(apk.size)})
                    </a>
                  ))}

                  {shaAsset && (
                    <a
                      href={shaAsset.browser_download_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-mono border border-subtle text-ink-secondary hover:text-ink-primary transition-colors"
                    >
                      <FileCheck2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                      SHA256SUMS.txt
                    </a>
                  )}
                </div>

                {/* Empreinte SHA-256 */}
                {primaryHash && (
                  <div className="rounded-xl bg-surface-0 border border-subtle p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-400 font-semibold flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        Empreinte SHA-256 ({primaryApk.name})
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyHash(primaryHash)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-surface-1 border border-subtle text-ink-secondary hover:text-ink-primary"
                      >
                        {copiedHash === primaryHash ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" /> Copié
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" /> Copier
                          </>
                        )}
                      </button>
                    </div>
                    <code className="block text-[11px] font-mono text-ink-secondary break-all select-all">
                      {primaryHash}
                    </code>
                    <p className="text-[11px] text-ink-tertiary">
                      Vérification rapide :{' '}
                      <code className="text-ink-secondary">sha256sum {primaryApk.name}</code> (Linux/macOS) ou{' '}
                      <code className="text-ink-secondary">Get-FileHash {primaryApk.name} -Algorithm SHA256</code> (PowerShell).
                    </p>
                  </div>
                )}

                {/* Notes de version */}
                {release.body && (
                  <details className="rounded-xl bg-surface-0/70 border border-subtle px-4 py-3">
                    <summary className="cursor-pointer text-xs font-semibold text-ink-primary flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                      Notes de version ({release.tag_name})
                    </summary>
                    <pre className="mt-3 pt-3 border-t border-subtle text-xs font-mono text-ink-secondary whitespace-pre-wrap leading-relaxed overflow-x-auto">
                      {release.body}
                    </pre>
                  </details>
                )}
              </>
            ) : (
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  <Smartphone className="w-5 h-5 text-accent shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-ink-primary">
                      {fetchState === 'none'
                        ? 'Première release APK en cours de préparation'
                        : 'Impossible de charger les métadonnées GitHub pour le moment'}
                    </p>
                    <p className="text-xs text-ink-secondary leading-relaxed">
                      {fetchState === 'none'
                        ? 'Aucun tag de release Android n’a encore été publié. Dès le premier tag v1.0.0 poussé sur GitHub, l’APK signé et son empreinte SHA-256 apparaîtront automatiquement ici.'
                        : 'La limite temporaire de l’API GitHub ou votre réseau empêche l’affichage direct. Vous pouvez télécharger l’APK directement depuis la page officielle GitHub Releases.'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <a
                    href={GITHUB_RELEASES_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-primary-cyan inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    Ouvrir GitHub Releases
                  </a>
                  <button
                    type="button"
                    onClick={() => void loadLatestRelease()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold border border-subtle text-ink-secondary hover:text-ink-primary"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    Actualiser
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink-tertiary">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              0 € · Sans publicité ni traceur
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
              Token chiffré dans Android Keystore
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              Permissions minimales (biométrie, notifications, vibrations)
            </span>
          </div>
        </section>

        {/* Procédure illustrée « Sources inconnues » Android */}
        <section className="space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-ink-primary">
              Comment installer l’APK sur Android (« Sources inconnues »)
            </h2>
            <p className="text-xs sm:text-sm text-ink-secondary">
              Comme l’application est distribuée gratuitement hors Google Play, Android demande une autorisation ponctuelle.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {INSTALL_STEPS.map((item) => (
              <article
                key={item.step}
                className="workstation-panel rounded-2xl p-5 border border-subtle flex flex-col gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-accent/15 text-accent border border-accent/30">
                    Étape {item.step}
                  </span>
                  {item.visual === 'download' && (
                    <span className="text-[11px] font-mono text-ink-tertiary">APK ~25–35 Mo</span>
                  )}
                  {item.visual === 'browser-warn' && (
                    <span className="text-[11px] font-mono text-amber-400">Message normal Chrome</span>
                  )}
                  {item.visual === 'settings-toggle' && (
                    <span className="text-[11px] font-mono text-sky-400">Paramètres Android</span>
                  )}
                  {item.visual === 'done' && (
                    <span className="text-[11px] font-mono text-emerald-400">Prêt à trader</span>
                  )}
                </div>

                {/* Mini illustration schématique de l'écran Android */}
                <div className="rounded-xl bg-surface-0 border border-subtle p-3 font-mono text-[11px] text-ink-secondary">
                  {item.visual === 'download' && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-ink-primary">marketsim-quant-arm64.apk</span>
                      <span className="px-2 py-0.5 rounded bg-accent/20 text-accent font-bold shrink-0">
                        ↓ APK
                      </span>
                    </div>
                  )}
                  {item.visual === 'browser-warn' && (
                    <div className="space-y-1.5">
                      <div className="text-amber-300 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>« Ce type de fichier peut nuire… »</span>
                      </div>
                      <div className="flex justify-end gap-2 text-[10px]">
                        <span className="px-2 py-0.5 rounded bg-surface-1 text-ink-tertiary">Annuler</span>
                        <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 font-bold">
                          Télécharger quand même
                        </span>
                      </div>
                    </div>
                  )}
                  {item.visual === 'settings-toggle' && (
                    <div className="flex items-center justify-between gap-2">
                      <span>Autoriser depuis cette source</span>
                      <span className="inline-flex items-center w-9 h-5 rounded-full bg-emerald-500/30 border border-emerald-400/60 justify-end px-0.5">
                        <span className="w-3.5 h-3.5 rounded-full bg-emerald-400" />
                      </span>
                    </div>
                  )}
                  {item.visual === 'done' && (
                    <div className="flex items-center justify-between gap-2 text-emerald-400">
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        MarketSim Quant installé
                      </span>
                      <span className="px-2 py-0.5 rounded bg-emerald-500/20 font-bold">Ouvrir</span>
                    </div>
                  )}
                </div>

                <h3 className="font-display font-bold text-base text-ink-primary">{item.title}</h3>
                <p className="text-xs text-ink-secondary leading-relaxed">{item.detail}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Avertissement de sécurité honnête */}
        <section className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2.5 text-amber-400">
            <ShieldAlert className="w-5 h-5 shrink-0" aria-hidden="true" />
            <h2 className="font-display font-bold text-base sm:text-lg">
              Avertissement de sécurité honnête (hors Google Play)
            </h2>
          </div>
          <ul className="text-xs sm:text-sm text-ink-secondary space-y-2 list-disc pl-5 leading-relaxed">
            <li>
              Android et <strong>Google Play Protect</strong> affichent un avertissement (« Application non reconnue » ou « Analyse recommandée »)
              pour <em>toute</em> application installée par APK en dehors du Play Store — cela ne signifie pas que l’application est malveillante,
              mais qu’elle n’a pas fait l’objet d’une revue Google Play.
            </li>
            <li>
              <strong>Ne téléchargez jamais</strong> d’APK MarketSim depuis un site tiers. Les seuls liens légitimes sont cette page officielle
              et le dépôt{' '}
              <a
                href={GITHUB_RELEASES_URL}
                target="_blank"
                rel="noreferrer"
                className="text-accent hover:underline font-mono"
              >
                github.com/{GITHUB_REPO}/releases
              </a>
              .
            </li>
            <li>
              Vérifiez l’empreinte <strong>SHA-256</strong> publiée avec chaque release avant d’installer, et désactivez l’option
              « Sources inconnues » après l’installation.
            </li>
          </ul>
        </section>

        {/* Section iPhone / iOS (PWA installable depuis Safari) */}
        <section className="workstation-panel rounded-2xl p-6 border border-subtle space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-ink-primary flex items-center gap-2">
              <Share className="w-5 h-5 text-sky-400" aria-hidden="true" />
              Vous utilisez un iPhone ou un iPad (iOS) ?
            </h2>
            <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
              PWA Safari · Gratuit &amp; durable
            </span>
          </div>
          <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
            Apple n’autorise pas l’installation gratuite et permanente d’applications natives hors App Store.
            Sur iPhone/iPad, utilisez directement l’application Web installable (<strong>PWA</strong>) :
          </p>
          <ol className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-ink-secondary">
            <li className="rounded-xl bg-surface-0 border border-subtle p-3.5 space-y-1">
              <div className="font-mono font-bold text-accent">1. Ouvrir dans Safari</div>
              <p>Rendez-vous sur cette adresse dans <strong>Safari</strong> (requis sur iOS pour l’installation sur l’écran d’accueil).</p>
            </li>
            <li className="rounded-xl bg-surface-0 border border-subtle p-3.5 space-y-1">
              <div className="font-mono font-bold text-accent">2. Bouton Partager</div>
              <p>Touchez l’icône <strong>Partager</strong> (carré avec flèche vers le haut) en bas de Safari.</p>
            </li>
            <li className="rounded-xl bg-surface-0 border border-subtle p-3.5 space-y-1">
              <div className="font-mono font-bold text-accent">3. Sur l’écran d’accueil</div>
              <p>Sélectionnez <strong>« Sur l’écran d’accueil »</strong> puis <strong>« Ajouter »</strong> : l’icône MarketSim Quant s’ouvre en plein écran.</p>
            </li>
          </ol>
          <p className="text-[11px] text-ink-tertiary leading-relaxed">
            Transparence iOS PWA : pas de présence sur l’App Store, notifications push Web uniquement en mode écran d’accueil
            (iOS/iPadOS 16.4+ après autorisation utilisateur), pas d’accès biométrie native hors WebAuthn ni tâches de fond
            prolongées, et éviction possible du cache après longue inactivité ; toutes les fonctionnalités de trading simulé,
            portefeuille, chatbot IA, journal et chat temps réel restent accessibles gratuitement.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            {runningAsPwa && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/35">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                PWA déjà installée en mode plein écran
              </span>
            )}
            <Link
              to="/login"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-sky-500/15 text-sky-300 border border-sky-500/35 hover:bg-sky-500/25 transition-colors"
            >
              Ouvrir la Web App / PWA maintenant
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>

        {/* Mention pédagogique + Signalement de bug */}
        <section className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl border border-subtle bg-surface-1/60 p-5">
          <div className="space-y-1 max-w-2xl">
            <p className="text-xs font-semibold text-ink-primary">
              Simulation financière pédagogique — aucun argent réel
            </p>
            <p className="text-[11px] text-ink-tertiary leading-relaxed">
              MarketSim Quant est une plateforme éducative de Paper Trading avec capital virtuel. Les données, analyses et
              signaux affichés ne constituent en aucun cas un conseil en investissement financier.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={GITHUB_ISSUES_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-rose-500/35 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 transition-colors"
            >
              <Bug className="w-3.5 h-3.5" aria-hidden="true" />
              Signaler un bug
            </a>
            <Link
              to="/support"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-subtle text-ink-secondary hover:text-ink-primary transition-colors"
            >
              Support &amp; Compte
            </Link>
            <Link
              to="/privacy"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-subtle text-ink-secondary hover:text-ink-primary transition-colors"
            >
              Confidentialité
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
};

export default DownloadAppPage;

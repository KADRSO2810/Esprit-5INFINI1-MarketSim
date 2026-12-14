import React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Bug,
  CheckCircle2,
  ExternalLink,
  LifeBuoy,
  Mail,
  ShieldCheck,
  Smartphone,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { Seo } from '../components/seo/Seo';
import { ThemeToggle } from '../components/ui/ThemeToggle';

const GITHUB_REPO = 'KADRSO2810/Esprit-5INFINI1-MarketSim';
const GITHUB_ISSUES_URL = `https://github.com/${GITHUB_REPO}/issues/new`;
const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases`;

export const SupportPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-surface-0 text-ink-primary flex flex-col">
      <Seo
        title="Support & Suppression de compte — MarketSim Quant"
        description="Assistance utilisateurs MarketSim Quant (Web, APK Android, PWA iOS), signalement de bugs et procédure publique de suppression définitive de compte et données personnelles."
        canonicalPath="/support"
      />

      <header className="sticky top-0 z-header glass-header bg-surface-0/90 border-b border-subtle">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500/20 to-violet-500/20 border border-accent flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4 text-accent" aria-hidden="true" />
            </div>
            <span className="font-display font-bold text-base sm:text-lg text-ink-primary truncate">
              MarketSim <span className="text-accent font-mono text-xs">SUPPORT</span>
            </span>
          </Link>

          <div className="flex items-center gap-2">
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

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 space-y-7">
        {/* Introduction Support */}
        <section className="workstation-panel rounded-3xl p-6 sm:p-8 border border-subtle space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-sky-500/15 border border-sky-500/35 flex items-center justify-center text-sky-400 shrink-0">
              <LifeBuoy className="w-6 h-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink-primary">
                Support &amp; Gestion de votre compte
              </h1>
              <p className="text-xs text-ink-tertiary">
                Web · Application Android (APK officiel) · PWA iOS (Safari)
              </p>
            </div>
          </div>

          <p className="text-sm text-ink-secondary leading-relaxed">
            Besoin d’aide pour installer l’APK Android, configurer la PWA sur iPhone, signaler un bug
            ou demander la suppression de votre compte ? Tous les canaux officiels et gratuits sont regroupés ici.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <a
              href={GITHUB_ISSUES_URL}
              target="_blank"
              rel="noreferrer"
              className="rounded-2xl border border-subtle bg-surface-1/80 hover:border-accent p-4 space-y-1.5 transition-colors"
            >
              <div className="flex items-center justify-between text-rose-400">
                <Bug className="w-4 h-4" aria-hidden="true" />
                <ExternalLink className="w-3.5 h-3.5 text-ink-tertiary" aria-hidden="true" />
              </div>
              <div className="text-xs font-bold text-ink-primary">Signaler un bug</div>
              <p className="text-[11px] text-ink-tertiary">
                Ouvrir un ticket public sur GitHub Issues (précisez version app et modèle de téléphone).
              </p>
            </a>

            <Link
              to="/app/reclamations"
              className="rounded-2xl border border-subtle bg-surface-1/80 hover:border-accent p-4 space-y-1.5 transition-colors"
            >
              <div className="flex items-center justify-between text-sky-400">
                <Mail className="w-4 h-4" aria-hidden="true" />
                <ExternalLink className="w-3.5 h-3.5 text-ink-tertiary" aria-hidden="true" />
              </div>
              <div className="text-xs font-bold text-ink-primary">Module Réclamations (connecté)</div>
              <p className="text-[11px] text-ink-tertiary">
                Envoyer une demande privée à l’administrateur directement depuis votre session MarketSim.
              </p>
            </Link>

            <Link
              to="/telecharger"
              className="rounded-2xl border border-subtle bg-surface-1/80 hover:border-accent p-4 space-y-1.5 transition-colors"
            >
              <div className="flex items-center justify-between text-emerald-400">
                <Smartphone className="w-4 h-4" aria-hidden="true" />
                <ExternalLink className="w-3.5 h-3.5 text-ink-tertiary" aria-hidden="true" />
              </div>
              <div className="text-xs font-bold text-ink-primary">Guide Mobile &amp; APK</div>
              <p className="text-[11px] text-ink-tertiary">
                Dernier APK signé, empreinte SHA-256, sources inconnues Android et installation PWA iOS.
              </p>
            </Link>
          </div>
        </section>

        {/* Section dédiée Suppression de compte (exigence transparence & stores) */}
        <section
          id="suppression-compte"
          className="workstation-panel rounded-3xl p-6 sm:p-8 border border-rose-500/30 space-y-5"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-400 shrink-0">
              <Trash2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-ink-primary">
                Supprimer mon compte et mes données personnelles
              </h2>
              <p className="text-xs text-ink-tertiary">
                Procédure accessible depuis l’application mobile et depuis le Web
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-surface-1/80 border border-subtle p-4 space-y-2">
              <span className="text-[11px] font-mono font-bold text-accent uppercase">
                Option 1 · Depuis l’application mobile
              </span>
              <ol className="text-xs text-ink-secondary space-y-1.5 list-decimal pl-4 leading-relaxed">
                <li>Ouvrez <strong>MarketSim Quant</strong> sur votre téléphone.</li>
                <li>Allez dans <strong>Menu → Profil &amp; Réglages Mobile</strong>.</li>
                <li>Touchez <strong>« Supprimer mon compte »</strong> et confirmez.</li>
                <li>
                  Une demande prioritaire est enregistrée côté serveur, vos données locales (Android Keystore, cache, alertes) sont effacées immédiatement et votre session est fermée.
                </li>
              </ol>
            </div>

            <div className="rounded-2xl bg-surface-1/80 border border-subtle p-4 space-y-2">
              <span className="text-[11px] font-mono font-bold text-accent uppercase">
                Option 2 · Depuis le Web (ou sans l’application)
              </span>
              <ol className="text-xs text-ink-secondary space-y-1.5 list-decimal pl-4 leading-relaxed">
                <li>
                  Connectez-vous sur le Web puis ouvrez{' '}
                  <Link to="/app/reclamations" className="text-accent hover:underline font-semibold">
                    Réclamations
                  </Link>{' '}
                  avec le sujet <strong>« Suppression définitive de compte »</strong>.
                </li>
                <li>
                  Si vous n’avez plus accès à votre compte, utilisez l’adresse d’assistance affichée sur l’écran Google OAuth
                  en indiquant votre <strong>@pseudo</strong> et l’email d’inscription.
                </li>
                <li>
                  Traitement confirmé sous <strong>30 jours maximum</strong> (généralement sous 72 h).
                </li>
              </ol>
            </div>
          </div>

          <div className="rounded-2xl bg-surface-0/80 border border-subtle p-4 space-y-2 text-xs text-ink-secondary">
            <p className="font-bold text-ink-primary flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              Ce qui est supprimé définitivement :
            </p>
            <ul className="list-disc pl-5 space-y-1 leading-relaxed">
              <li>Compte utilisateur (adresse email, pseudonyme, empreinte BCrypt, lien Google OAuth).</li>
              <li>Portefeuilles virtuels, cartes d’actifs virtuelles, positions ouvertes, ordres et historique de trades simulés.</li>
              <li>Messages privés, défis/duels 1v1, alertes, notifications, progressions Académie et tickets associés.</li>
              <li>Aucune donnée bancaire ou financière réelle n’est détenue (plateforme 100 % simulée).</li>
            </ul>
          </div>
        </section>

        {/* Questions fréquentes rapides */}
        <section className="workstation-panel rounded-2xl p-6 border border-subtle space-y-3">
          <h2 className="font-display text-lg font-bold text-ink-primary">Dépannage rapide</h2>
          <div className="space-y-2.5 text-xs text-ink-secondary leading-relaxed">
            <p>
              <strong className="text-ink-primary">• L’application met 30–60 s à répondre au premier lancement :</strong>{' '}
              le backend gratuit Render se met en veille après inactivité. Patientez quelques secondes pendant le bandeau
              « Réveil du serveur » ou touchez « Réessayer ».
            </p>
            <p>
              <strong className="text-ink-primary">• Avertissement Android à l’installation de l’APK :</strong>{' '}
              normal hors Google Play. Suivez les 4 étapes illustrées et vérifiez le SHA-256 sur{' '}
              <Link to="/telecharger" className="text-accent hover:underline font-semibold">
                /telecharger
              </Link>{' '}
              ou{' '}
              <a href={GITHUB_RELEASES_URL} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                GitHub Releases
              </a>
              .
            </p>
          </div>
        </section>

        {/* Avertissement pédagogique */}
        <section className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 flex items-start gap-3 text-xs text-ink-secondary">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong className="text-ink-primary">Avertissement pédagogique :</strong> MarketSim Quant est un simulateur
            financier éducatif utilisant uniquement de l’argent virtuel. Rien dans cette application ne constitue un conseil
            en investissement, une recommandation financière ou une incitation à investir sur les marchés réels.
          </p>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-tertiary pt-1">
          <Link to="/privacy" className="inline-flex items-center gap-1.5 text-accent hover:underline font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Consulter la Politique de Confidentialité
          </Link>
          <span className="font-mono">MarketSim Quant · PLAN ZERO (0 €)</span>
        </div>
      </main>
    </div>
  );
};

export default SupportPage;

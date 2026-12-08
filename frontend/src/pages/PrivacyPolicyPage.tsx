import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck, TrendingUp } from 'lucide-react';
import { CinematicLoginBackground } from '../components/auth';
import { ThemeToggle } from '../components/ui';
import { Seo } from '../components/seo/Seo';
import landingData from '../content/landingData.json';

export const PrivacyPolicyPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-[#070B14] py-12 px-4 sm:px-6 relative overflow-hidden">
      <Seo
        title={landingData.seo.privacy.title}
        description={landingData.seo.privacy.description}
        canonicalPath="/privacy"
      />
      <CinematicLoginBackground />
      <div className="fixed top-4 right-4 z-30">
        <ThemeToggle compact />
      </div>

      <div className="max-w-3xl mx-auto relative z-10 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500/20 to-violet-500/20 border border-sky-500/30 flex items-center justify-center">
              <TrendingUp className="w-5 h-5 text-sky-400" />
            </div>
            <div>
              <span className="text-xl font-bold text-white tracking-tight">MarketSim</span>
              <span className="ml-2 text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20">
                CONFIDENTIALITÉ
              </span>
            </div>
          </Link>

          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0D1424]/90 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:text-white transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Accueil
          </Link>
        </div>

        <div className="rounded-3xl border border-slate-700/50 bg-[#0D1424]/90 backdrop-blur-2xl p-7 sm:p-9 shadow-2xl space-y-6 text-slate-300 text-sm leading-relaxed">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
            <div className="h-11 w-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Règles de Confidentialité — MarketSim</h1>
              <p className="text-xs text-slate-400">Plateforme pédagogique de simulation de salle de marché &amp; AI Risk Terminal</p>
            </div>
          </div>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-white">1. Données collectées</h2>
            <p className="text-xs text-slate-300">
              Lors de la création de compte ou de la connexion via Google OAuth, MarketSim collecte uniquement votre adresse email, votre nom d’affichage Google et le pseudonyme unique (<code className="text-sky-300 font-mono">@pseudo</code>) que vous choisissez. Aucun accès à vos emails Gmail, fichiers Google Drive ou contacts n’est demandé.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-white">2. Utilisation des données</h2>
            <p className="text-xs text-slate-300">
              Vos données servent exclusivement à sécuriser votre session utilisateur, sauvegarder votre portefeuille de Paper Trading simulé, suivre vos certifications et récompenses de l’Académie Financière, et vous envoyer les emails officiels MarketSim (confirmation d’inscription, certificats, récompenses et réinitialisation de mot de passe).
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-white">3. Sécurité &amp; Conservation</h2>
            <p className="text-xs text-slate-300">
              Les mots de passe sont chiffrés avec BCrypt et ne sont jamais stockés en clair. Vos données ne sont jamais vendues ni partagées avec des tiers publicitaires.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-white">4. Contact &amp; Suppression</h2>
            <p className="text-xs text-slate-300">
              Pour toute demande liée à vos données personnelles ou à la suppression de votre compte, contactez l’administrateur via le module <strong>Réclamations</strong> ou l’adresse d’assistance indiquée sur l’écran de consentement Google.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};

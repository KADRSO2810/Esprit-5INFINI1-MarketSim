import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, LifeBuoy, Lock, ShieldCheck, Smartphone, Trash2, TrendingUp } from 'lucide-react';
import { CinematicLoginBackground } from '../components/auth';
import { ThemeToggle } from '../components/ui';
import { Seo } from '../components/seo/Seo';
import landingData from '../content/landingData.json';

export const PrivacyPolicyPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-[#070B14] py-12 px-4 sm:px-6 relative overflow-hidden">
      <Seo
        title={landingData.seo.privacy.title}
        description="Politique de confidentialité MarketSim Quant (Web, APK Android et PWA iOS) : données réellement collectées, chiffrement Android Keystore, biométrie locale, zéro traceur publicitaire et procédure de suppression de compte."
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

          <div className="flex items-center gap-2">
            <Link
              to="/support"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0D1424]/90 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:text-white transition"
            >
              <LifeBuoy className="w-3.5 h-3.5 text-sky-400" />
              Support
            </Link>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0D1424]/90 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:text-white transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Accueil
            </Link>
          </div>
        </div>

        <div className="rounded-3xl border border-slate-700/50 bg-[#0D1424]/90 backdrop-blur-2xl p-7 sm:p-9 shadow-2xl space-y-6 text-slate-300 text-sm leading-relaxed">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
            <div className="h-11 w-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Politique de Confidentialité — MarketSim Quant</h1>
              <p className="text-xs text-slate-400">
                Couvre l’application Web, l’application Android (APK officiel) et la PWA iOS · Mise à jour : 14 décembre 2026
              </p>
            </div>
          </div>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-white">1. Nature pédagogique du service (zéro argent réel)</h2>
            <p className="text-xs text-slate-300">
              MarketSim Quant est une <strong>plateforme éducative de simulation de trading (Paper Trading)</strong> fonctionnant exclusivement avec un capital virtuel. Aucune coordonnée bancaire, carte de paiement ou pièce d’identité n’est collectée. Les analyses, indicateurs, signaux et réponses IA ne constituent en aucun cas un conseil en investissement financier.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-white">2. Données réellement collectées</h2>
            <ul className="text-xs text-slate-300 space-y-1.5 list-disc pl-5">
              <li>
                <strong>Compte &amp; authentification</strong> : adresse email, pseudonyme unique (<code className="text-sky-300 font-mono">@pseudo</code>), nom d’affichage Google (uniquement si vous choisissez « Continuer avec Google ») et mot de passe chiffré (hachage <strong>BCrypt</strong>). Aucun accès à vos emails Gmail, fichiers Google Drive ou contacts n’est demandé.
              </li>
              <li>
                <strong>Activité de simulation</strong> : portefeuille virtuel, cartes d’actifs virtuelles, ordres simulés (Marché, Limite, SL/TP), historique de trades, stratégies backtestées, progression et certificats de l’Académie Financière, duels 1v1, messages de chat entre amis et tickets envoyés au module Réclamations.
              </li>
              <li>
                <strong>Préférences locales sur l’appareil (APK Android &amp; PWA iOS)</strong> : thème clair/sombre, liste d’alertes de prix locales, préférences de vibrations/discrétion et cache de lecture rapide (<code className="text-sky-300 font-mono">AsyncStorage</code> / cache navigateur App Shell).
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-sky-400" />
              3. Sécurité spécifique Mobile (Android &amp; PWA iOS)
            </h2>
            <ul className="text-xs text-slate-300 space-y-1.5 list-disc pl-5">
              <li>
                <strong>Stockage sécurisé</strong> : sur Android, le jeton d’authentification JWT est stocké exclusivement dans le coffre matériel chiffré <strong>Android Keystore</strong> via <code className="text-sky-300 font-mono">expo-secure-store</code>, jamais en clair.
              </li>
              <li>
                <strong>Biométrie 100 % locale</strong> : l’empreinte digitale / reconnaissance faciale sert uniquement à déverrouiller l’app ou confirmer un gros ordre simulé sur votre téléphone ; aucune donnée biométrique ne quitte jamais l’appareil.
              </li>
              <li>
                <strong>Permissions minimales</strong> : l’APK Android ne demande ni caméra, ni localisation GPS, ni contacts, ni stockage externe, ni microphone — uniquement biométrie, vibrations et notifications locales (alertes prix/SL-TP).
              </li>
              <li>
                <strong>Communications chiffrées</strong> : toutes les requêtes API et WebSockets en production transitent exclusivement en <strong>HTTPS / WSS (TLS)</strong> (<code className="text-sky-300 font-mono">usesCleartextTraffic=false</code>).
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-400" />
              4. Zéro publicité, zéro traceur &amp; sous-traitants techniques
            </h2>
            <p className="text-xs text-slate-300">
              MarketSim Quant n’intègre <strong>aucun SDK publicitaire, aucun tracker analytics tiers et ne vend jamais vos données</strong>. Les seuls prestataires techniques impliqués dans le fonctionnement du service sont l’hébergement applicatif (Render, Cloudflare Pages), la base de données chiffrée TLS (TiDB Cloud), Google OAuth (uniquement si vous vous connectez avec Google) et les fournisseurs de cotations boursières publiques (Binance, Finnhub, Yahoo Finance — sans transmission de vos données personnelles).
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-rose-400" />
              5. Conservation, droits &amp; suppression de compte
            </h2>
            <p className="text-xs text-slate-300">
              Vos données sont conservées tant que votre compte reste actif. Vous pouvez demander la <strong>suppression définitive de votre compte et de toutes les données associées</strong> à tout moment :
            </p>
            <ul className="text-xs text-slate-300 space-y-1 list-disc pl-5">
              <li>Directement dans l’application mobile : <strong>Menu → Profil &amp; Réglages → Supprimer mon compte</strong>.</li>
              <li>Depuis la page publique dédiée :{' '}
                <Link to="/support#suppression-compte" className="text-sky-400 hover:underline font-semibold">
                  /support#suppression-compte
                </Link>{' '}
                (même si vous avez désinstallé l’application).
              </li>
            </ul>
            <p className="text-xs text-slate-400 pt-1">
              Les données stockées localement sur votre smartphone (cache, jeton Keystore, alertes locales) sont effacées immédiatement à la déconnexion ou à la désinstallation de l’app.
            </p>
          </section>

          <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
            <Link
              to="/support#suppression-compte"
              className="inline-flex items-center gap-1.5 font-semibold text-sky-400 hover:underline"
            >
              <LifeBuoy className="w-3.5 h-3.5" />
              Page Support &amp; Suppression de compte
            </Link>
            <Link
              to="/telecharger"
              className="inline-flex items-center gap-1.5 font-semibold text-slate-300 hover:text-white"
            >
              <Smartphone className="w-3.5 h-3.5" />
              Télécharger l’application mobile
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, MailCheck, TrendingUp, XCircle } from 'lucide-react';
import axios from 'axios';
import { verifyEmailToken } from '../api/auth';
import { CinematicLoginBackground } from '../components/auth';
import { OrbitalSpinner, ThemeToggle } from '../components/ui';
import { Seo } from '../components/seo/Seo';

export const VerifyEmailPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('Lien de vérification invalide : jeton manquant.');
      return;
    }
    verifyEmailToken(token)
      .then((res) => {
        setStatus('success');
        setMessage(res.message);
      })
      .catch((err: unknown) => {
        setStatus('error');
        setMessage(
          axios.isAxiosError(err)
            ? err.response?.data?.message || 'Lien de confirmation invalide ou expiré.'
            : 'Impossible de vérifier votre adresse email.'
        );
      });
  }, [token]);

  return (
    <div className="min-h-screen bg-[#070B14] flex flex-col justify-center py-12 px-4 relative overflow-hidden">
      <Seo
        title="Confirmation d'adresse email — MarketSim Quant"
        description="Validation de votre adresse email MarketSim Quant."
        noIndex
      />
      <CinematicLoginBackground />
      <div className="fixed top-4 right-4 z-30">
        <ThemeToggle compact />
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md relative z-10">
        <div className="flex items-center justify-center gap-2.5 mb-5">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500/20 to-violet-500/20 border border-sky-500/30 flex items-center justify-center">
            <TrendingUp className="w-5 h-5 text-sky-400" />
          </div>
          <span className="text-xl font-bold text-white tracking-tight">MarketSim Mailer</span>
        </div>

        <div className="workstation-panel-elevated rounded-2xl p-8 backdrop-blur-2xl bg-[#0D1424]/88 border border-slate-700/45 shadow-2xl text-center space-y-5">
          {status === 'loading' && (
            <>
              <div className="flex justify-center">
                <OrbitalSpinner size="md" />
              </div>
              <h1 className="text-base font-bold text-white">Vérification de votre adresse email...</h1>
            </>
          )}

          {status === 'success' && (
            <>
              <div className="h-14 w-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                <MailCheck className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-lg font-bold text-white flex items-center justify-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                  Email confirmé !
                </h1>
                <p className="text-xs text-slate-300 leading-relaxed">{message}</p>
              </div>
              <Link
                to="/app"
                className="w-full py-2.5 px-4 rounded-xl btn-primary-cyan text-slate-950 font-bold text-xs inline-flex items-center justify-center gap-2"
              >
                Accéder à ma Salle de Marché <ArrowRight className="w-4 h-4" />
              </Link>
            </>
          )}

          {status === 'error' && (
            <>
              <div className="h-14 w-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center text-rose-400">
                <XCircle className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-lg font-bold text-white">Confirmation impossible</h1>
                <p className="text-xs text-slate-300 leading-relaxed">{message}</p>
              </div>
              <Link
                to="/login"
                className="w-full py-2.5 px-4 rounded-xl border border-slate-700 text-xs font-bold text-white hover:bg-slate-800 inline-flex items-center justify-center gap-2"
              >
                Retour à la connexion <ArrowRight className="w-4 h-4" />
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

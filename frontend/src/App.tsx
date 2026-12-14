import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { GlobalTransitionProvider, QuantOrbitalLoader } from './components/motion';
import { ToastProvider } from './components/ui/ToastContext';
import { AuthTransitionProvider } from './components/auth';
import { ProtectedRoute } from './components/ProtectedRoute';
import { IosPwaInstallBanner } from './components/pwa/IosPwaInstallBanner';
import { MobileAppPromoWidget } from './components/pwa/MobileAppPromoWidget';

// Code-splitting par route (réduit drastiquement le chunk initial < 500 Ko gzip)
const LandingPage = lazy(() =>
  import('./pages/LandingPage').then((m) => ({ default: m.LandingPage }))
);
const Login = lazy(() => import('./pages/Login').then((m) => ({ default: m.Login })));
const Register = lazy(() => import('./pages/Register').then((m) => ({ default: m.Register })));
const ForgotPasswordPage = lazy(() =>
  import('./pages/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage }))
);
const ResetPasswordPage = lazy(() =>
  import('./pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage }))
);
const VerifyEmailPage = lazy(() =>
  import('./pages/VerifyEmailPage').then((m) => ({ default: m.VerifyEmailPage }))
);
const MobileGoogleAuthPage = lazy(() =>
  import('./pages/MobileGoogleAuthPage').then((m) => ({ default: m.MobileGoogleAuthPage }))
);
const PrivacyPolicyPage = lazy(() =>
  import('./pages/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage }))
);
const DownloadAppPage = lazy(() =>
  import('./pages/DownloadAppPage').then((m) => ({ default: m.DownloadAppPage }))
);
const SupportPage = lazy(() =>
  import('./pages/SupportPage').then((m) => ({ default: m.SupportPage }))
);
const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const WalletPage = lazy(() => import('./pages/WalletPage').then((m) => ({ default: m.WalletPage })));
const Backtesting = lazy(() => import('./pages/Backtesting').then((m) => ({ default: m.Backtesting })));
const StressTesting = lazy(() =>
  import('./pages/StressTesting').then((m) => ({ default: m.StressTesting }))
);
const NewsSentimentPage = lazy(() =>
  import('./pages/NewsSentimentPage').then((m) => ({ default: m.NewsSentimentPage }))
);
const DailyNewspaperPage = lazy(() =>
  import('./pages/DailyNewspaperPage').then((m) => ({ default: m.DailyNewspaperPage }))
);
const StrategyLab = lazy(() => import('./pages/StrategyLab').then((m) => ({ default: m.StrategyLab })));
const FundamentalAnalysisPage = lazy(() =>
  import('./pages/FundamentalAnalysisPage').then((m) => ({ default: m.FundamentalAnalysisPage }))
);
const MultiAssetHubPage = lazy(() =>
  import('./pages/MultiAssetHubPage').then((m) => ({ default: m.MultiAssetHubPage }))
);
const ActuarialPage = lazy(() =>
  import('./pages/ActuarialPage').then((m) => ({ default: m.ActuarialPage }))
);
const AcademyPage = lazy(() => import('./pages/AcademyPage').then((m) => ({ default: m.AcademyPage })));
const FlashCrashArenaPage = lazy(() =>
  import('./pages/FlashCrashArenaPage').then((m) => ({ default: m.FlashCrashArenaPage }))
);
const DuelArenaPage = lazy(() =>
  import('./pages/DuelArenaPage').then((m) => ({ default: m.DuelArenaPage }))
);
const ExpertSignalsPage = lazy(() =>
  import('./pages/ExpertSignalsPage').then((m) => ({ default: m.ExpertSignalsPage }))
);
const PortfolioStructurerPage = lazy(() =>
  import('./pages/PortfolioStructurerPage').then((m) => ({ default: m.PortfolioStructurerPage }))
);
const MessagingPage = lazy(() =>
  import('./pages/MessagingPage').then((m) => ({ default: m.MessagingPage }))
);
const ReclamationsPage = lazy(() =>
  import('./pages/ReclamationsPage').then((m) => ({ default: m.ReclamationsPage }))
);
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));

const RouteFallback: React.FC = () => (
  <div className="min-h-screen bg-surface-0 flex items-center justify-center p-6">
    <QuantOrbitalLoader size="md" title="Chargement du module…" />
  </div>
);

export const App: React.FC = () => {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <BrowserRouter>
          <ToastProvider>
            <AuthProvider>
              <GlobalTransitionProvider>
                <AuthTransitionProvider>
                  <Suspense fallback={<RouteFallback />}>
                    <Routes>
                      {/* Routes publiques */}
                      <Route path="/login" element={<Login />} />
                      <Route path="/register" element={<Register />} />
                      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                      <Route path="/reset-password" element={<ResetPasswordPage />} />
                      <Route path="/verify-email" element={<VerifyEmailPage />} />
                      <Route path="/mobile-google-auth" element={<MobileGoogleAuthPage />} />
                      <Route path="/telecharger" element={<DownloadAppPage />} />
                      <Route path="/support" element={<SupportPage />} />
                      <Route path="/privacy" element={<PrivacyPolicyPage />} />

                      {/* Routes protégées */}
                      <Route
                        path="/app"
                        element={
                          <ProtectedRoute>
                            <Dashboard />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/app/wallet"
                        element={
                          <ProtectedRoute>
                            <WalletPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/app/markets"
                        element={
                          <ProtectedRoute>
                            <MultiAssetHubPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/app/signals"
                        element={
                          <ProtectedRoute>
                            <ExpertSignalsPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/app/news"
                        element={
                          <ProtectedRoute>
                            <NewsSentimentPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/app/journal"
                        element={
                          <ProtectedRoute>
                            <DailyNewspaperPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/app/strategies"
                        element={
                          <ProtectedRoute>
                            <StrategyLab />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/app/backtesting"
                        element={
                          <ProtectedRoute>
                            <Backtesting />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/app/structurer"
                        element={
                          <ProtectedRoute>
                            <PortfolioStructurerPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/app/stress-testing"
                        element={
                          <ProtectedRoute>
                            <StressTesting />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/app/fundamentals"
                        element={
                          <ProtectedRoute>
                            <FundamentalAnalysisPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/app/actuary"
                        element={
                          <ProtectedRoute>
                            <ActuarialPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/app/academy"
                        element={
                          <ProtectedRoute>
                            <AcademyPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/app/arena"
                        element={
                          <ProtectedRoute>
                            <FlashCrashArenaPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/app/duels"
                        element={
                          <ProtectedRoute>
                            <DuelArenaPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/app/duels/join"
                        element={
                          <ProtectedRoute>
                            <DuelArenaPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/app/messages"
                        element={
                          <ProtectedRoute>
                            <MessagingPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/app/reclamations"
                        element={
                          <ProtectedRoute>
                            <ReclamationsPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/app/admin"
                        element={
                          <ProtectedRoute requiredRole="ADMIN">
                            <AdminPage />
                          </ProtectedRoute>
                        }
                      />

                      {/* Page d'accueil publique SEO (hors ProtectedRoute) */}
                      <Route path="/" element={<LandingPage />} />
                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                  </Suspense>
                  <IosPwaInstallBanner />
                  <MobileAppPromoWidget placement="landing" />
                </AuthTransitionProvider>
              </GlobalTransitionProvider>
            </AuthProvider>
          </ToastProvider>
        </BrowserRouter>
      </ThemeProvider>
    </MotionConfig>
  );
};

export default App;

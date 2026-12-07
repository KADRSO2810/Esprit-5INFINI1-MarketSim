import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { GlobalTransitionProvider, ToastProvider } from './components/ui';
import { AuthTransitionProvider } from './components/auth';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Login } from './pages/Login';
import { Register } from './pages/Register';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage';
import { Dashboard } from './pages/Dashboard';
import { WalletPage } from './pages/WalletPage';
import { Backtesting } from './pages/Backtesting';
import { StressTesting } from './pages/StressTesting';
import { NewsSentimentPage } from './pages/NewsSentimentPage';
import { DailyNewspaperPage } from './pages/DailyNewspaperPage';
import { StrategyLab } from './pages/StrategyLab';
import { FundamentalAnalysisPage } from './pages/FundamentalAnalysisPage';
import { MultiAssetHubPage } from './pages/MultiAssetHubPage';
import { ActuarialPage } from './pages/ActuarialPage';
import { AcademyPage } from './pages/AcademyPage';
import { FlashCrashArenaPage } from './pages/FlashCrashArenaPage';
import { DuelArenaPage } from './pages/DuelArenaPage';
import { ExpertSignalsPage } from './pages/ExpertSignalsPage';
import { PortfolioStructurerPage } from './pages/PortfolioStructurerPage';
import { MessagingPage } from './pages/MessagingPage';
import { ReclamationsPage } from './pages/ReclamationsPage';
import { AdminPage } from './pages/AdminPage';

export const App: React.FC = () => {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <BrowserRouter>
          <ToastProvider>
          <AuthProvider>
          <GlobalTransitionProvider>
          <AuthTransitionProvider>
        <Routes>
          {/* Routes publiques */}
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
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

          {/* Redirection racine vers /app */}
          <Route path="/" element={<Navigate to="/app" replace />} />
          <Route path="*" element={<Navigate to="/app" replace />} />
        </Routes>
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

# MarketSim Quant — Application Mobile Android & iOS (Expo / React Native)

Application mobile native **Quantum Glass**, connectée directement à votre API live (`https://marketsim-api.onrender.com`) et à la même base TiDB Cloud que le site web (`https://marketsim-2jp.pages.dev`).

## Fonctionnalités mobiles incluses
- **Marchés Live (WebSocket STOMP + Fallback cache hors-ligne)** : Actions US & Crypto 24/7, sparklines, favoris synchronisés, bandeau intelligent de réveil Render Free.
- **Trading Rapide 1-Tap (`Trader`)** : graphique tactile **Chandeliers OHLC / Courbe** avec scrub au doigt, ordres **Market & Limit**, boutons d'allocation `10% / 25% / 50% / MAX`, **Stop-Loss / Take-Profit**, vérification **Pre-Trade Risk**, carnet d'ordres live et vibrations **Haptiques**.
- **Portefeuille & Risque** : Equity, Cash, PnL latent/réalisé, VaR 95 % / Drawdown, modification rapide SL/TP, annulation des ordres limites et historique des trades.
- **Signaux IA Experts & Actualités Sentiment** : scan IA, top picks et copie en 1 clic dans le ticket Trader (Symbole + Sens + SL + TP1), actualités financières avec score de sentiment et tokens XAI.
- **Sécurité & Natif Android** : JWT chiffré dans **Android Keystore (`expo-secure-store`)**, verrouillage **Empreinte digitale / Face ID (`expo-local-authentication`)**, **Alertes de Prix Push locales (`expo-notifications`)**, et expulsion temps réel **Kick / Ban Admin**.

---

## 1. Tester immédiatement sur votre téléphone Android (30 secondes)

1. Installez **Expo Go** gratuitement depuis le Google Play Store sur votre téléphone Android.
2. Sur votre PC, ouvrez PowerShell dans le dossier `mobile/` et lancez :
   ```powershell
   cd mobile
   npx expo start
   ```
   *(Si votre PC et votre téléphone ne sont pas sur le même réseau Wi-Fi, utilisez `npx expo start --tunnel`.)*
3. Scannez le **QR Code** affiché dans le terminal avec **Expo Go** : l'application se lance immédiatement et se connecte à votre backend live Render !

---

## 2. Générer et déployer un vrai fichier `.apk` Android gratuitement (Cloud EAS — sans Android Studio)

Expo **EAS Build** offre un quota gratuit mensuel permettant de compiler votre `.apk` Android directement dans le cloud :

1. Créez un compte gratuit sur [expo.dev](https://expo.dev).
2. Dans PowerShell (`mobile/`) :
   ```powershell
   npm install -g eas-cli
   eas login
   eas build:configure
   eas build -p android --profile preview
   ```
3. À la fin du build (~5-10 min dans le cloud), Expo vous donne un **lien + QR Code de téléchargement `.apk`** : scannez-le depuis votre téléphone Android pour installer l'application officielle **MarketSim Quant** (et la partager à votre jury ou vos amis) !

### Déploiement ultérieur sur Google Play Store
Lorsque vous serez prêt pour le Google Play Store, lancez simplement :
```powershell
eas build -p android --profile production
```
Cela générera le fichier `.aab` (Android App Bundle) signé automatiquement par EAS.

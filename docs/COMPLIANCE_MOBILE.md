# Confiance, Transparence & Conformité Mobile — MarketSim Quant (PLAN ZERO)

> **Dernière mise à jour** : 14 décembre 2026  
> **Application** : `MarketSim Quant` · Package ID : `com.marketsimulator.quant`  
> **Pages publiques** :
> - Téléchargement : `https://marketsim-2jp.pages.dev/telecharger`
> - Politique de confidentialité : `https://marketsim-2jp.pages.dev/privacy`
> - Support & Suppression de compte : `https://marketsim-2jp.pages.dev/support#suppression-compte`

---

## 1. Fiche descriptive — Français (FR)

- **Nom** : MarketSim Quant — Simulateur de Trading
- **Description courte (≤ 80 car.)** :
  `Simulateur de trading pédagogique : 100 000 $ virtuels, marchés live et IA.`
- **Description complète** :
  Entraînez-vous aux marchés financiers sans risquer un centime réel avec **MarketSim Quant**, une salle de marché pédagogique 100 % gratuite et sans publicité.
  - **Capital virtuel de 100 000 $** : passez des ordres au marché ou limites avec Stop-Loss / Take-Profit sur actions US, cryptomonnaies 24/7, Forex, matières premières et obligations.
  - **Analyses & Intelligence Artificielle** : graphiques interactifs, backtesting quantitatif, sentiment d'actualités FinBERT, journal financier quotidien illustré et copilote IA.
  - **Apprentissage & Social** : Académie Financière avec quiz et certificats, duels 1v1 et messagerie temps réel synchronisée entre Web et Mobile.
  - **Confort & sécurité mobile** : thème sombre/clair, déverrouillage biométrique local, alertes de prix, mode discrétion (secouer pour masquer les soldes) et jeton chiffré dans Android Keystore.

  *Avertissement : MarketSim Quant est un simulateur éducatif à argent virtuel uniquement. Aucun contenu affiché ne constitue un conseil en investissement financier.*

---

## 2. Store / Listing Sheet — English (EN)

- **Name**: MarketSim Quant — Paper Trading Simulator
- **Short description (≤ 80 chars)**:
  `Educational paper trading simulator: $100k virtual cash, live feeds & AI.`
- **Full description**:
  Practice financial markets with zero real-money risk using **MarketSim Quant**, a 100% free, ad-free educational trading desk.
  - **$100,000 virtual portfolio**: place Market and Limit orders with Stop-Loss / Take-Profit across US equities, 24/7 crypto, Forex, commodities, and bonds.
  - **Quant & AI tools**: interactive charts, strategy backtesting, FinBERT news sentiment, illustrated daily financial broadsheet, and AI assistant.
  - **Learn & compete**: Finance Academy with quizzes & certificates, 1v1 trading duels, and live Web ↔ Mobile friend chat.
  - **Mobile-first security**: Dark & Light themes, on-device biometric lock, local price alerts, shake-to-hide privacy mode, and JWT stored in Android Keystore.

  *Disclaimer: MarketSim Quant is an educational simulator using virtual currency only. Nothing in this app constitutes financial or investment advice.*

---

## 3. Tableau de transparence des données (aligné sur le code réel)

| Catégorie de données | Collectée ? | Finalité exacte | Chiffrée en transit | Partagée avec des tiers pub/analytics | Supprimable par l'utilisateur |
|---|---|---|---|---|---|
| **Adresse email** | Oui | Authentification, récupération de mot de passe, emails de bienvenue/certificats | Oui (HTTPS/TLS) | **Non** | Oui (`/support#suppression-compte` & in-app) |
| **Pseudonyme (`@pseudo`) & nom Google** | Oui | Affichage du profil, duels, messagerie | Oui (HTTPS/TLS) | **Non** | Oui |
| **Mot de passe** | Oui (si inscription email) | Authentification (haché **BCrypt**, jamais en clair) | Oui (HTTPS/TLS) | **Non** | Oui |
| **Activité de simulation (ordres, trades, portefeuille virtuel, quiz)** | Oui | Fonctionnement du simulateur pédagogique | Oui (HTTPS/TLS) | **Non** | Oui |
| **Messages & réclamations** | Oui (si utilisés) | Chat amis temps réel & support | Oui (HTTPS/WSS) | **Non** | Oui |
| **Données biométriques (empreinte / Face ID)** | **Non** (100 % local OS) | Déverrouillage local / confirmation gros ordres simulés | N/A (ne quitte jamais l'appareil) | **Non** | Désactivable dans Profil |
| **Coordonnées bancaires / paiements réels** | **Non** | Non utilisé (service 100 % gratuit, argent virtuel) | N/A | **Non** | N/A |
| **Localisation GPS, Contacts, Caméra, Photos, Micro** | **Non** | Aucune permission demandée dans l'APK release | N/A | **Non** | N/A |
| **Identifiant publicitaire / Analytics tiers** | **Non** | Zéro SDK publicitaire, zéro tracker tiers | N/A | **Non** | N/A |

---

## 4. Permissions Android déclarées dans l'APK Release

| Permission | Statut APK Release | Justification |
|---|---|---|
| `INTERNET` | Conservée | Connexion HTTPS/WSS à `marketsim-api.onrender.com` et vérification GitHub Releases |
| `USE_BIOMETRIC` / `USE_FINGERPRINT` | Conservée | Verrouillage biométrique optionnel et confirmation d'ordres simulés ≥ $5 000 |
| `VIBRATE` | Conservée | Retour haptique tactile (désactivable dans Profil) |
| `POST_NOTIFICATIONS` | Conservée | Alertes de prix locales et déclenchements SL/TP (Android 13+) |
| `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `SYSTEM_ALERT_WINDOW`, `RECORD_AUDIO` | **Supprimées** (`blockedPermissions`) | Permissions héritées du template React Native inutiles en production |

---

## 5. Spécification de l'endpoint backend optionnel de suppression immédiate

Lors de notre audit du backend Spring Boot, aucun endpoint `DELETE /api/users/me` n'existe encore. Actuellement, le bouton **Supprimer mon compte** dans l'app mobile enregistre une demande prioritaire tracée (`POST /api/reclamations`, catégorie `AUTRE`, priorité `HIGH`), purge `AsyncStorage` et le jeton `Android Keystore`, puis déconnecte l'utilisateur.

Si vous souhaitez automatiser la suppression immédiate en base de données côté backend (sans intervention manuelle admin), voici la spécification exacte à implémenter dans le backend :

```http
DELETE /api/users/me
Authorization: Bearer <JWT>
Content-Type: application/json

{
  "confirmation": "SUPPRIMER"
}
```

- **Sécurité** : authentification JWT obligatoire (extraire `userId` uniquement du `SecurityContext`, jamais du corps de requête) ; rejeter avec `400 Bad Request` si `confirmation != "SUPPRIMER"` et `403 Forbidden` pour un compte `ADMIN` unique afin d'éviter le verrouillage de la plateforme.
- **Effet `@Transactional`** : supprimer en cascade (ou anonymiser si contrainte FK) : `positions`, `trades`, `limit_orders`, `wallet_asset_cards`, `portfolios`, `reclamations`, `chat_messages`, `duels`, `learning_progress`, `mail_outbox`, puis l'entité `users`.
- **Réponse attendue** : `200 OK` `{ "status": "DELETED", "message": "Compte et données personnelles supprimés définitivement." }` (ou `204 No Content`).
- **Action mobile après ajout** : remplacer l'appel `submitReclamation(...)` dans `mobile/src/screens/ProfileScreen.tsx` par `apiClient.delete('/api/users/me', { data: { confirmation: 'SUPPRIMER' } })`.

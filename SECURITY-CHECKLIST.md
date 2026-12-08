# Checklist Sécurité Production — MarketSim Quant

Ce document recense les contrôles de sécurité obligatoires avant et après la mise en production de **MarketSim Quant** sur l’architecture gratuite (Cloudflare Pages + Render Free + Hugging Face Spaces + TiDB Cloud Serverless).

---

## 1. Rotation obligatoire des secrets avant mise en ligne

> **Règle absolue :** tout secret ayant déjà existé dans un fichier versionné, un historique Git local, un log ou une fenêtre de conversation/chat doit être considéré comme **exposé** et **régénéré** avant le déploiement final.

Régénérez localement et collez **directement** dans les tableaux de bord cloud (jamais dans un fichier committé ni dans un chat) :

- [ ] **`FINNHUB_API_KEY` & `FINNHUB_WEBHOOK_SECRET`** : régénérés depuis le tableau de bord Finnhub → collés uniquement dans Render.
- [ ] **`JWT_SECRET`** : nouveau secret aléatoire d’au moins **32 octets** (64 caractères hex) → collé uniquement dans Render.
- [ ] **`AI_SERVICE_TOKEN`** : nouveau jeton aléatoire d’au moins **24 octets** (48 caractères hex) → collé de façon identique dans **Render** et **Hugging Face Spaces (Secrets)**.
- [ ] **`DB_PASSWORD`** : généré dans TiDB Cloud Console → collé uniquement dans Render.
- [ ] **`ADMIN_PASSWORD`** : mot de passe unique de **16+ caractères** (majuscules, minuscules, chiffres, symboles) → utilisé uniquement au 1er démarrage puis supprimé de Render.
- [ ] **`MAIL_PASSWORD`** *(si SMTP activé)* : mot de passe d’application dédié (jamais le mot de passe principal du compte email).
- [ ] **Historique Git (si le dépôt devient public)** : vérifier qu’aucune ancienne clé Finnhub ni aucun ancien secret JWT n’apparaît dans `git log -p` avant de passer le dépôt en *Public* (si besoin, réécrire l’historique avec `git filter-repo` ou créer un dépôt public propre).

Commandes de génération locale sûres (sans affichage partagé) :

```powershell
# PowerShell — JWT_SECRET (64 hex = 256 bits)
-join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Max 256) })

# PowerShell — AI_SERVICE_TOKEN (48 hex = 192 bits)
-join ((1..24) | ForEach-Object { '{0:x2}' -f (Get-Random -Max 256) })
```

```bash
# OpenSSL (Linux / macOS / Git Bash)
openssl rand -hex 32   # JWT_SECRET
openssl rand -hex 24   # AI_SERVICE_TOKEN
```

---

## 2. Garde-fous de sécurité déjà intégrés au code

Ces mécanismes sont actifs automatiquement dès que `SPRING_PROFILES_ACTIVE=prod` :

| Couche | Protection en place | Référence |
| :--- | :--- | :--- |
| **Fail-fast Spring Boot** | `ProductionSecurityGuard` empêche le démarrage en `prod` si `JWT_SECRET` < 32 octets ou valeur dev, si `CORS_ALLOWED_ORIGINS` est vide ou `*`, si `GOOGLE_DEV_FALLBACK_ENABLED=true`, ou si `ADMIN_BOOTSTRAP_ENABLED=true` avec un mot de passe faible ou par défaut. | `backend/src/main/java/com/marketsimulator/security/ProductionSecurityGuard.java` |
| **Swagger / OpenAPI** | Désactivé en production (`springdoc.api-docs.enabled=false`, `springdoc.swagger-ui.enabled=false`) et protégé par `hasRole("ADMIN")`. | `application-prod.yml`, `SecurityConfig.java` |
| **CORS & WebSocket** | Liste blanche stricte d’origines (`CORS_ALLOWED_ORIGINS`), patterns locaux/LAN désactivés (`allow-local-patterns: false`), aucun wildcard `*`. | `SecurityConfig.java`, `WebSocketConfig.java` |
| **Base de données TLS** | Connexion TiDB chiffrée avec vérification complète du certificat (`sslMode=verify-full`), `show-sql: false`, `ddl-auto: validate`, `open-in-view: false`. | `application-prod.yml` |
| **Inter-services IA** | En-tête `X-Internal-Token` envoyé par `AiServiceClient` et vérifié en temps constant (`hmac.compare_digest`) sur `/train`, `/predict`, `/explain`, `/sentiment/analyze`. | `AiServiceClient.java`, `ai-service/main.py` |
| **Conteneurs non-root** | Backend Java (`spring` UID non-root) et Service IA Python (`user` UID `1000` imposé par HF Spaces) s’exécutent sans privilèges root. | `backend/Dockerfile`, `ai-service/Dockerfile` |
| **En-têtes HTTP Frontend** | HSTS (`max-age=31536000; includeSubDomains`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` et `Content-Security-Policy` stricte. | `frontend/public/_headers` |
| **Google OAuth** | Le fallback de développement Google est désactivé côté backend (`false`) et côté frontend en cas d’erreur réseau. | `application-prod.yml`, `GoogleAuthButton.tsx` |

---

## 3. Cycle de vie du compte Administrateur

- [ ] **Initialisation unique** : au tout premier déploiement sur une base TiDB vide, activer temporairement `ADMIN_BOOTSTRAP_ENABLED=true` avec `ADMIN_EMAIL` et un `ADMIN_PASSWORD` fort (≥ 16 caractères).
- [ ] **Verrouillage immédiat** : dès que la connexion admin fonctionne sur `/app/admin`, repasser `ADMIN_BOOTSTRAP_ENABLED=false` et **retirer `ADMIN_PASSWORD`** des variables d’environnement Render, puis redéployer.
- [ ] **Séparation des comptes** : ne jamais utiliser le compte administrateur pour des démonstrations courantes de trading ; créer un compte trader standard séparé.
- [ ] **Changement de mot de passe** : utiliser exclusivement l’endpoint authentifié `POST /api/auth/change-password`.

---

## 4. Rotation des clés (JWT & jeton inter-services)

### Rotation de `JWT_SECRET`
- **Fréquence recommandée** : tous les 90 jours, ou immédiatement en cas de suspicion de compromission.
- **Procédure** : générer une nouvelle valeur 64 hex → mettre à jour `JWT_SECRET` dans Render → redémarrer le service.
- **Effet attendu** : tous les jetons JWT précédemment émis deviennent immédiatement invalides et les utilisateurs doivent se reconnecter (comportement stateless normal).

### Rotation de `AI_SERVICE_TOKEN`
- **Fréquence recommandée** : tous les 90 jours, ou en cas d’exposition.
- **Procédure** : générer une nouvelle valeur 48 hex → mettre à jour le Secret dans **Hugging Face Spaces**, attendre le redémarrage → mettre à jour `AI_SERVICE_TOKEN` dans **Render**. *(Une coupure de quelques secondes des appels IA est normale pendant la bascule.)*

---

## 5. Sauvegardes & récupération (TiDB Cloud Serverless)

Le plan TiDB Cloud Serverless gratuit ne garantit pas de sauvegarde point-in-time longue durée. Mettez en place une sauvegarde manuelle périodique :

- [ ] **Export régulier** : depuis la console TiDB Cloud (**Backup / Export**) ou via `mysqldump` avec TLS :
  ```bash
  mysqldump \
    --host=gateway01.eu-central-1.prod.aws.tidbcloud.com \
    --port=4000 \
    --user="2xxxxxxxxxxxx.root" \
    --password \
    --ssl-mode=VERIFY_IDENTITY \
    --single-transaction \
    marketsim > marketsim_backup_$(date +%F).sql
  ```
- [ ] **Stockage sûr** : ne **jamais** committer un dump SQL dans Git (contient les emails et hashes BCrypt). Conserver les exports hors dépôt, dans un dossier chiffré local.
- [ ] **Test de restauration** : valider périodiquement l’import d’un dump dans une base locale de test.

---

## 6. Inventaire de la surface publique exposée

### Frontend (Cloudflare Pages — `https://marketsim.pages.dev`)
- **Routes publiques indexables (`index, follow`)** : `/`, `/privacy`, `/login`, `/register`.
- **Routes utilitaires publiques non indexées (`noindex, nofollow`)** : `/forgot-password`, `/reset-password`, `/verify-email`.
- **Routes privées (`ProtectedRoute` + `noindex, nofollow` + `Disallow: /app/` dans `robots.txt`)** : `/app`, `/app/*`, `/app/admin`.
- **Aucun secret** n’est embarqué dans le bundle Vite (seules les variables publiques `VITE_API_URL`, `VITE_WS_URL`, `VITE_SITE_URL`, `VITE_GOOGLE_CLIENT_ID` sont injectées au build).

### Backend (Render Free — `https://marketsim-api.onrender.com`)
- **Public (`permitAll`)** :
  - `GET /api/health` (statut applicatif léger, zéro requête DB, zéro secret exposé)
  - `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/google`, `GET /api/auth/google-config`, `GET /api/auth/check-pseudo`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `GET /api/auth/verify-email`
  - `GET` lecture seule marché/arènes/duels/défis : `/api/market/last-quotes`, `/api/market/quotes`, `/api/orders/orderbook`, `/api/arena/bosses/**`, `/api/arena/presets/**`, `/api/arena/assets/**`, `/api/arena/leaderboard`, `/api/duels/scenarios/**`, `/api/duels/invite/**`, `/api/duels/leaderboard`, `/api/challenges/active`, `/api/challenges/{id}`, `/api/challenges/{id}/leaderboard`
  - Handshake WebSocket `/ws/**` (restreint aux origines `CORS_ALLOWED_ORIGINS`, sans `*`)
- **Authentifié JWT requis** : `/api/me`, `/api/auth/change-password`, `/api/auth/resend-verification`, `/api/market/watchlist/**`, portefeuille, ordres, backtesting, stress testing, actuariat, messagerie, réclamations, académie et tout autre endpoint (`anyRequest().authenticated()`).
- **Rôle `ADMIN` requis** : `/api/admin/**`, `/api/challenges/admin/**`.
- **Désactivé en production** : `/swagger-ui/**`, `/swagger-ui.html`, `/v3/api-docs/**`.

### Microservice IA (Hugging Face Spaces — `https://<user>-marketsim-ai.hf.space`)
- **Public** : `GET /` et `GET /health` (uniquement état de disponibilité pour Hugging Face Spaces, sans données utilisateur).
- **Protégé par `X-Internal-Token` (`hmac.compare_digest`)** : `POST /train`, `POST /predict`, `POST /explain`, `POST /sentiment/analyze` (retournent `401 Unauthorized` sans jeton valide).

---

## 7. Validation finale pré-ouverture publique

- [ ] `.env` et `.env.local` absents de `git status` / `git ls-files` (seuls `.env.example`, `.env.production.example` et `frontend/.env.example` sont suivis, avec 100 % de valeurs factices).
- [ ] Aucun secret réel détecté dans le dépôt (`JWT_SECRET`, `FINNHUB_API_KEY`, `DB_PASSWORD`, `ADMIN_PASSWORD`, `AI_SERVICE_TOKEN`).
- [ ] `SPRING_PROFILES_ACTIVE=prod` confirmé dans les logs Render (`ProductionSecurityGuard` validé).
- [ ] `ADMIN_BOOTSTRAP_ENABLED=false` et `ADMIN_PASSWORD` supprimé après la création initiale du compte admin.
- [ ] `GOOGLE_DEV_FALLBACK_ENABLED=false` confirmé.
- [ ] `CORS_ALLOWED_ORIGINS` ne contient ni `*` ni `localhost`.
- [ ] `GET /swagger-ui.html` sur Render retourne `401` ou `404`.
- [ ] `POST /predict` sur Hugging Face Spaces sans `X-Internal-Token` retourne `401`.
- [ ] En-têtes `HSTS`, `CSP`, `X-Frame-Options` et `X-Content-Type-Options` confirmés sur `https://marketsim.pages.dev/`.
- [ ] Avertissement pédagogique visible en pied de page (aucun argent réel, pas de conseil financier).

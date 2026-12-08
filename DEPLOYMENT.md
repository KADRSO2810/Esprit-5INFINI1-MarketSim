# Guide de Déploiement Gratuit & Indexation SEO — MarketSim Quant

Ce guide détaille la mise en ligne **100 % gratuite et sans carte bancaire (Choix A)** de **MarketSim Quant** (Frontend React/Vite, Backend Spring Boot Java 22, Service IA FastAPI, Base MariaDB/MySQL TiDB Cloud Serverless) ainsi que l’indexation dans **Google** et **Bing**.

---

## 1. Architecture cible (0 € / sans carte bancaire)

```text
[Navigateur / Googlebot]
       │ HTTPS (HTML prérendu + SPA React/Vite + _headers CSP)
       ▼
[Cloudflare Pages]  ── https://marketsim.pages.dev
       │
       ├── REST HTTPS + WebSocket WSS (STOMP)
       │        ▼
       │   [Render Free Web Service (Docker)]  ── https://marketsim-api.onrender.com
       │        │   (Spring Boot 3.3 / Java 22 / 512 Mo RAM / profil prod)
       │        │
       │        ├── JDBC TLS (port 4000, sslMode=verify-full)
       │        │        ▼
       │        │   [TiDB Cloud Serverless] (5 GiB gratuit, compatible MariaDB/MySQL)
       │        │
       │        └── HTTPS + en-tête X-Internal-Token
       │                 ▼
       │            [Hugging Face Spaces (Docker)]  ── https://<user>-marketsim-ai.hf.space
       │                 (FastAPI / FinBERT / XGBoost / SHAP, port 7860, 16 Go RAM)
       │
       └── Ping anti-sommeil (toutes les 10 min sur GET /api/health)
                ▲
           [UptimeRobot ou cron-job.org (gratuit)]
```

---

## 2. Comptes gratuits à créer avant de commencer

Tous ces services proposent un niveau gratuit **sans carte bancaire** :

1. **GitHub** — hébergement du code source et CI (`.github/workflows/ci.yml`).
2. **TiDB Cloud** (`tidbcloud.com`) — base de données SQL Serverless (5 GiB gratuits).
3. **Hugging Face** (`huggingface.co`) — hébergement Docker du service IA (`ai-service/`).
4. **Render** (`render.com`) — hébergement Docker du backend Spring Boot (`backend/`).
5. **Cloudflare** (`dash.cloudflare.com`) — hébergement Cloudflare Pages du frontend (`frontend/`).
6. **Finnhub** (`finnhub.io`) — clé API marché gratuite (données actions US & news).
7. **UptimeRobot** (`uptimerobot.com`) ou **cron-job.org** — ping HTTP gratuit sur `/api/health`.
8. *(Optionnel)* **Google Cloud Console** (`console.cloud.google.com`) — uniquement si vous activez la connexion Google OAuth.
9. *(Optionnel)* **Brevo** (`brevo.com`) ou **Gmail (Mot de passe d’application)** — uniquement si vous activez l’envoi d’emails réels (`MAIL_ENABLED=true`).

> **Hygiène des secrets :** générez vos secrets **localement** dans votre terminal et collez-les **directement** dans les tableaux de bord cloud (jamais dans le dépôt Git, jamais dans un chat).
> - PowerShell (64 caractères hex pour `JWT_SECRET`) :
>   ```powershell
>   -join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Max 256) })
>   ```
> - PowerShell (48 caractères hex pour `AI_SERVICE_TOKEN`) :
>   ```powershell
>   -join ((1..24) | ForEach-Object { '{0:x2}' -f (Get-Random -Max 256) })
>   ```
> - Ou avec OpenSSL : `openssl rand -hex 32` (`JWT_SECRET`) et `openssl rand -hex 24` (`AI_SERVICE_TOKEN`).

---

## 3. Ordre exact de déploiement (étape par étape)

Respectez l’ordre **Base de données → Service IA → Backend → Frontend → Domaine / OAuth → Ping**.

### Étape 1 — Base de données (TiDB Cloud Serverless)

1. Connectez-vous à [TiDB Cloud](https://tidbcloud.com/) → **Create Cluster** → choisissez **Serverless** (Free, région `eu-central-1` recommandée).
2. Une fois le cluster prêt, cliquez sur **Connect** → générez un mot de passe fort et notez :
   - `DB_HOST` (ex. `gateway01.eu-central-1.prod.aws.tidbcloud.com`)
   - `DB_PORT` (`4000`)
   - `DB_USER` (ex. `2xxxxxxxxxxxx.root`)
   - `DB_PASSWORD` (mot de passe généré)
3. Dans **SQL Editor** (ou client MySQL), créez la base dédiée :
   ```sql
   CREATE DATABASE IF NOT EXISTS marketsim CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```
4. Les 29 migrations Flyway (`backend/src/main/resources/db/migration/V1__...` à `V29__...`) s’exécuteront automatiquement au premier démarrage du backend Spring Boot.

---

### Étape 2 — Service IA FastAPI (Hugging Face Spaces Docker)

1. Sur [Hugging Face](https://huggingface.co/spaces), cliquez sur **Create new Space** :
   - **Space name** : `marketsim-ai`
   - **SDK** : **Docker** (template *Blank*)
   - **Hardware** : **CPU basic · 2 vCPU · 16 GB RAM (Free)**
   - **Visibility** : **Public** (requis pour les appels serveur-à-serveur gratuits ; les routes sensibles `/train`, `/predict`, `/explain`, `/sentiment/analyze` sont protégées par `X-Internal-Token`).
2. Copiez le contenu du dossier `ai-service/` (`README.md`, `Dockerfile`, `.dockerignore`, `requirements.txt`, `main.py`, `ml_pipeline.py`, `sentiment.py`, `schemas.py`) dans le dépôt Git du Space et faites `git push`.
   - Le fichier `ai-service/README.md` contient déjà l’en-tête YAML Hugging Face (`sdk: docker`, `app_port: 7860`).
3. Dans le Space → **Settings → Variables and secrets** :
   - Ajoutez le **Secret** `AI_SERVICE_TOKEN` (jeton aléatoire de 48 caractères hex).
   - Ajoutez la **Variable** `AI_N_JOBS=2`.
   - Ajoutez la **Variable** `AI_CORS_ALLOWED_ORIGINS=https://marketsim-api.onrender.com` (à ajuster avec l’URL exacte de votre service Render à l’étape 3).
4. Attendez la fin du build Docker (3 à 6 min), puis vérifiez l’URL directe du Space (ex. `https://<votre-pseudo>-marketsim-ai.hf.space`) :
   - `GET https://<votre-pseudo>-marketsim-ai.hf.space/health` doit retourner `200 OK` avec `"status": "healthy"`.
   - `POST https://<votre-pseudo>-marketsim-ai.hf.space/predict` **sans** en-tête `X-Internal-Token` doit retourner `401 Unauthorized`.

---

### Étape 3 — Backend Spring Boot (Render Free Docker)

1. Sur [Render](https://dashboard.render.com/), cliquez sur **New + → Web Service** et connectez votre dépôt GitHub.
2. Paramètres du service :
   - **Name** : `marketsim-api` (URL obtenue : `https://marketsim-api.onrender.com`)
   - **Language / Runtime** : **Docker**
   - **Root Directory** : `backend`
   - **Dockerfile Path** : `./Dockerfile` (ou `backend/Dockerfile` si Root Directory est vide)
   - **Instance Type** : **Free** (512 Mo RAM, 0,1 CPU)
   - **Health Check Path** : `/api/health`
3. Dans **Environment → Environment Variables**, ajoutez toutes les variables du tableau §4 (en commençant par `SPRING_PROFILES_ACTIVE=prod`).
4. **Création initiale du compte administrateur (1er déploiement uniquement) :**
   - Définissez `ADMIN_BOOTSTRAP_ENABLED=true`, `ADMIN_EMAIL=<votre-email-admin>`, `ADMIN_PASSWORD=<mot-de-passe-fort-16+-caractères>`.
   - Lancez le déploiement et vérifiez dans les logs Render : Flyway applique V1..V29 et `AdminBootstrapInitializer` crée le compte administrateur.
   - **Immédiatement après**, repassez `ADMIN_BOOTSTRAP_ENABLED=false` et **supprimez `ADMIN_PASSWORD`** des variables Render, puis redémarrez le service.
5. Vérifiez `GET https://marketsim-api.onrender.com/api/health` → `200 OK` (`{"status":"UP",...}`).

> **Note RAM (512 Mo) :** `backend/Dockerfile` injecte déjà `JAVA_TOOL_OPTIONS="-Xms128m -Xmx240m -XX:MaxMetaspaceSize=112m -Xss256k -XX:+UseSerialGC"` et `application-prod.yml` limite HikariCP à `4` connexions et Tomcat à `20` threads. Ne montez pas `-Xmx` au-delà de `256m` sur le plan Free.

---

### Étape 4 — Frontend React/Vite (Cloudflare Pages)

1. Sur [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages → Create → Pages → Connect to Git**.
2. Sélectionnez votre dépôt GitHub :
   - **Project name** : `marketsim` (donne `https://marketsim.pages.dev`).
     - Si `marketsim` est déjà pris, utilisez une variante libre : `marketsim-quant`, `marketsim-esprit` ou `marketsim-ai`.
   - **Production branch** : `main`
   - **Root directory** : `frontend`
   - **Build command** : `npm run build` *(exécute `tsc && vite build && node scripts/prerender.mjs`)*
   - **Build output directory** : `dist`
3. Dans **Environment variables (Production)**, définissez :
   - `NODE_VERSION` = `20`
   - `VITE_API_URL` = `https://marketsim-api.onrender.com` *(URL Render sans slash final)*
   - `VITE_WS_URL` = `wss://marketsim-api.onrender.com/ws` *(obligatoirement `wss://`)*
   - `VITE_SITE_URL` = `https://marketsim.pages.dev` *(ou votre variante exacte `https://marketsim-*.pages.dev`)*
   - `VITE_GOOGLE_CLIENT_ID` = *(optionnel, identique au backend si Google OAuth activé)*
4. Cliquez sur **Save and Deploy**. Cloudflare Pages applique automatiquement `frontend/public/_redirects` (fallback SPA) et `frontend/public/_headers` (CSP, HSTS, cache immuable sur `/assets/*`), tout en servant directement les fichiers prérendus `dist/index.html` (`/`) et `dist/privacy/index.html` (`/privacy`).

---

### Étape 5 — Alignement Domaine, CORS, CSP & Google OAuth

1. **Aligner l’URL Cloudflare Pages côté Backend (Render)** :
   - Vérifiez que `FRONTEND_BASE_URL` et `CORS_ALLOWED_ORIGINS` valent exactement votre URL Pages (ex. `https://marketsim.pages.dev`, **sans** slash final, **sans** `*`).
2. **Aligner l’URL Render côté Service IA (Hugging Face Spaces)** :
   - Vérifiez que `AI_CORS_ALLOWED_ORIGINS` vaut `https://marketsim-api.onrender.com`.
3. **Vérifier la CSP (`frontend/public/_headers`)** :
   - `connect-src` autorise déjà `https://*.onrender.com`, `wss://*.onrender.com`, `wss://stream.binance.com:9443` et `https://accounts.google.com`. Si vous hébergez le backend ailleurs que sur `*.onrender.com`, ajoutez son domaine dans `connect-src` de `frontend/public/_headers`.
4. **Google OAuth 2.0 (si utilisé)** :
   - Dans Google Cloud Console → **APIs & Services → Credentials → OAuth 2.0 Client ID** :
     - **Authorized JavaScript origins** : ajoutez `https://marketsim.pages.dev` (et votre variante si différente).
     - **Écran de consentement OAuth** : renseignez la page d’accueil (`https://marketsim.pages.dev/`) et la politique de confidentialité (`https://marketsim.pages.dev/privacy`), puis passez l’application en statut **Publié** (sinon seuls les testeurs ajoutés manuellement peuvent se connecter).
   - Assurez-vous que `GOOGLE_DEV_FALLBACK_ENABLED=false` côté Render (imposé par `ProductionSecurityGuard`).

---

### Étape 6 — Ping anti-sommeil (UptimeRobot ou cron-job.org)

Render Free endort le conteneur après 15 min d’inactivité (réveil en 30–50 s). Pour réduire les cold starts en période de démonstration :

1. Créez un moniteur HTTP gratuit sur [UptimeRobot](https://uptimerobot.com/) ou [cron-job.org](https://cron-job.org/) :
   - **URL** : `https://marketsim-api.onrender.com/api/health`
   - **Méthode** : `GET`
   - **Intervalle** : toutes les **10 à 14 minutes** (en continu = ~720 h/mois, ce qui tient dans les 750 h gratuites de Render pour **un seul** service web).
2. *(Optionnel)* Ajoutez un ping quotidien sur `https://<user>-marketsim-ai.hf.space/health` afin d’éviter la mise en veille Hugging Face Spaces après 48 h d’inactivité.

---

## 4. Tableau complet des variables d’environnement

Les modèles prêts à copier se trouvent dans [.env.production.example](file:///c:/Users/zizou/OneDrive/Desktop/5%C3%A8me%20ann%C3%A9e/market_simulator/.env.production.example) et [frontend/.env.example](file:///c:/Users/zizou/OneDrive/Desktop/5%C3%A8me%20ann%C3%A9e/market_simulator/frontend/.env.example).

| Nom | Service | Obligatoire ? | Exemple factice | Où la définir |
| :--- | :--- | :---: | :--- | :--- |
| `SPRING_PROFILES_ACTIVE` | Backend | **Oui** | `prod` | Render → Environment |
| `DB_HOST` | Backend | **Oui** | `gateway01.eu-central-1.prod.aws.tidbcloud.com` | Render → Environment |
| `DB_PORT` | Backend | Recommandé | `4000` | Render → Environment |
| `DB_NAME` | Backend | Recommandé | `marketsim` | Render → Environment |
| `DB_USER` | Backend | **Oui** | `2xxxxxxxxxxxx.root` | Render → Environment |
| `DB_PASSWORD` | Backend | **Oui** | `<mot-de-passe-tidb>` | Render → Environment (Secret) |
| `DB_SSL_PARAMS` | Backend | Recommandé | `sslMode=verify-full` | Render → Environment |
| `DB_HIBERNATE_DIALECT` | Backend | Recommandé | `org.hibernate.dialect.MySQLDialect` | Render → Environment |
| `DB_POOL_MAX` | Backend | Recommandé | `4` | Render → Environment |
| `JWT_SECRET` | Backend | **Oui** | `<64-hex-aléatoires-min-32-octets>` | Render → Environment (Secret) |
| `JWT_EXPIRATION_MS` | Backend | Non | `86400000` | Render → Environment |
| `FRONTEND_BASE_URL` | Backend | **Oui** | `https://marketsim.pages.dev` | Render → Environment |
| `CORS_ALLOWED_ORIGINS` | Backend | **Oui** | `https://marketsim.pages.dev` | Render → Environment |
| `ADMIN_BOOTSTRAP_ENABLED` | Backend | **Oui (`false`)** | `false` *(true au 1er boot seul)* | Render → Environment |
| `ADMIN_EMAIL` | Backend | 1er boot seul | `admin@votre-domaine.example` | Render → Environment |
| `ADMIN_PASSWORD` | Backend | 1er boot seul | `<16+-car-forts>` *(puis supprimer)* | Render → Environment (Secret) |
| `AI_SERVICE_URL` | Backend | **Oui** | `https://user-marketsim-ai.hf.space` | Render → Environment |
| `AI_SERVICE_TOKEN` | Backend | **Oui** | `<48-hex-aléatoires-identiques-HF>` | Render → Environment (Secret) |
| `FINNHUB_API_KEY` | Backend | **Oui** | `<nouvelle-clé-finnhub>` | Render → Environment (Secret) |
| `FINNHUB_WEBHOOK_SECRET` | Backend | Recommandé | `<nouveau-secret-webhook>` | Render → Environment (Secret) |
| `GOOGLE_CLIENT_ID` | Backend | Optionnel | `000000-xxxx.apps.googleusercontent.com` | Render → Environment |
| `GOOGLE_DEV_FALLBACK_ENABLED` | Backend | **Oui (`false`)** | `false` | Render → Environment |
| `MAIL_ENABLED` | Backend | Optionnel | `false` *(ou `true` avec SMTP)* | Render → Environment |
| `MAIL_HOST` / `MAIL_PORT` | Backend | Si `MAIL_ENABLED` | `smtp.gmail.com` / `587` | Render → Environment |
| `MAIL_USERNAME` / `MAIL_PASSWORD` | Backend | Si `MAIL_ENABLED` | `email@example.com` / `<app-pwd>` | Render → Environment (Secret) |
| `MAIL_FROM` / `MAIL_FROM_NAME` | Backend | Si `MAIL_ENABLED` | `email@example.com` / `MarketSim Quant` | Render → Environment |
| `TOMCAT_MAX_THREADS` | Backend | Optionnel | `20` | Render → Environment |
| `CHATBOT_LLM_PROVIDER` | Backend | Optionnel | `none` | Render → Environment |
| `AI_SERVICE_TOKEN` | AI Service | **Oui** | `<même-jeton-48-hex-que-Render>` | HF Spaces → Settings → Secrets |
| `AI_CORS_ALLOWED_ORIGINS` | AI Service | **Oui** | `https://marketsim-api.onrender.com` | HF Spaces → Settings → Variables |
| `AI_N_JOBS` | AI Service | Recommandé | `2` | HF Spaces → Settings → Variables |
| `NODE_VERSION` | Frontend | **Oui** | `20` | Cloudflare Pages → Variables |
| `VITE_API_URL` | Frontend | **Oui** | `https://marketsim-api.onrender.com` | Cloudflare Pages → Variables |
| `VITE_WS_URL` | Frontend | **Oui** | `wss://marketsim-api.onrender.com/ws` | Cloudflare Pages → Variables |
| `VITE_SITE_URL` | Frontend | **Oui** | `https://marketsim.pages.dev` | Cloudflare Pages → Variables |
| `VITE_GOOGLE_CLIENT_ID` | Frontend | Optionnel | `000000-xxxx.apps.googleusercontent.com` | Cloudflare Pages → Variables |

---

## 5. Checklist de vérification post-déploiement (15 points)

À exécuter après la première mise en ligne :

- [ ] **1. Santé backend** : `curl -i https://marketsim-api.onrender.com/api/health` → `200 OK` en < 2 s (une fois réveillé).
- [ ] **2. Santé IA + protection token** : `GET /health` sur HF Spaces → `200 OK` ; `POST /predict` sans `X-Internal-Token` → `401 Unauthorized`.
- [ ] **3. Landing page publique prérendue** : `curl -s https://marketsim.pages.dev/` contient directement `<h1>MarketSim — Simulateur de trading...</h1>`, 7 fonctionnalités, 6 FAQ et 4 blocs `application/ld+json`.
- [ ] **4. Fichiers SEO publics** : `GET /robots.txt`, `GET /sitemap.xml`, `GET /og-image.png`, `GET /privacy` retournent tous `200 OK` avec les bonnes URLs canoniques.
- [ ] **5. En-têtes sécurité & HTTPS** : vérifier dans l’onglet Réseau la présence de `Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`.
- [ ] **6. Inscription trader** : créer un nouveau compte sur `/register` → portefeuille provisionné à `100 000 $`.
- [ ] **7. Connexion JWT (et Google OAuth si activé)** : se déconnecter puis se reconnecter sur `/login` → redirection `/app` sans erreur console.
- [ ] **8. Flux WebSocket sécurisé (`wss://`)** : sur `/app`, vérifier le badge vert `LIVE` et l’incrémentation des ticks sans avertissement mixed-content.
- [ ] **9. Exécution d’ordre Paper Trading** : passer un ordre d’achat/vente simulé sur `/app` → mise à jour instantanée du cash et des positions dans `/app/wallet`.
- [ ] **10. Appel au microservice IA** : lancer une analyse sur `/app/stress-testing` ou `/app/news` → réponse valide depuis Hugging Face Spaces (avec en-tête interne).
- [ ] **11. Emails (si `MAIL_ENABLED=true`)** : tester `/forgot-password` et vérifier la réception du mail contenant un lien en `https://marketsim.pages.dev/reset-password?...` (jamais `localhost`).
- [ ] **12. Rafraîchissement direct sur routes SPA** : recharger (F5) sur `/app/actuary`, `/app/duels` et `/privacy` → aucun `404 Not Found`.
- [ ] **13. Route inconnue** : ouvrir `/route-inexistante` → redirection propre vers `/` sans crash.
- [ ] **14. Endpoints sensibles verrouillés** : `GET https://marketsim-api.onrender.com/swagger-ui.html` et `/v3/api-docs` retournent `401` ou `404` (Swagger désactivé en prod).
- [ ] **15. Balise `noindex` sur l’app privée** : sur `/app`, inspecter `<head>` → `<meta name="robots" content="noindex, nofollow">` présent, aucun `<link rel="canonical">` résiduel.

---

## 6. Dépannage (Troubleshooting)

| Symptôme | Cause probable | Solution |
| :--- | :--- | :--- |
| **Erreur CORS dans la console navigateur** | `CORS_ALLOWED_ORIGINS` ne correspond pas exactement au domaine Pages (slash final en trop ou variante `marketsim-*.pages.dev`). | Mettre la valeur exacte `https://marketsim.pages.dev` (sans `/` final) sur Render et redémarrer. |
| **`ProductionSecurityGuard` bloque le démarrage Render** | `JWT_SECRET` < 32 octets ou valeur dev, `CORS_ALLOWED_ORIGINS` vide ou `*`, `GOOGLE_DEV_FALLBACK_ENABLED=true`, ou `ADMIN_BOOTSTRAP_ENABLED=true` avec mot de passe faible. | Lire la ligne d’erreur explicite dans les logs Render et corriger la variable concernée. |
| **WebSocket bloqué (`Mixed Content`)** | `VITE_WS_URL` commence par `ws://` au lieu de `wss://`, ou `VITE_API_URL` est en `http://`. | Passer `VITE_API_URL` en `https://` et `VITE_WS_URL` en `wss://.../ws`, puis relancer un build Cloudflare Pages. |
| **Render redémarre (`Out of Memory` / `512 MB`)** | Trop de threads Tomcat, pool JDBC trop grand ou JVM sans borne. | Vérifier `DB_POOL_MAX=4`, `TOMCAT_MAX_THREADS=20` et ne pas surcharger `JAVA_TOOL_OPTIONS` au-dessus de `-Xmx240m`. |
| **Première requête très lente (30–50 s)** | Cold start normal de Render Free après 15 min d’inactivité. | Configurer le ping UptimeRobot / cron-job.org sur `/api/health` (étape 6). |
| **Erreur TLS / JDBC au démarrage TiDB** | `DB_SSL_PARAMS` absent ou port `3306` utilisé au lieu de `4000`. | Vérifier `DB_PORT=4000` et `DB_SSL_PARAMS=sslMode=verify-full`. |
| **Erreur `401 Invalid internal service token` sur l’IA** | `AI_SERVICE_TOKEN` différent entre Render et Hugging Face Spaces (ou espace en fin de chaîne). | Recopier exactement le même jeton dans les deux dashboards et redémarrer. |
| **CSP bloque un domaine tiers** | Backend hébergé hors `*.onrender.com` ou script tiers ajouté. | Ajouter le domaine exact dans `connect-src` de `frontend/public/_headers` puis redéployer Pages. |

---

## 7. Limites honnêtes des hébergements gratuits

Ce déploiement est **100 % gratuit**, mais implique des compromis techniques à connaître :

- **Render Free** : mise en veille après **15 minutes** d’inactivité (cold start de 30 à 50 s), plafond de **750 heures gratuites/mois** sur l’ensemble du compte, ressources partagées (~0,1 vCPU, 512 Mo RAM), aucun disque persistant.
- **Hugging Face Spaces Free** : mise en veille après **48 heures** sans trafic, CPU partagé (les inférences FinBERT/XGBoost peuvent prendre quelques secondes au réveil).
- **TiDB Cloud Serverless Free** : **5 GiB** de stockage et **50 millions de Request Units / mois**, amplement suffisant pour des centaines d’utilisateurs pédagogiques, mais pas prévu pour du trading haute fréquence massif.
- **Cloudflare Pages Free** : bande passante et requêtes statiques illimitées, mais limite de **500 builds/mois**.
- **SLA & usage** : aucune garantie de disponibilité contractuelle (SLA) sur ces plans gratuits. Convient parfaitement pour une **démonstration académique, un portfolio ou une bêta publique pédagogique** ; pour une exploitation commerciale critique, prévoir une migration vers des plans payants managés.

---

## 8. Guide d’indexation Google & Bing (SEO)

Le site est déjà prêt techniquement (landing page `/` prérendue en français, `<h1>` unique, 4 schémas JSON-LD, `robots.txt`, `sitemap.xml`, Open Graph `og-image.png`, `noindex` sur `/app/*`). Voici comment accélérer son apparition dans les moteurs de recherche :

### 8.1 Google Search Console (gratuit)

1. Ouvrez [Google Search Console](https://search.google.com/search-console) → **Ajouter une propriété** → choisissez **Préfixe d’URL** et saisissez `https://marketsim.pages.dev/` (avec le slash final).
2. **Validation de propriété** : choisissez la méthode **Balise HTML** (copiez la balise `<meta name="google-site-verification" content="..." />` dans `<head>` de `frontend/index.html`, puis redéployez sur Cloudflare Pages) **ou** la méthode **Fichier HTML** (placez le fichier `googleXXXX.html` dans `frontend/public/` et redéployez). Cliquez sur **Valider**.
3. **Soumission du sitemap** : dans le menu gauche → **Sitemaps** → saisissez `sitemap.xml` → cliquez sur **Envoyer** (statut attendu : *Opération réussie*, 4 URLs découvertes).
4. **Demande d’indexation immédiate** : utilisez la barre **Inspection de l’URL** en haut pour :
   - `https://marketsim.pages.dev/` → **Tester l’URL en ligne** → **Demander une indexation**.
   - `https://marketsim.pages.dev/privacy` → **Demander une indexation**.

### 8.2 Bing Webmaster Tools (gratuit, en 1 clic)

1. Ouvrez [Bing Webmaster Tools](https://www.bing.com/webmasters) → **Importer depuis Google Search Console** (import automatique de la propriété et du sitemap sans étape de validation supplémentaire).
2. Vérifiez que `https://marketsim.pages.dev/sitemap.xml` est bien listé dans **Sitemaps**.

### 8.3 Validation technique des métadonnées

Une fois déployé, testez votre URL publique sur :
- **Google Rich Results Test** (`search.google.com/test/rich-results`) → vérifie les schémas `FAQPage` et `WebApplication`.
- **LinkedIn Post Inspector** (`linkedin.com/post-inspector`) → vérifie l’affichage de `og-image.png`, du titre et de la description.
- **Requête de contrôle Google** : tapez `site:marketsim.pages.dev` dans Google pour suivre les pages réellement indexées.

### 8.4 Délais réalistes & stratégie mots-clés (honnêteté SEO)

- **Délais** : après soumission dans Search Console, l’indexation initiale d’un nouveau sous-domaine `*.pages.dev` prend généralement **entre 3 jours et 3 semaines**.
- **Mot-clé générique « marketsim »** : le nom « MarketSim » est déjà utilisé par des projets et entreprises existants (logiciels académiques, simulateurs financiers). Atteindre la 1re position sur le seul mot « marketsim » prendra du temps et de l’autorité de domaine (backlinks) ; il est réaliste d’apparaître d’abord sur **« MarketSim Quant »** et sur des requêtes **longue traîne en français** :
  - *simulateur de trading gratuit en français*
  - *paper trading temps réel 100 000 dollars virtuels*
  - *backtesting stratégie trading gratuit en ligne*
  - *simulateur stress testing bancaire IA SHAP*
  - *laboratoire actuariel en ligne gratuit*
  - *flash crash arena simulation krach boursier*

### 8.5 Premiers backlinks gratuits pour accélérer la découverte

Google découvre et valorise beaucoup plus vite un site relié par des liens externes réels :
1. **Dépôt GitHub** : ajoutez `https://marketsim.pages.dev/` dans le champ *Website* du dépôt et dans le `README.md`.
2. **LinkedIn** : publiez un post présentant l’architecture (Spring Boot, React, FinBERT/SHAP) avec le lien direct (qui affichera automatiquement votre vignette `og-image.png`).
3. **Vitrine académique / Portfolio** : ajoutez le lien dans votre portfolio étudiant, CV en ligne ou page projet ESPRIT.
4. **Article technique gratuit** : publiez un retour d’expérience technique sur **Dev.to** ou **Medium** (ex. *« Comment j’ai construit un simulateur de trading IA explicable avec SHAP et Spring Boot »*) pointant vers la plateforme.
5. **Communautés** : partagez votre projet gratuitement sur **Product Hunt** ou des forums étudiants/fintech (en respectant leurs règles d’autopromotion).

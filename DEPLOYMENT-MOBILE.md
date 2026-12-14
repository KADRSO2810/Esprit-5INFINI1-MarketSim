# Guide de Déploiement Mobile — MarketSim Quant (PLAN ZERO · Budget 0 €)

> **Dernière mise à jour** : 14 décembre 2026  
> **Coût total** : **0 €** (aucune carte bancaire, aucun abonnement, aucun store payant)  
> - **Android** : APK signé compilé gratuitement sur **GitHub Actions (`ubuntu-latest`)** → publié sur **GitHub Releases** (avec empreinte `SHA-256`) + page web `/telecharger` + vérificateur de mise à jour in-app.  
> - **iOS (iPhone / iPad)** : **PWA installable** depuis Safari (*Partager → Sur l'écran d'accueil*) sur Cloudflare Pages.

---

## 1. Paramètres de production verrouillés

| Paramètre | Valeur |
|---|---|
| **Identifiant Android (`applicationId`)** | `com.marketsimulator.quant` *(définitif après 1ʳᵉ release)* |
| **API Backend (HTTPS)** | `https://marketsim-api.onrender.com` |
| **WebSocket (WSS)** | `wss://marketsim-api.onrender.com/ws` |
| **Site Web & PWA (HTTPS)** | `https://marketsim-2jp.pages.dev` |
| **Page de téléchargement** | `https://marketsim-2jp.pages.dev/telecharger` |
| **Confidentialité & Support** | `https://marketsim-2jp.pages.dev/privacy` · `https://marketsim-2jp.pages.dev/support` |
| **Variable CORS Render (`marketsim-api`)** | `CORS_ALLOWED_ORIGINS=https://marketsim-2jp.pages.dev` |
| **Dépôt GitHub** | `KADRSO2810/Esprit-5INFINI1-MarketSim` |

---

## 2. Préparation unique (déjà réalisée en Phases 3 & 6)

### 2.1 Keystore Android release (générée hors Git)
Commande utilisée sur Windows PowerShell :
```powershell
cd "C:\Users\zizou\OneDrive\Desktop\5ème année\market_simulator"
powershell -ExecutionPolicy Bypass -File .\mobile\scripts\generate-release-keystore.ps1
```
*(Équivalent Linux/macOS : `bash ./mobile/scripts/generate-release-keystore.sh`.)*

### 2.2 Secrets GitHub Actions (4 secrets, 0 €)
Dans GitHub → **Settings → Secrets and variables → Actions → New repository secret** :
1. `ANDROID_KEYSTORE_BASE64` : contenu complet du fichier `.keystore.b64.txt`
2. `ANDROID_KEYSTORE_PASSWORD` : mot de passe de la keystore
3. `ANDROID_KEY_ALIAS` : `marketsim-release`
4. `ANDROID_KEY_PASSWORD` : même mot de passe (format PKCS12)

> **Important** : supprimez le fichier temporaire `.b64.txt` dès que les secrets sont enregistrés :
> ```powershell
> Remove-Item 'C:\Users\zizou\marketsim-keystore-backup\marketsim-release.keystore.b64.txt'
> ```

---

## 3. Publier la 1ʳᵉ release Android (`v1.0.0`)

### Étape A — Pousser le code sur GitHub et vérifier la CI
1. Vérifiez qu'aucun fichier sensible n'est présent :
   ```powershell
   git status
   ```
   *(Aucun `.keystore`, `.jks`, `.b64.txt`, `.env` ni `mobile/android/` ne doit apparaître.)*
2. Commitez et poussez sur votre branche (`mohamedaziz_ayachi` ou `main`) :
   ```powershell
   git push origin mohamedaziz_ayachi
   ```
3. Ouvrez **GitHub → onglet Actions → Mobile CI** et vérifiez que le workflow passe au **vert** (~2–3 min).

### Étape B — Déclencher le build signé et la publication automatique
Option recommandée — créer et pousser le tag **`v1.0.0`** :
```powershell
git tag -a v1.0.0 -m "MarketSim Quant Mobile v1.0.0"
git push origin v1.0.0
```
*(Pour un test à blanc sans publier de release publique : **GitHub → Actions → Android Release APK → Run workflow**, laissez `publish_release` décoché.)*

### Ce que fait automatiquement GitHub Actions (~6 à 12 min, 0 €)
1. Calcule automatiquement `versionName = 1.0.0` et `versionCode = 10000` (`mobile/scripts/compute-version.js`).
2. Exécute `npx expo prebuild --platform android --clean` (API cible `36`, R8 minify + `shrinkResources`, `usesCleartextTraffic=false`, `allowBackup=false`, permissions minimales).
3. Décode la keystore dans `$RUNNER_TEMP` (hors repo), compile `./gradlew assembleRelease` avec `REQUIRE_RELEASE_SIGNING=true`, puis vérifie chaque APK avec `apksigner verify`.
4. Publie sur **GitHub Releases** (`https://github.com/KADRSO2810/Esprit-5INFINI1-MarketSim/releases/tag/v1.0.0`) :
   - `marketsim-quant-v1.0.0-arm64-v8a.apk` *(recommandé — plus léger pour smartphones modernes)*
   - `marketsim-quant-v1.0.0-universal.apk` *(compatible tous appareils Android ARM)*
   - `SHA256SUMS.txt` *(empreintes d'intégrité affichées automatiquement sur `/telecharger`)*
5. Archive le fichier **`mapping.txt`** R8 en artifact privé du workflow (rétention 90 jours) et efface la keystore temporaire du runner (`if: always()`).

---

## 4. Déployer le site Web + PWA iOS + `/telecharger` sur Cloudflare Pages

1. Si besoin de reconstruire `frontend/dist` localement :
   ```powershell
   $env:VITE_API_URL='https://marketsim-api.onrender.com'
   $env:VITE_WS_URL='wss://marketsim-api.onrender.com/ws'
   $env:VITE_SITE_URL='https://marketsim-2jp.pages.dev'
   $env:VITE_GOOGLE_CLIENT_ID='31364570142-slvlp9nsr3sj6jr34hkj571oojqlg5f5.apps.googleusercontent.com'
   npm --prefix frontend run build
   ```
2. Ouvrez **Cloudflare Dashboard → Workers & Pages → `marketsim` → Create deployment → Production**.
3. Glissez-déposez le dossier `frontend/dist` puis cliquez sur **Save and deploy**.
4. Vérifiez immédiatement dans un navigateur :
   - `https://marketsim-2jp.pages.dev/telecharger` (affiche la release `v1.0.0`, les boutons APK et le SHA-256)
   - `https://marketsim-2jp.pages.dev/privacy` et `https://marketsim-2jp.pages.dev/support`
   - `https://marketsim-2jp.pages.dev/sw.js` et `/site.webmanifest` (réponse `200 OK`)

---

## 5. Checklist de tests sur appareils réels (obligatoire)

### Android (téléphone réel)
- [ ] Ouvrir `https://marketsim-2jp.pages.dev/telecharger` sur Android Chrome.
- [ ] Télécharger `marketsim-quant-v1.0.0-arm64-v8a.apk`, autoriser « Sources inconnues » pour Chrome, installer, puis désactiver l'autorisation.
- [ ] Vérifier le démarrage à froid (bandeau « Réveil du serveur » si Render dort + bouton « Réessayer »).
- [ ] Tester connexion email + **Connexion Google** (retour `marketsim://auth-callback`), passage d'ordre, chat temps réel Web ↔ Mobile, mode clair/sombre, biométrie.
- [ ] Ouvrir **Menu → Profil → Vérifier les mises à jour** (confirme `v1.0.0` à jour, sans téléchargement silencieux).

### iPhone / iPad (Safari réel)
- [ ] Ouvrir `https://marketsim-2jp.pages.dev` dans **Safari**.
- [ ] Vérifier l'affichage du bandeau **« Installer sur votre iPhone »**.
- [ ] Toucher **Partager → Sur l'écran d'accueil → Ajouter**.
- [ ] Lancer l'icône **MarketSim** depuis l'écran d'accueil : vérifier le mode plein écran (`standalone`, sans barre d'adresse Safari) et la disparition du bandeau d'installation.
- [ ] Activer le mode Avion et recharger : vérifier l'affichage propre de `offline.html` avec bouton « Réessayer ».

---

## 6. Publier une mise à jour future (`v1.0.1`, `v1.1.0`…)

1. Commitez et poussez vos modifications sur GitHub.
2. Créez simplement le nouveau tag semver :
   ```powershell
   git tag -a v1.0.1 -m "Correctifs et améliorations"
   git push origin v1.0.1
   ```
3. GitHub Actions compile automatiquement (`versionCode` passe de `10000` → `10001`), signe avec **la même keystore**, et publie la nouvelle GitHub Release.
4. La page `/telecharger` se met à jour automatiquement et les utilisateurs Android existants voient le bandeau **« Mise à jour disponible (v1.0.1) »** dans l'app (installation par-dessus sans perdre leurs données !).

---

## 7. Développement local (inchangé)

Le mode développement reste 100 % fonctionnel sur émulateur ou Expo Go :
```powershell
$env:EXPO_PUBLIC_APP_ENV='development'
$env:APP_ENV='development'
npm --prefix mobile start
```
*(En mode `development`, `usesCleartextTraffic` et les 4 architectures `x86/x86_64/arm` restent actifs pour Metro et les émulateurs.)*

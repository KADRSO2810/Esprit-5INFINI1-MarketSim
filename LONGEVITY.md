# Plan de Pérennité & Exploitation Longue Durée — MarketSim Quant (PLAN ZERO)

> **Dernière vérification des quotas & sources officielles** : 14 décembre 2026  
> **Stratégie** : 100 % gratuit (`0 €`), reproductible, sans dépendance à un service payant ni carte bancaire.

---

## 1. Sauvegarde vitale de la keystore Android (Règle 3-2-1)

Hors Google Play, **votre keystore Android (`marketsim-release.keystore`) est absolument irremplaçable** :
- Si vous la perdez (ou perdez son mot de passe), Android refusera toute mise à jour signée avec une nouvelle clé sur les téléphones où l'app est déjà installée (les utilisateurs devraient désinstaller et réinstaller).
- Le certificat généré par `generate-release-keystore.ps1` est valide **10 000 jours** (~27 ans, jusqu'en 2054).

### Sauvegarde obligatoire en 3 copies distinctes
1. **Copie 1 — Gestionnaire de mots de passe** (ex. Bitwarden / KeePassXC) : stocker la fiche contenant `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`marketsim-release`), l'empreinte SHA-256 et le fichier `.keystore` en pièce jointe chiffrée.
2. **Copie 2 — Support hors-ligne** : clé USB ou disque externe conservé en lieu sûr (idéalement dans une archive chiffrée 7z/VeraCrypt).
3. **Copie 3 — Coffre cloud personnel chiffré** (hors GitHub, hors dossier synchronisé en clair du projet).

### Test semestriel de restauration (2 minutes)
Vérifiez tous les 6 mois que votre sauvegarde est lisible :
```powershell
keytool -list -v -keystore "C:\chemin\sauvegarde\marketsim-release.keystore" -alias marketsim-release
```

---

## 2. Pérennité des services gratuits utilisés (vérifiés le 14/12/2026)

| Service | Rôle | Plan gratuit vérifié (14/12/2026) | Risque / Mitigation |
|---|---|---|---|
| **GitHub Actions** (`ubuntu-latest`) | CI + build APK signé | Illimité sur dépôt public ; **2 000 min/mois** sur dépôt privé (`docs.github.com`) | Cache npm + Gradle actif (~6–10 min/release) ; build également faisable localement avec un JDK + Android SDK si besoin |
| **GitHub Releases** | Hébergement APK + SHA-256 | **2 GiB/fichier**, bande passante illimitée (`docs.github.com`) | Aucune expiration ; archivage de chaque version `v*` |
| **Cloudflare Pages** | Site Web + `/telecharger` + PWA iOS | Gratuit, bande passante illimitée | Déploiement direct (`frontend/dist`) en 30 s ; migrable vers GitHub Pages / Netlify si besoin |
| **Render Free** | Backend Spring Boot & AI Service | Mise en veille après inactivité (~15 min), réveil ~30–60 s | Géré nativement par l'app mobile : timeout 90 s, backoff exponentiel, bandeau « Réveil du serveur » + bouton « Réessayer » |
| **TiDB Cloud Starter** | Base de données TLS | Tier gratuit sans carte | Sauvegarde régulière recommandée ; Flyway garantit la reproductibilité du schéma |

---

## 3. Sécurité opérationnelle — Rotation recommandée des secrets

Des secrets d'infrastructure (`FINNHUB_API_KEY`, `JWT_SECRET`, `ADMIN_PASSWORD`, `AI_SERVICE_TOKEN`, mot de passe d'application Gmail) ont été collés dans la conversation pendant la mise en place initiale (aucun n'a été commité dans Git).  
**Bonne pratique à effectuer dès que possible** (sans jamais les coller dans un chat) :
1. Régénérer ces valeurs directement dans les dashboards **Render**, **Finnhub** et **Compte Google (Mots de passe d'application)**.
2. Redéployer `marketsim-api` et `marketsim-ai` sur Render. *(Note : la keystore Android générée localement en Phase 3 n'a jamais été exposée dans le chat et reste saine.)*

---

## 4. Calendrier de maintenance annuel (0 €)

- **Chaque mois** : examiner et fusionner les PR automatiques **Dependabot** (`.github/dependabot.yml`) pour corriger les failles npm / Maven / Python / GitHub Actions.
- **Tous les 6 mois** : tester la lecture de la sauvegarde keystore (`keytool -list`) et vérifier que `https://marketsim-2jp.pages.dev/telecharger` et le réveil Render répondent correctement.
- **Chaque année (juillet–août)** :
  - Vérifier l'exigence Android `targetSdkVersion` (`developer.android.com` : API 36 en 2026 → API 37 attendue en 2027).
  - Mettre à jour Expo SDK + `expo-build-properties` si nécessaire, vérifier `Mobile CI`, puis publier un tag `v1.X.0`.

---

## 5. Plan de reprise en cas d'incident

| Incident | Action immédiate |
|---|---|
| **Bug bloquant dans une nouvelle version APK `v1.2.0`** | 1) Sur GitHub Releases, marquer `v1.1.0` comme **Latest release** (bascule immédiate sur `/telecharger` et dans le vérificateur in-app). 2) Corriger le code et pousser le tag `v1.2.1`. |
| **Crash obfusqué signalé par un utilisateur** | Télécharger l'artifact privé `marketsim-r8-mapping-vX.Y.Z` depuis GitHub Actions (conservé 90 jours) et utiliser `retrace` (R8) pour désobfusquer la stack trace. |
| **Changement d'URL backend ou domaine Web** | Mettre à jour `EXPO_PUBLIC_API_URL` / `EXPO_PUBLIC_WEB_URL` dans `.github/workflows/android-release.yml` et `mobile/src/config/env.ts`, puis pousser un nouveau tag `vX.Y.Z`. |
| **Quota GitHub Actions privé atteint** | Passer le dépôt en public (minutes illimitées) ou compiler localement l'APK avec `./gradlew assembleRelease` et l'uploader manuellement sur GitHub Releases. |

---

## 6. Rappel neutre sur les voies de distribution payantes (hors périmètre PLAN ZERO)

Pour mémoire uniquement (aucun compte ni fichier store n'est préparé dans ce projet) : publier un jour sur **Google Play** implique des frais d'inscription uniques (~25 $, à vérifier sur `play.google.com/console`) ainsi qu'un test fermé obligatoire d'au moins **12 testeurs inscrits en continu pendant 14 jours** pour tout compte personnel créé après le 13 novembre 2023. Publier une app iOS native sur l'**App Store** ou **TestFlight** requiert le **Apple Developer Program à 99 $/an** (un compte Apple gratuit limite les installations personnelles à 7 jours sans partage public). Enfin, un nom de domaine personnalisé coûte en moyenne ~10–15 €/an, alors que `marketsim-2jp.pages.dev` et GitHub Releases restent gratuits.

---
title: MarketSim Quant AI Service
emoji: 📊
colorFrom: blue
colorTo: purple
sdk: docker
app_port: 7860
pinned: false
---

# MarketSim Quant — Service IA (FastAPI · ML & XAI)

Microservice **stateless** d'entraînement ML (Random Forest, Gradient Boosting, Ridge, Extra Trees, ElasticNet), d'explicabilité **SHAP** et d'analyse de sentiment financier pour **MarketSim Quant**.

## Endpoints

| Route | Accès | Rôle |
|---|---|---|
| `GET /` | Public | Statut racine (sonde Hugging Face Spaces) |
| `GET /health` | Public | Vérification de disponibilité & modèles supportés |
| `POST /train` | Protégé (`X-Internal-Token`) | Entraîne un régresseur et retourne le modèle sérialisé (`modelArtifactB64`) |
| `POST /predict` | Protégé (`X-Internal-Token`) | Prédit sur un jeu de données à partir de `modelArtifactB64` |
| `POST /explain` | Protégé (`X-Internal-Token`) | Calcule les contributions SHAP globales/locales |
| `POST /sentiment/analyze` | Protégé (`X-Internal-Token`) | Analyse le sentiment financier et les tokens explicatifs |

## Variables / Secrets à configurer dans le Space

Dans **Settings → Variables and secrets** :

- **`AI_SERVICE_TOKEN`** *(Secret, obligatoire en prod)* : même jeton aléatoire que côté backend Render (`X-Internal-Token`).
- **`AI_CORS_ALLOWED_ORIGINS`** *(Variable, optionnel)* : URL publique du backend Render (ex. `https://marketsim-api.onrender.com`).
- **`AI_N_JOBS`** *(Variable, défaut `2`)* : nombre de threads scikit-learn.

import base64
import hmac
import io
import os
from typing import List, Dict, Any, Optional
from fastapi import Depends, FastAPI, Header, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, ConfigDict
import numpy as np
import pandas as pd
from sklearn.ensemble import (
    ExtraTreesRegressor,
    GradientBoostingRegressor,
    RandomForestRegressor,
)
from sklearn.linear_model import ElasticNet, Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
import joblib

from explainer import compute_xai, extract_feature_importances

app = FastAPI(
    title="Market Simulator AI Stress Testing Service",
    description="Stateless ML & Explainable AI (XAI) microservice for bank stress testing.",
    version="2.1.0"
)

def _resolve_cors_origins() -> List[str]:
    raw = os.getenv(
        "AI_CORS_ALLOWED_ORIGINS",
        "http://localhost:8081,http://127.0.0.1:8081,http://localhost:5173",
    )
    return [o.strip() for o in raw.split(",") if o.strip() and o.strip() != "*"]


def _resolve_n_jobs() -> int:
    try:
        return max(1, int(os.getenv("AI_N_JOBS", "2")))
    except ValueError:
        return 2


def verify_internal_token(
    x_internal_token: Optional[str] = Header(default=None, alias="X-Internal-Token")
) -> None:
    """
    Protège les endpoints d'inférence/entraînement contre tout appel public direct.
    Si AI_SERVICE_TOKEN est vide (dev local), la vérification est ignorée pour préserver
    la rétro-compatibilité locale.
    """
    expected = os.getenv("AI_SERVICE_TOKEN", "").strip()
    if not expected:
        return
    provided = (x_internal_token or "").strip()
    if not provided or not hmac.compare_digest(provided, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Accès refusé : jeton interne X-Internal-Token manquant ou invalide.",
        )


app.add_middleware(
    CORSMiddleware,
    allow_origins=_resolve_cors_origins(),
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "X-Internal-Token"],
)

# ── Supported ML Regressors Factory ───────────────────────────────────────────

MODEL_TYPE_ALIASES: Dict[str, str] = {
    "RANDOM_FOREST": "RANDOM_FOREST",
    "RANDOMFOREST": "RANDOM_FOREST",
    "RF": "RANDOM_FOREST",
    "GRADIENT_BOOSTING": "GRADIENT_BOOSTING",
    "GRADIENTBOOSTING": "GRADIENT_BOOSTING",
    "GBR": "GRADIENT_BOOSTING",
    "GBM": "GRADIENT_BOOSTING",
    "RIDGE": "RIDGE",
    "RIDGE_REGRESSION": "RIDGE",
    "LINEAR": "RIDGE",
    "LINEAR_REGRESSION": "RIDGE",
    "EXTRA_TREES": "EXTRA_TREES",
    "EXTRATREES": "EXTRA_TREES",
    "ELASTIC_NET": "ELASTIC_NET",
    "ELASTICNET": "ELASTIC_NET",
}


def normalize_model_type(raw_model_type: Optional[str]) -> str:
    key = (raw_model_type or "RANDOM_FOREST").strip().upper().replace("-", "_").replace(" ", "_")
    normalized = MODEL_TYPE_ALIASES.get(key)
    if not normalized:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Algorithme ML non supporté : '{raw_model_type}'. "
                "Algorithmes supportés : RANDOM_FOREST, GRADIENT_BOOSTING, RIDGE, EXTRA_TREES, ELASTIC_NET."
            ),
        )
    return normalized


def build_regressor(model_type: str):
    """Instantiates the exact scikit-learn estimator requested by the user."""
    if model_type == "RANDOM_FOREST":
        return RandomForestRegressor(
            n_estimators=150,
            max_depth=8,
            min_samples_leaf=2,
            random_state=42,
            n_jobs=_resolve_n_jobs(),
        )
    if model_type == "GRADIENT_BOOSTING":
        return GradientBoostingRegressor(
            n_estimators=150,
            learning_rate=0.06,
            max_depth=3,
            subsample=0.85,
            random_state=42,
        )
    if model_type == "RIDGE":
        return Pipeline([
            ("scaler", StandardScaler()),
            ("regressor", Ridge(alpha=1.0, random_state=42)),
        ])
    if model_type == "EXTRA_TREES":
        return ExtraTreesRegressor(
            n_estimators=150,
            max_depth=8,
            min_samples_leaf=2,
            random_state=42,
            n_jobs=_resolve_n_jobs(),
        )
    if model_type == "ELASTIC_NET":
        return Pipeline([
            ("scaler", StandardScaler()),
            ("regressor", ElasticNet(alpha=0.1, l1_ratio=0.5, max_iter=5000, random_state=42)),
        ])
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f"Algorithme ML non supporté : '{model_type}'.",
    )


# ── Pydantic Request / Response DTOs ──────────────────────────────────────────

class TrainRow(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    features: Dict[str, float]
    target: float

class TrainRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    model_type: str = Field(default="RANDOM_FOREST", alias="modelType")
    feature_keys: List[str] = Field(alias="featureKeys")
    target_key: str = Field(default="target", alias="targetKey")
    rows: List[TrainRow]

class FeatureImportanceItem(BaseModel):
    feature: str
    importance: float

class TrainResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    model_type: str = Field(default="RANDOM_FOREST", alias="modelType")
    model_artifact_b64: str = Field(alias="modelArtifactB64")
    metrics: Dict[str, float]
    feature_importance: List[FeatureImportanceItem] = Field(alias="featureImportance")

class PredictRow(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    id: Any
    features: Dict[str, float]

class PredictRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    model_artifact_b64: str = Field(alias="modelArtifactB64")
    feature_keys: List[str] = Field(alias="featureKeys")
    rows: List[PredictRow]

class PredictionItem(BaseModel):
    id: Any
    y: float

class PredictResponse(BaseModel):
    predictions: List[PredictionItem]

class ExplainRow(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    id: Any
    features: Dict[str, float]

class ExplainRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    model_artifact_b64: str = Field(alias="modelArtifactB64")
    feature_keys: List[str] = Field(alias="featureKeys")
    mode: str = Field(default="GLOBAL")
    rows: List[ExplainRow]

# ── Endpoints ────────────────────────────────────────────────────────────────

@app.get("/")
def root():
    return {
        "service": "MarketSim Quant AI Stress & Sentiment Engine",
        "status": "UP",
        "health": "/health",
        "version": "2.1.0",
    }

@app.get("/health")
def health():
    return {
        "status": "UP",
        "service": "ai-stress-testing",
        "stateless": True,
        "version": "2.1.0",
        "token_protected": bool(os.getenv("AI_SERVICE_TOKEN", "").strip()),
        "supported_models": ["RANDOM_FOREST", "GRADIENT_BOOSTING", "RIDGE", "EXTRA_TREES", "ELASTIC_NET"],
    }

@app.post("/train", response_model=TrainResponse, dependencies=[Depends(verify_internal_token)])
def train_model(req: TrainRequest):
    if not req.rows or len(req.rows) < 3:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Le dataset doit contenir au minimum 3 observations pour entraîner un modèle."
        )
    if not req.feature_keys:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Aucune feature spécifiée pour l'entraînement."
        )

    normalized_model_type = normalize_model_type(req.model_type)

    # 1. Build DataFrame
    rows_data = []
    targets = []
    for r in req.rows:
        feat_dict = {f: float(r.features.get(f, 0.0)) for f in req.feature_keys}
        rows_data.append(feat_dict)
        targets.append(float(r.target))

    X_df = pd.DataFrame(rows_data, columns=req.feature_keys).fillna(0.0)
    y = np.array(targets, dtype=float)

    # 2. Train-test split
    if len(X_df) >= 8:
        X_train, X_test, y_train, y_test = train_test_split(X_df, y, test_size=0.25, random_state=42)
    else:
        X_train, X_test, y_train, y_test = X_df, X_df, y, y

    # 3. Fit requested estimator on training split
    eval_model = build_regressor(normalized_model_type)
    eval_model.fit(X_train, y_train)

    # 4. Evaluate out-of-sample metrics
    y_pred = eval_model.predict(X_test)
    mae = float(mean_absolute_error(y_test, y_pred))
    mse = float(mean_squared_error(y_test, y_pred))
    rmse = float(np.sqrt(mse))
    r2 = float(r2_score(y_test, y_pred)) if len(y_test) > 1 else 1.0

    metrics = {
        "rmse": round(rmse, 4),
        "mae": round(mae, 4),
        "r2": round(r2, 4),
    }

    # 5. Refit a clean instance on full dataset for production stress simulations
    final_model = build_regressor(normalized_model_type)
    final_model.fit(X_df, y)

    # 6. Feature importances (supports tree feature_importances_ AND standardized linear coef_)
    importances = extract_feature_importances(final_model, X_df)
    feat_imp = [
        {"feature": f, "importance": round(float(imp), 4)}
        for f, imp in zip(req.feature_keys, importances)
    ]
    feat_imp.sort(key=lambda x: x["importance"], reverse=True)

    # 7. Serialize fitted model artifact to base64
    bio = io.BytesIO()
    joblib.dump(final_model, bio, compress=3)
    artifact_b64 = base64.b64encode(bio.getvalue()).decode("utf-8")

    return TrainResponse(
        modelType=normalized_model_type,
        modelArtifactB64=artifact_b64,
        metrics=metrics,
        featureImportance=feat_imp,
    )

@app.post("/predict", response_model=PredictResponse, dependencies=[Depends(verify_internal_token)])
def predict(req: PredictRequest):
    if not req.model_artifact_b64:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="modelArtifactB64 est requis."
        )

    try:
        raw_bytes = base64.b64decode(req.model_artifact_b64)
        model = joblib.load(io.BytesIO(raw_bytes))
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Impossible de désérialiser le modèle : {e}"
        )

    if not req.rows:
        return PredictResponse(predictions=[])

    rows_data = []
    ids = []
    for r in req.rows:
        feat_dict = {f: float(r.features.get(f, 0.0)) for f in req.feature_keys}
        rows_data.append(feat_dict)
        ids.append(r.id)

    X_df = pd.DataFrame(rows_data, columns=req.feature_keys).fillna(0.0)
    preds = model.predict(X_df)

    items = [
        PredictionItem(id=row_id, y=round(float(p), 6))
        for row_id, p in zip(ids, preds)
    ]
    return PredictResponse(predictions=items)

@app.post("/explain", dependencies=[Depends(verify_internal_token)])
def explain(req: ExplainRequest):
    if not req.model_artifact_b64:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="modelArtifactB64 est requis."
        )

    try:
        raw_bytes = base64.b64decode(req.model_artifact_b64)
        model = joblib.load(io.BytesIO(raw_bytes))
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Impossible de désérialiser le modèle : {e}"
        )

    rows_data = []
    ids = []
    for r in req.rows:
        feat_dict = {f: float(r.features.get(f, 0.0)) for f in req.feature_keys}
        rows_data.append(feat_dict)
        ids.append(r.id)

    X_df = pd.DataFrame(rows_data, columns=req.feature_keys).fillna(0.0)
    result = compute_xai(model, req.feature_keys, X_df, ids=ids, mode=req.mode)
    return result

# ── Sentiment Analysis & XAI (Étape 6) ────────────────────────────────────────

from sentiment_analyzer import analyze_single_text

class SentimentItemInput(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    id: str
    text: str

class SentimentAnalyzeRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    model: str = "FINBERT"
    items: List[SentimentItemInput]
    with_explanation: bool = Field(default=True, alias="withExplanation")
    top_k: int = Field(default=8, alias="topK")

class SentimentResultItem(BaseModel):
    id: str
    label: str
    scores: Dict[str, float]
    explanation: Optional[Dict[str, Any]] = None

class SentimentAnalyzeResponse(BaseModel):
    results: List[SentimentResultItem]

@app.post("/sentiment/analyze", response_model=SentimentAnalyzeResponse, dependencies=[Depends(verify_internal_token)])
def analyze_sentiment_endpoint(req: SentimentAnalyzeRequest):
    if not req.items:
        return SentimentAnalyzeResponse(results=[])

    results = []
    for item in req.items:
        analysis = analyze_single_text(
            text=item.text,
            model_name=req.model,
            with_explanation=req.with_explanation,
            top_k=req.top_k
        )
        results.append(SentimentResultItem(
            id=str(item.id),
            label=analysis["label"],
            scores=analysis["scores"],
            explanation=analysis["explanation"]
        ))

    return SentimentAnalyzeResponse(results=results)

import csv
import os
from fastapi import HTTPException

from main import (
    ExplainRequest,
    ExplainRow,
    PredictRequest,
    PredictRow,
    TrainRequest,
    TrainRow,
    explain,
    predict,
    train_model,
)


def load_real_bank_dataset():
    csv_path = os.path.join(
        os.path.dirname(__file__),
        "..",
        "backend",
        "src",
        "main",
        "resources",
        "templates",
        "stress_template.csv",
    )
    feature_keys = [
        "cet1_ratio",
        "npl_ratio",
        "roa",
        "roe",
        "lcr",
        "nsfr",
        "loan_growth",
        "deposit_growth",
        "interest_rate",
        "inflation_rate",
        "gdp_growth",
        "unemployment_rate",
        "fx_change",
    ]
    rows = []
    with open(csv_path, newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            feats = {k: float(row[k]) for k in feature_keys}
            rows.append(TrainRow(features=feats, target=float(row["expected_loss"])))
    return feature_keys, rows


def run_verification():
    feature_keys, rows = load_real_bank_dataset()
    assert len(rows) > 100, f"Expected >100 rows in stress_template.csv, got {len(rows)}"

    algos = ["RANDOM_FOREST", "GRADIENT_BOOSTING", "RIDGE"]
    results = {}

    for algo in algos:
        train_resp = train_model(
            TrainRequest(
                modelType=algo,
                featureKeys=feature_keys,
                targetKey="expected_loss",
                rows=rows,
            )
        )
        assert train_resp.model_type == algo
        metrics = train_resp.metrics
        feat_imp = train_resp.feature_importance
        assert len(feat_imp) == len(feature_keys)
        imp_vals = [item.importance for item in feat_imp]
        assert max(imp_vals) - min(imp_vals) > 0.05, f"{algo} importances look uniform: {feat_imp}"

        # Predict on first 5 rows
        pred_rows = [
            PredictRow(id=idx + 1, features=rows[idx].features) for idx in range(5)
        ]
        pred_resp = predict(
            PredictRequest(
                modelArtifactB64=train_resp.model_artifact_b64,
                featureKeys=feature_keys,
                rows=pred_rows,
            )
        )
        preds = [p.y for p in pred_resp.predictions]

        # Explain LOCAL on first 5 rows
        exp_rows = [
            ExplainRow(id=idx + 1, features=rows[idx].features) for idx in range(5)
        ]
        xai = explain(
            ExplainRequest(
                modelArtifactB64=train_resp.model_artifact_b64,
                featureKeys=feature_keys,
                mode="LOCAL",
                rows=exp_rows,
            )
        )
        assert len(xai["global"]) == len(feature_keys)
        assert len(xai["local"]) == 5
        local0 = xai["local"][0]
        assert "base_value" in local0 and "predicted_value" in local0
        sum_shap = local0["base_value"] + sum(c["contribution"] for c in local0["contributions"])
        assert abs(sum_shap - local0["predicted_value"]) < 0.02, (
            f"{algo} SHAP additivity mismatch: base+sum={sum_shap:.6f} vs pred={local0['predicted_value']:.6f}"
        )

        results[algo] = {
            "metrics": metrics,
            "top_feature": feat_imp[0],
            "preds_sample": preds[:3],
        }
        print(
            f"[{algo:17s}] MAE={metrics['mae']:.4f} | RMSE={metrics['rmse']:.4f} | R2={metrics['r2']:.4f} "
            f"| TopFeat={feat_imp[0].feature}({feat_imp[0].importance:.3f}) "
            f"| Preds={preds[:3]} | SHAP_sum={sum_shap:.4f} vs pred={local0['predicted_value']:.4f}"
        )

    # Assert all 3 algorithms produce distinct metrics & predictions
    maes = {results[a]["metrics"]["mae"] for a in algos}
    r2s = {results[a]["metrics"]["r2"] for a in algos}
    preds_set = {tuple(results[a]["preds_sample"]) for a in algos}
    assert len(maes) == 3, f"Expected 3 distinct MAE values, got {maes}"
    assert len(r2s) == 3, f"Expected 3 distinct R2 values, got {r2s}"
    assert len(preds_set) == 3, f"Expected 3 distinct prediction vectors, got {preds_set}"

    # Assert unknown modelType raises HTTP 400 (never silently falls back!)
    raised_400 = False
    try:
        train_model(
            TrainRequest(
                modelType="UNKNOWN_ALGO",
                featureKeys=feature_keys,
                targetKey="expected_loss",
                rows=rows[:20],
            )
        )
    except HTTPException as ex:
        raised_400 = ex.status_code == 400
    assert raised_400, "Expected HTTPException(400) for unknown modelType"
    print("ALL CHECKS PASSED: 3 distinct estimators, distinct metrics, accurate SHAP, strict validation!")


if __name__ == "__main__":
    run_verification()

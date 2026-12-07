import numpy as np
import pandas as pd
from typing import List, Dict, Any, Tuple
from sklearn.pipeline import Pipeline


def _unwrap_estimator(model: Any) -> Tuple[Any, Any]:
    """
    Returns (preprocessor_or_None, final_estimator).
    Handles both bare scikit-learn estimators (RF, GBR, Ridge) and Pipelines (StandardScaler + Ridge).
    """
    if isinstance(model, Pipeline):
        estimator = model.steps[-1][1]
        preprocessor = model[:-1] if len(model.steps) > 1 else None
        return preprocessor, estimator
    return None, model


def extract_feature_importances(model: Any, X_df: pd.DataFrame) -> np.ndarray:
    """
    Extracts normalized non-negative feature importances summing to 1.0 for both
    tree-based estimators (feature_importances_) and linear estimators (standardized |coef_|).
    """
    n_features = X_df.shape[1]
    if n_features == 0:
        return np.array([], dtype=float)

    preprocessor, estimator = _unwrap_estimator(model)

    if hasattr(estimator, "feature_importances_"):
        raw = np.abs(np.asarray(estimator.feature_importances_, dtype=float))
    elif hasattr(estimator, "coef_"):
        coefs = np.abs(np.ravel(np.asarray(estimator.coef_, dtype=float)))
        if preprocessor is not None:
            # Features entering the linear estimator are already standardized by StandardScaler
            raw = coefs
        else:
            stds = X_df.values.std(axis=0)
            stds = np.where(stds == 0, 1.0, stds)
            raw = coefs * stds
    else:
        raw = np.ones(n_features, dtype=float)

    total = float(np.sum(raw))
    if total > 0:
        return raw / total
    return np.ones(n_features, dtype=float) / n_features


def _compute_linear_shap(
    model: Any, X_df: pd.DataFrame
) -> Tuple[np.ndarray, float]:
    """
    Computes exact analytical Shapley values for linear regressors (Ridge / ElasticNet / Pipeline):
      phi_j(x) = w_j * (z_j - E[z_j]),  so  E[f(X)] + sum_j phi_j(x) == f(x) exactly.
    """
    preprocessor, estimator = _unwrap_estimator(model)
    Z = preprocessor.transform(X_df) if preprocessor is not None else X_df.values
    Z = np.asarray(Z, dtype=float)
    coefs = np.ravel(np.asarray(estimator.coef_, dtype=float))
    intercept = float(np.ravel(np.asarray(estimator.intercept_, dtype=float))[0])

    z_mean = Z.mean(axis=0)
    expected_value = float(intercept + np.dot(coefs, z_mean))
    shap_matrix = (Z - z_mean) * coefs
    return shap_matrix, expected_value


def compute_xai(
    model: Any,
    feature_keys: List[str],
    X_df: pd.DataFrame,
    ids: List[Any],
    mode: str = "GLOBAL",
) -> Dict[str, Any]:
    """
    Computes Explainable AI (XAI) metrics:
      - Tree models (RandomForest, GradientBoosting, ExtraTrees): SHAP TreeExplainer
      - Linear models (Ridge, ElasticNet, Pipeline): exact analytical linear Shapley values
      - Graceful deterministic fallback if needed.
    """
    n_samples, n_features = X_df.shape
    feature_names = list(feature_keys)

    shap_matrix = None
    predictions = np.asarray(model.predict(X_df), dtype=float) if n_samples > 0 else np.array([], dtype=float)
    expected_value = float(np.mean(predictions)) if n_samples > 0 else 0.0

    preprocessor, estimator = _unwrap_estimator(model)

    if n_samples > 0:
        if hasattr(estimator, "coef_") and not hasattr(estimator, "feature_importances_"):
            try:
                shap_matrix, expected_value = _compute_linear_shap(model, X_df)
            except Exception:
                shap_matrix = None
        else:
            try:
                import shap

                X_for_explainer = preprocessor.transform(X_df) if preprocessor is not None else X_df
                explainer = shap.TreeExplainer(estimator)
                sv = explainer.shap_values(X_for_explainer)
                if hasattr(sv, "values"):
                    shap_matrix = np.asarray(sv.values, dtype=float)
                else:
                    shap_matrix = np.asarray(sv, dtype=float)

                if hasattr(explainer, "expected_value"):
                    ev = explainer.expected_value
                    if isinstance(ev, (list, np.ndarray)):
                        expected_value = float(np.ravel(ev)[0])
                    else:
                        expected_value = float(ev)
            except Exception:
                shap_matrix = None

        if shap_matrix is None or shap_matrix.ndim != 2:
            # Deterministic fallback using real model feature importances
            importances = extract_feature_importances(model, X_df)
            feat_means = X_df.values.mean(axis=0)
            feat_stds = X_df.values.std(axis=0)
            feat_stds = np.where(feat_stds == 0, 1.0, feat_stds)
            z_scores = (X_df.values - feat_means) / feat_stds

            raw_contrib = z_scores * importances
            row_sums = np.abs(raw_contrib).sum(axis=1, keepdims=True)
            row_sums = np.where(row_sums == 0, 1.0, row_sums)

            pred_deltas = (predictions - expected_value)[:, np.newaxis]
            shap_matrix = (raw_contrib / row_sums) * pred_deltas
    else:
        shap_matrix = np.zeros((0, n_features), dtype=float)

    # 1. Global Importance
    mean_abs_shap = np.abs(shap_matrix).mean(axis=0) if n_samples > 0 else np.zeros(n_features)
    total_importance = float(np.sum(mean_abs_shap))
    if total_importance > 0:
        normalized_importance = mean_abs_shap / total_importance
    else:
        normalized_importance = extract_feature_importances(model, X_df) if n_features > 0 else np.array([])

    global_list = []
    for idx, f_name in enumerate(feature_names):
        global_list.append({
            "feature": f_name,
            "mean_abs_shap": round(float(mean_abs_shap[idx]), 6),
            "importance": round(float(normalized_importance[idx]), 4),
        })
    global_list.sort(key=lambda x: x["importance"], reverse=True)

    result: Dict[str, Any] = {
        "global": global_list,
        "global_importance": global_list,
        "local": [],
        "local_explanations": [],
    }

    if mode.upper() == "GLOBAL" or n_samples == 0:
        return result

    # 2. Local Explanations
    local_list = []
    for row_idx in range(n_samples):
        row_id = ids[row_idx] if row_idx < len(ids) else f"row_{row_idx}"
        output_val = float(predictions[row_idx])
        contributions = []
        for feat_idx, f_name in enumerate(feature_names):
            val = float(X_df.iloc[row_idx, feat_idx])
            contrib = float(shap_matrix[row_idx, feat_idx])
            contributions.append({
                "feature": f_name,
                "value": round(val, 4),
                "contribution": round(contrib, 6),
            })
        contributions.sort(key=lambda c: abs(c["contribution"]), reverse=True)
        local_list.append({
            "id": str(row_id),
            "baseValue": round(expected_value, 6),
            "base_value": round(expected_value, 6),
            "outputValue": round(output_val, 6),
            "predicted_value": round(output_val, 6),
            "contributions": contributions,
        })

    result["local"] = local_list
    result["local_explanations"] = local_list
    return result

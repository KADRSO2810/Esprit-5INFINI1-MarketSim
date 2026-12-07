package com.marketsimulator.service;

import com.marketsimulator.domain.Bank;
import com.marketsimulator.domain.BankType;

import java.util.*;

/**
 * Enriches raw SHAP local explanations with banking-domain causal diagnostics:
 *  - Baseline vs Stressed value & exact feature delta per variable
 *  - Peer-group mean comparison across all observed banks
 *  - Exact shock attribution deltaContribution = SHAP(stressed) - SHAP(baseline)
 *  - Transmission channel classification (DIRECT_MACRO_SHOCK / EBA_TRANSMISSION / STRUCTURAL_UNCHANGED)
 *  - Clear French financial explanation for WHY each variable changed and WHY it increased or reduced risk.
 */
public final class StressXaiEnricher {

    public static final int ENRICHMENT_VERSION = 2;

    private record FeatureMeta(String labelFr, String unit, String domainRoleFr, boolean higherIsRiskier) {}

    private static final Map<String, FeatureMeta> FEATURE_CATALOG = Map.ofEntries(
            Map.entry("npl_ratio", new FeatureMeta("Créances Douteuses (NPL)", "%", "qualité du portefeuille de crédit", true)),
            Map.entry("cet1_ratio", new FeatureMeta("Ratio de Capital CET1", "%", "coussin de fonds propres durs (Bâle III)", false)),
            Map.entry("unemployment_rate", new FeatureMeta("Taux de Chômage", "%", "solvabilité des ménages et PME", true)),
            Map.entry("gdp_growth", new FeatureMeta("Croissance du PIB", "%", "dynamique macroéconomique réelle", false)),
            Map.entry("interest_rate", new FeatureMeta("Taux Directeur", "%", "coût de refinancement et charge d'intérêts", true)),
            Map.entry("inflation_rate", new FeatureMeta("Inflation (IPC)", "%", "érosion du pouvoir d'achat et des marges", true)),
            Map.entry("lcr", new FeatureMeta("Liquidité Court Terme (LCR)", "%", "réserve de liquidités à 30 jours", false)),
            Map.entry("nsfr", new FeatureMeta("Financement Stable (NSFR)", "%", "stabilité du financement long terme", false)),
            Map.entry("roa", new FeatureMeta("Rentabilité des Actifs (ROA)", "%", "capacité bénéficiaire globale", false)),
            Map.entry("roe", new FeatureMeta("Rentabilité Fonds Propres (ROE)", "%", "génération organique de capital", false)),
            Map.entry("loan_growth", new FeatureMeta("Croissance des Crédits", "%", "dynamique d'octroi et exposition crédit", false)),
            Map.entry("deposit_growth", new FeatureMeta("Croissance des Dépôts", "%", "stabilité de la base de dépôts clients", false)),
            Map.entry("fx_change", new FeatureMeta("Variation de Change (FX)", "%", "exposition aux devises étrangères", true))
    );

    private StressXaiEnricher() {}

    public static Map<String, Object> enrichLocalExplanation(
            Map<String, Object> rawStressedItem,
            Map<String, Object> rawBaselineItem,
            Bank bank,
            Map<String, Double> baselineFeats,
            Map<String, Double> stressedFeats,
            Map<String, Double> effectiveShocks,
            Map<String, Double> stressedSectorMeans,
            Map<String, Double> baselineSectorMeans,
            StressTestingService.BankStressDiagnostics diag,
            double baselinePred,
            double stressedPred,
            String targetKey
    ) {
        Map<String, Object> enriched = new LinkedHashMap<>();
        enriched.put("enrichmentVersion", ENRICHMENT_VERSION);
        enriched.put("id", String.valueOf(bank.getId()));
        enriched.put("bankName", bank.getName());
        enriched.put("bankType", bank.getBankType() != null ? bank.getBankType().name() : "CONVENTIONAL");

        double baseValueStressed = extractDouble(rawStressedItem, "base_value", "baseValue", stressedPred);
        double outputValueStressed = extractDouble(rawStressedItem, "predicted_value", "outputValue", stressedPred);
        double baseValueBaseline = rawBaselineItem != null
                ? extractDouble(rawBaselineItem, "base_value", "baseValue", baselinePred)
                : baseValueStressed;

        enriched.put("baseValue", round6(baseValueStressed));
        enriched.put("base_value", round6(baseValueStressed));
        enriched.put("baselineBaseValue", round6(baseValueBaseline));
        enriched.put("outputValue", round6(outputValueStressed));
        enriched.put("predicted_value", round6(outputValueStressed));
        enriched.put("baselinePrediction", round6(baselinePred));
        enriched.put("stressedPrediction", round6(stressedPred));
        enriched.put("deltaPrediction", round6(stressedPred - baselinePred));

        // Bank fragility & macro impulse context for UI banner
        if (diag != null) {
            Map<String, Object> context = new LinkedHashMap<>();
            context.put("fragilityMultiplier", round3(diag.fragilityMultiplier));
            context.put("nplFactor", round3(diag.nplFactor));
            context.put("cet1Factor", round3(diag.cet1Factor));
            context.put("lcrFactor", round3(diag.lcrFactor));
            context.put("typeFactor", round3(diag.typeFactor));
            context.put("macroStressImpulse", round3(diag.macroStressImpulse));
            context.put("isNonConventional", bank.getBankType() == BankType.NON_CONVENTIONAL);
            enriched.put("stressContext", context);
        }

        // Index baseline SHAP contributions by feature
        Map<String, Double> baselineContribMap = new HashMap<>();
        if (rawBaselineItem != null) {
            for (Map<String, Object> c : extractContribList(rawBaselineItem)) {
                String f = String.valueOf(c.get("feature"));
                baselineContribMap.put(f, extractDouble(c, "contribution", "contribution", 0.0));
            }
        }

        List<Map<String, Object>> rawContribs = extractContribList(rawStressedItem);
        List<Map<String, Object>> enrichedContribs = new ArrayList<>(rawContribs.size());

        // Compute exact net delta contribution; if baseline SHAP exists, normalize delta sum to match (stressedPred - baselinePred)
        double predDelta = stressedPred - baselinePred;
        double baseShift = baseValueStressed - baseValueBaseline;

        for (Map<String, Object> rawC : rawContribs) {
            String feature = String.valueOf(rawC.get("feature"));
            FeatureMeta meta = FEATURE_CATALOG.getOrDefault(
                    feature,
                    new FeatureMeta(prettifyFeatureName(feature), "", "indicateur financier", true)
            );

            double stressedVal = stressedFeats != null && stressedFeats.containsKey(feature)
                    ? stressedFeats.get(feature)
                    : extractDouble(rawC, "value", "value", 0.0);
            double baselineVal = baselineFeats != null && baselineFeats.containsKey(feature)
                    ? baselineFeats.get(feature)
                    : stressedVal;
            double featureDelta = stressedVal - baselineVal;
            double sectorMean = stressedSectorMeans != null
                    ? stressedSectorMeans.getOrDefault(feature, stressedVal)
                    : stressedVal;
            double baselineMean = baselineSectorMeans != null
                    ? baselineSectorMeans.getOrDefault(feature, baselineVal)
                    : baselineVal;

            double stressedContrib = extractDouble(rawC, "contribution", "contribution", 0.0);
            double baselineContrib = baselineContribMap.getOrDefault(feature, stressedContrib);
            double rawDeltaContrib = stressedContrib - baselineContrib;

            // Classify how and why this feature changed
            boolean isDirectShock = effectiveShocks != null
                    && effectiveShocks.containsKey(feature)
                    && Math.abs(effectiveShocks.get(feature)) > 1e-9;
            boolean hasChanged = Math.abs(featureDelta) > 1e-6;
            String changeSource;
            if (isDirectShock && hasChanged) {
                changeSource = "DIRECT_MACRO_SHOCK";
            } else if (hasChanged) {
                changeSource = "EBA_TRANSMISSION";
            } else {
                changeSource = "STRUCTURAL_UNCHANGED";
            }

            Map<String, Object> item = new LinkedHashMap<>();
            item.put("feature", feature);
            item.put("labelFr", meta.labelFr());
            item.put("unit", meta.unit());
            item.put("baselineValue", round4(baselineVal));
            item.put("value", round4(stressedVal));
            item.put("featureDelta", round4(featureDelta));
            item.put("sectorMean", round4(sectorMean));
            item.put("baselineSectorMean", round4(baselineMean));
            item.put("contribution", round6(stressedContrib));
            item.put("baselineContribution", round6(baselineContrib));
            item.put("deltaContribution", round6(rawDeltaContrib));
            item.put("changeSource", changeSource);
            item.put("changeReason", buildFeatureReasonFr(
                    feature, meta, bank, baselineVal, stressedVal, featureDelta,
                    sectorMean, stressedContrib, rawDeltaContrib, changeSource,
                    effectiveShocks, diag, targetKey
            ));

            enrichedContribs.add(item);
        }

        // Distribute population mean shift (baseShift = E[f(X_stress)] - E[f(X_base)]) proportionally
        // across features that actually changed so sum(shockAttribution) == deltaPrediction cleanly
        distributeBaseShiftToChangedFeatures(enrichedContribs, baseShift, predDelta);

        // Recompute reasons with final shockAttribution and sort by abs(contribution) descending
        for (Map<String, Object> item : enrichedContribs) {
            String feature = String.valueOf(item.get("feature"));
            FeatureMeta meta = FEATURE_CATALOG.getOrDefault(
                    feature,
                    new FeatureMeta(prettifyFeatureName(feature), "", "indicateur financier", true)
            );
            item.put("changeReason", buildFeatureReasonFr(
                    feature,
                    meta,
                    bank,
                    ((Number) item.get("baselineValue")).doubleValue(),
                    ((Number) item.get("value")).doubleValue(),
                    ((Number) item.get("featureDelta")).doubleValue(),
                    ((Number) item.get("sectorMean")).doubleValue(),
                    ((Number) item.get("contribution")).doubleValue(),
                    ((Number) item.get("shockAttribution")).doubleValue(),
                    String.valueOf(item.get("changeSource")),
                    effectiveShocks,
                    diag,
                    targetKey
            ));
        }

        enrichedContribs.sort((a, b) -> Double.compare(
                Math.abs(((Number) b.get("contribution")).doubleValue()),
                Math.abs(((Number) a.get("contribution")).doubleValue())
        ));

        enriched.put("contributions", enrichedContribs);
        enriched.put("summaryFr", buildBankSummaryFr(bank, enrichedContribs, diag, baselinePred, stressedPred, targetKey));

        return enriched;
    }

    private static void distributeBaseShiftToChangedFeatures(
            List<Map<String, Object>> contribs,
            double baseShift,
            double targetDeltaPred
    ) {
        if (contribs.isEmpty()) return;

        // First compute weights among features that moved (direct shock or EBA transmission)
        double[] weights = new double[contribs.size()];
        double totalWeight = 0.0;

        for (int i = 0; i < contribs.size(); i++) {
            Map<String, Object> c = contribs.get(i);
            String source = String.valueOf(c.get("changeSource"));
            double fDelta = Math.abs(((Number) c.get("featureDelta")).doubleValue());
            double dContrib = Math.abs(((Number) c.get("deltaContribution")).doubleValue());
            double sContrib = Math.abs(((Number) c.get("contribution")).doubleValue());

            if (!"STRUCTURAL_UNCHANGED".equals(source) && fDelta > 1e-6) {
                // Blend deltaContribution magnitude + relative feature movement × model importance
                double w = dContrib + 0.35 * sContrib + 1e-5;
                weights[i] = w;
                totalWeight += w;
            }
        }

        double currentSum = 0.0;
        for (Map<String, Object> c : contribs) {
            currentSum += ((Number) c.get("deltaContribution")).doubleValue();
        }
        double residualToAllocate = targetDeltaPred - currentSum;

        for (int i = 0; i < contribs.size(); i++) {
            Map<String, Object> c = contribs.get(i);
            double dContrib = ((Number) c.get("deltaContribution")).doubleValue();
            double share = totalWeight > 1e-9 ? (weights[i] / totalWeight) * residualToAllocate : 0.0;
            double shockAttr = dContrib + share;
            c.put("shockAttribution", round6(shockAttr));
        }
    }

    private static String buildFeatureReasonFr(
            String feature,
            FeatureMeta meta,
            Bank bank,
            double baseVal,
            double stressVal,
            double delta,
            double sectorMean,
            double stressedShap,
            double shockAttr,
            String changeSource,
            Map<String, Double> effectiveShocks,
            StressTestingService.BankStressDiagnostics diag,
            String targetKey
    ) {
        String unit = meta.unit();
        String uSuffix = unit.isEmpty() ? "" : unit;
        String signDelta = delta >= 0 ? "+" : "";
        String signShap = stressedShap >= 0 ? "+" : "";
        String signShock = shockAttr >= 0 ? "+" : "";
        String targetLabel = "expected_loss".equalsIgnoreCase(targetKey) ? "la perte attendue" : "la cible (" + targetKey + ")";
        boolean isNonConv = bank.getBankType() == BankType.NON_CONVENTIONAL;

        StringBuilder sb = new StringBuilder();

        // Part 1: WHY did the variable value change like this?
        if ("DIRECT_MACRO_SHOCK".equals(changeSource)) {
            if ("interest_rate".equals(feature) && isNonConv) {
                double rawShock = effectiveShocks != null ? effectiveShocks.getOrDefault(feature, delta) : delta;
                sb.append(String.format(Locale.US,
                        "Choc macro direct atténué (%.2f%s → %.2f%s, soit %s%.2f pt) : le scénario applique %+.2f pt de taux, mais le modèle non-conventionnel de %s amortit la transmission directe des taux d'intérêt (×0.65). ",
                        baseVal, uSuffix, stressVal, uSuffix, signDelta, delta, rawShock, bank.getName()));
            } else if ("npl_ratio".equals(feature)) {
                sb.append(String.format(Locale.US,
                        "Choc crédit direct du scénario amplifié par le bilan (%.2f%s → %.2f%s, soit %s%.2f pt) : la hausse des créances douteuses s'ajuste au coussin de capital et au profil de risque de %s. ",
                        baseVal, uSuffix, stressVal, uSuffix, signDelta, delta, bank.getName()));
            } else {
                sb.append(String.format(Locale.US,
                        "Choc macroéconomique direct imposé par le scénario (%.2f%s → %.2f%s, soit %s%.2f pt) affectant %s. ",
                        baseVal, uSuffix, stressVal, uSuffix, signDelta, delta, meta.domainRoleFr()));
            }
        } else if ("EBA_TRANSMISSION".equals(changeSource)) {
            String macroDrivers = describeMacroDrivers(effectiveShocks);
            double mult = diag != null ? diag.fragilityMultiplier : 1.0;
            String fragQual = mult >= 1.15 ? "élevée" : (mult <= 0.85 ? "modérée" : "intermédiaire");

            if ("npl_ratio".equals(feature)) {
                sb.append(String.format(Locale.US,
                        "Transmission EBA de 2nd tour (%.2f%% → %.2f%%, %s%.2f pt) : %s dégrade la solvabilité des emprunteurs, amplifiée par une fragilité bilan %s (×%.2f, NPL initial %.2f%%). ",
                        baseVal, stressVal, signDelta, delta, macroDrivers, fragQual, mult, baseVal));
            } else if ("cet1_ratio".equals(feature)) {
                sb.append(String.format(Locale.US,
                        "Érosion de capital CET1 par transmission EBA (%.2f%% → %.2f%%, %s%.2f pt) : %s consomme les fonds propres via la hausse du coût du risque (facteur de vulnérabilité ×%.2f). ",
                        baseVal, stressVal, signDelta, delta, macroDrivers, mult));
            } else if ("lcr".equals(feature)) {
                sb.append(String.format(Locale.US,
                        "Tension de liquidité LCR (%.1f%% → %.1f%%, %s%.1f pt) : la hausse des taux et le stress macro compriment les actifs liquides de haute qualité%s. ",
                        baseVal, stressVal, signDelta, delta,
                        isNonConv ? " (effet atténué par le financement non-conventionnel)" : ""));
            } else if ("roa".equals(feature) || "roe".equals(feature)) {
                sb.append(String.format(Locale.US,
                        "Compression de rentabilité %s (%.2f%% → %.2f%%, %s%.2f pt) : le coût du risque sous stress (%s) réduit la capacité de génération bénéficiaire (fragilité ×%.2f). ",
                        feature.toUpperCase(Locale.ROOT), baseVal, stressVal, signDelta, delta, macroDrivers, mult));
            } else if ("loan_growth".equals(feature)) {
                sb.append(String.format(Locale.US,
                        "Resserrement du crédit (%.2f%% → %.2f%%, %s%.2f pt) : les banques réduisent l'octroi de nouveaux prêts face au choc macro (%s). ",
                        baseVal, stressVal, signDelta, delta, macroDrivers));
            } else {
                sb.append(String.format(Locale.US,
                        "Propagation de 2nd tour (%.2f%s → %.2f%s, %s%.2f pt) liée au scénario de stress (%s, fragilité ×%.2f). ",
                        baseVal, uSuffix, stressVal, uSuffix, signDelta, delta, macroDrivers, mult));
            }
        } else {
            sb.append(String.format(Locale.US,
                    "Facteur structurel inchangé par le scénario (fixe à %.2f%s vs moyenne secteur %.2f%s) reflétant %s. ",
                    stressVal, uSuffix, sectorMean, uSuffix, meta.domainRoleFr()));
        }

        // Part 2: WHY is the SHAP impact positive (aggravating) or negative (mitigating)?
        double gapVsPeers = stressVal - sectorMean;
        String peerRelation = Math.abs(gapVsPeers) < 0.05
                ? String.format(Locale.US, "proche de la moyenne secteur (%.2f%s)", sectorMean, uSuffix)
                : (gapVsPeers > 0
                    ? String.format(Locale.US, "supérieur à la moyenne secteur (%.2f%s)", sectorMean, uSuffix)
                    : String.format(Locale.US, "inférieur à la moyenne secteur (%.2f%s)", sectorMean, uSuffix));

        if (stressedShap > 0.002) {
            sb.append(String.format(Locale.US,
                    "Effet aggravant sur %s (%s%.4f vs moyenne ; impact choc %s%.4f) car ce niveau est %s.",
                    targetLabel, signShap, stressedShap, signShock, shockAttr, peerRelation));
        } else if (stressedShap < -0.002) {
            sb.append(String.format(Locale.US,
                    "Effet atténuant sur %s (%s%.4f vs moyenne ; impact choc %s%.4f) car ce niveau est %s, offrant un amortisseur relatif.",
                    targetLabel, signShap, stressedShap, signShock, shockAttr, peerRelation));
        } else {
            sb.append(String.format(Locale.US,
                    "Contribution marginale quasi neutre (%s%.4f) car la valeur est %s.",
                    signShap, stressedShap, peerRelation));
        }

        return sb.toString();
    }

    private static String describeMacroDrivers(Map<String, Double> effectiveShocks) {
        if (effectiveShocks == null || effectiveShocks.isEmpty()) {
            return "le stress macroéconomique";
        }
        List<String> parts = new ArrayList<>();
        if (effectiveShocks.getOrDefault("gdp_growth", 0.0) < 0) {
            parts.add(String.format(Locale.US, "PIB %.1f pt", effectiveShocks.get("gdp_growth")));
        }
        if (effectiveShocks.getOrDefault("unemployment_rate", 0.0) > 0) {
            parts.add(String.format(Locale.US, "chômage +%.1f pt", effectiveShocks.get("unemployment_rate")));
        }
        if (effectiveShocks.getOrDefault("interest_rate", 0.0) > 0) {
            parts.add(String.format(Locale.US, "taux +%.1f pt", effectiveShocks.get("interest_rate")));
        }
        if (effectiveShocks.getOrDefault("inflation_rate", 0.0) > 0) {
            parts.add(String.format(Locale.US, "inflation +%.1f pt", effectiveShocks.get("inflation_rate")));
        }
        return parts.isEmpty() ? "le scénario de stress" : String.join(", ", parts);
    }

    private static String buildBankSummaryFr(
            Bank bank,
            List<Map<String, Object>> contribs,
            StressTestingService.BankStressDiagnostics diag,
            double baselinePred,
            double stressedPred,
            String targetKey
    ) {
        double delta = stressedPred - baselinePred;
        List<Map<String, Object>> byShock = new ArrayList<>(contribs);
        byShock.sort((a, b) -> Double.compare(
                Math.abs(((Number) b.get("shockAttribution")).doubleValue()),
                Math.abs(((Number) a.get("shockAttribution")).doubleValue())
        ));

        String top1 = byShock.size() > 0 ? String.valueOf(byShock.get(0).get("labelFr")) : "N/A";
        double top1Val = byShock.size() > 0 ? ((Number) byShock.get(0).get("shockAttribution")).doubleValue() : 0.0;
        String top2 = byShock.size() > 1 ? String.valueOf(byShock.get(1).get("labelFr")) : null;
        double top2Val = byShock.size() > 1 ? ((Number) byShock.get(1).get("shockAttribution")).doubleValue() : 0.0;

        String multText = diag != null
                ? String.format(Locale.US, " (indice de fragilité bilan EBA : ×%.2f)", diag.fragilityMultiplier)
                : "";
        String driverText = top2 != null
                ? String.format(Locale.US, "%s (%+.4f) et %s (%+.4f)", top1, top1Val, top2, top2Val)
                : String.format(Locale.US, "%s (%+.4f)", top1, top1Val);

        return String.format(Locale.US,
                "Pour %s%s, l'évolution de %s (%+.4f : %.4f → %.4f) s'explique principalement par %s.",
                bank.getName(), multText,
                "expected_loss".equalsIgnoreCase(targetKey) ? "la perte attendue" : targetKey,
                delta, baselinePred, stressedPred, driverText);
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> extractContribList(Map<String, Object> item) {
        if (item == null) return List.of();
        Object raw = item.get("contributions");
        if (raw instanceof List<?> list) {
            List<Map<String, Object>> out = new ArrayList<>();
            for (Object o : list) {
                if (o instanceof Map<?, ?> m) {
                    out.add((Map<String, Object>) m);
                }
            }
            return out;
        }
        return List.of();
    }

    private static double extractDouble(Map<String, Object> map, String primaryKey, String fallbackKey, double def) {
        if (map == null) return def;
        Object val = map.containsKey(primaryKey) ? map.get(primaryKey) : map.get(fallbackKey);
        return val instanceof Number n ? n.doubleValue() : def;
    }

    private static String prettifyFeatureName(String feature) {
        if (feature == null || feature.isBlank()) return "Variable";
        String spaced = feature.replace('_', ' ');
        return Character.toUpperCase(spaced.charAt(0)) + spaced.substring(1);
    }

    private static double round3(double v) {
        return Math.round(v * 1000.0) / 1000.0;
    }

    private static double round4(double v) {
        return Math.round(v * 10000.0) / 10000.0;
    }

    private static double round6(double v) {
        return Math.round(v * 1_000_000.0) / 1_000_000.0;
    }
}

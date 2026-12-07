package com.marketsimulator.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.domain.*;
import com.marketsimulator.dto.*;
import com.marketsimulator.repository.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class StressTestingService {

    private final BankRepository bankRepository;
    private final BankObservationRepository bankObservationRepository;
    private final StressModelRepository stressModelRepository;
    private final StressScenarioRepository stressScenarioRepository;
    private final StressRunRepository stressRunRepository;
    private final StressResultRepository stressResultRepository;
    private final XaiExplanationRepository xaiExplanationRepository;
    private final AiServiceClient aiServiceClient;
    private final ObjectMapper objectMapper;

    @Autowired(required = false)
    private UserRepository userRepository;

    @Value("${app.stress.max-local-xai-banks:100}")
    private int maxLocalXaiBanks;

    private static final Set<String> PERCENTAGE_POINT_KEYS = Set.of(
            "interest_rate", "inflation_rate", "gdp_growth", "unemployment_rate",
            "npl_ratio", "cet1_ratio", "roa", "roe", "loan_growth", "deposit_growth",
            "fx_change", "lcr", "nsfr"
    );

    // =========================================================================
    // 1. Modèles & Entraînement
    // =========================================================================

    @Transactional
    public StressModelDto trainModel(TrainModelRequest req, User user) {
        List<BankObservation> observations = bankObservationRepository.findAllWithBank();
        if (observations == null || observations.size() < 3) {
            throw new IllegalArgumentException("Impossible d'entraîner un modèle : au moins 3 observations bancaires sont requises en base. Veuillez d'abord importer un CSV.");
        }

        String targetKey = req.getTargetKey();
        List<String> featureKeys = req.getFeatureKeys();

        // Build training dataset
        List<Map<String, Object>> dataset = new ArrayList<>();
        Set<String> discoveredFeatures = new LinkedHashSet<>();

        for (BankObservation obs : observations) {
            try {
                Map<String, Object> featMap = objectMapper.readValue(obs.getFeaturesJson(), new TypeReference<>() {});
                Map<String, Object> targetMap = objectMapper.readValue(obs.getTargetJson(), new TypeReference<>() {});

                // Target value lookup
                Double targetVal = null;
                if (targetMap.containsKey(targetKey)) {
                    targetVal = ((Number) targetMap.get(targetKey)).doubleValue();
                } else if (featMap.containsKey(targetKey)) {
                    targetVal = ((Number) featMap.get(targetKey)).doubleValue();
                }

                if (targetVal == null) continue;

                Map<String, Double> numFeatures = new HashMap<>();
                for (Map.Entry<String, Object> entry : featMap.entrySet()) {
                    if (entry.getKey().equalsIgnoreCase(targetKey)) continue;
                    if (entry.getValue() instanceof Number) {
                        numFeatures.put(entry.getKey(), ((Number) entry.getValue()).doubleValue());
                        discoveredFeatures.add(entry.getKey());
                    }
                }

                Map<String, Object> row = new HashMap<>();
                row.put("features", numFeatures);
                row.put("target", targetVal);
                dataset.add(row);

            } catch (Exception e) {
                log.warn("Erreur lecture observation {}: {}", obs.getId(), e.getMessage());
            }
        }

        if (dataset.size() < 3) {
            throw new IllegalArgumentException("La variable cible '" + targetKey + "' est absente ou non numérique dans les observations importées.");
        }

        List<String> finalFeatures = (featureKeys != null && !featureKeys.isEmpty())
                ? featureKeys
                : new ArrayList<>(discoveredFeatures);

        // Call Python AI Service
        Map<String, Object> aiResponse = aiServiceClient.trainModel(
                req.getModelType(),
                targetKey,
                finalFeatures,
                dataset
        );

        String artifactB64 = (String) (aiResponse.containsKey("modelArtifactB64")
                ? aiResponse.get("modelArtifactB64")
                : aiResponse.get("model_artifact_b64"));
        if (artifactB64 == null) {
            artifactB64 = (String) aiResponse.get("model_id");
        }
        if (artifactB64 == null) {
            artifactB64 = "DUMMY_ARTIFACT_B64";
        }

        Map<String, Object> metrics = (Map<String, Object>) aiResponse.get("metrics");
        if (metrics == null) {
            metrics = new LinkedHashMap<>();
        }
        Object featImp = aiResponse.containsKey("featureImportance")
                ? aiResponse.get("featureImportance")
                : aiResponse.get("feature_importance");
        if (featImp != null) {
            metrics.put("featureImportance", featImp);
            metrics.put("feature_importance", featImp);
        }

        try {
            StressModel model = StressModel.builder()
                    .ownerUser(user)
                    .name(req.getName())
                    .modelType(req.getModelType() != null ? req.getModelType() : "RANDOM_FOREST")
                    .targetKey(targetKey)
                    .featureKeysJson(objectMapper.writeValueAsString(finalFeatures))
                    .modelArtifactB64(artifactB64)
                    .metricsJson(objectMapper.writeValueAsString(metrics))
                    .build();

            model = stressModelRepository.save(model);
            return toModelDto(model);
        } catch (Exception e) {
            log.error("Erreur persistance du modèle : {}", e.getMessage(), e);
            throw new RuntimeException("Erreur de persistance du modèle : " + e.getMessage(), e);
        }
    }

    @Transactional
    public StressModelDto trainModel(TrainModelRequest req) {
        User defaultUser = null;
        if (userRepository != null) {
            defaultUser = userRepository.findAll().stream().findFirst().orElse(null);
        }
        return trainModel(req, defaultUser);
    }

    public List<StressModelDto> listModels() {
        return stressModelRepository.findAllByOrderByCreatedAtDesc()
                .stream()
                .map(this::toModelDto)
                .collect(Collectors.toList());
    }

    @Transactional
    public Map<String, Object> deleteModel(Long modelId, User user) {
        StressModel model = stressModelRepository.findById(modelId)
                .orElseThrow(() -> new IllegalArgumentException("Modèle introuvable avec ID: " + modelId));

        boolean isAdmin = user != null && user.getRole() == Role.ADMIN;
        boolean isOwner = user != null && model.getOwnerUser() != null
                && model.getOwnerUser().getId().equals(user.getId());
        if (!isAdmin && !isOwner) {
            throw new IllegalArgumentException("Seul un administrateur ou le propriétaire peut supprimer ce modèle ML.");
        }

        List<StressRun> dependentRuns = stressRunRepository.findByModel(model);
        int deletedRuns = dependentRuns.size();
        for (StressRun r : dependentRuns) {
            deleteRunCascadeInternal(r);
        }
        stressRunRepository.flush();
        stressModelRepository.delete(model);
        log.info("Modèle ML supprimé id={} ('{}'), {} run(s) associé(s) supprimé(s).", modelId, model.getName(), deletedRuns);

        return Map.of(
                "deleted", true,
                "id", modelId,
                "name", model.getName(),
                "deletedRunsCount", deletedRuns
        );
    }

    // =========================================================================
    // 2. Scénarios
    // =========================================================================

    @Transactional
    public StressScenarioDto createScenario(CreateScenarioRequest req, User user) {
        try {
            StressScenario scenario = StressScenario.builder()
                    .name(req.getName())
                    .description(req.getDescription())
                    .shocksJson(objectMapper.writeValueAsString(req.getShocks()))
                    .ownerUser(user)
                    .build();

            scenario = stressScenarioRepository.save(scenario);
            return toScenarioDto(scenario);
        } catch (Exception e) {
            throw new RuntimeException("Erreur création de scénario : " + e.getMessage(), e);
        }
    }

    public List<StressScenarioDto> listScenarios() {
        return stressScenarioRepository.findAllByOrderByCreatedAtDesc()
                .stream()
                .map(this::toScenarioDto)
                .collect(Collectors.toList());
    }

    @Transactional
    public Map<String, Object> deleteScenario(Long scenarioId, User user) {
        StressScenario scenario = stressScenarioRepository.findById(scenarioId)
                .orElseThrow(() -> new IllegalArgumentException("Scénario introuvable avec ID: " + scenarioId));

        boolean isAdmin = user != null && user.getRole() == Role.ADMIN;
        boolean isOwner = user != null && scenario.getOwnerUser() != null
                && scenario.getOwnerUser().getId().equals(user.getId());
        if (!isAdmin && !isOwner) {
            throw new IllegalArgumentException("Vous n'êtes pas autorisé à supprimer ce scénario.");
        }

        List<StressRun> dependentRuns = stressRunRepository.findByScenario(scenario);
        int deletedRuns = dependentRuns.size();
        for (StressRun r : dependentRuns) {
            deleteRunCascadeInternal(r);
        }
        stressRunRepository.flush();
        stressScenarioRepository.delete(scenario);
        log.info("Scénario supprimé id={} ('{}'), {} run(s) associé(s) supprimé(s).", scenarioId, scenario.getName(), deletedRuns);

        return Map.of(
                "deleted", true,
                "id", scenarioId,
                "name", scenario.getName(),
                "deletedRunsCount", deletedRuns
        );
    }

    @Transactional
    public Map<String, Object> deleteRun(Long runId, User user) {
        StressRun run = stressRunRepository.findById(runId)
                .orElseThrow(() -> new IllegalArgumentException("Run introuvable avec ID: " + runId));

        boolean isAdmin = user != null && user.getRole() == Role.ADMIN;
        boolean isOwner = user != null && run.getUser() != null
                && run.getUser().getId().equals(user.getId());
        if (!isAdmin && !isOwner) {
            throw new IllegalArgumentException("Vous n'êtes pas autorisé à supprimer ce run de stress testing.");
        }

        deleteRunCascadeInternal(run);
        log.info("Stress run supprimé id={}.", runId);

        return Map.of(
                "deleted", true,
                "id", runId
        );
    }

    private void deleteRunCascadeInternal(StressRun run) {
        xaiExplanationRepository.deleteByRun(run);
        stressResultRepository.deleteByRun(run);
        stressRunRepository.delete(run);
    }

    // =========================================================================
    // 3. Exécution d'un Stress Test
    // =========================================================================

    @Transactional
    public StressRunDto launchRun(LaunchStressRunRequest req, User user) {
        StressScenario scenario = stressScenarioRepository.findById(req.getScenarioId())
                .orElseThrow(() -> new IllegalArgumentException("Scénario introuvable avec ID: " + req.getScenarioId()));

        StressModel model = stressModelRepository.findById(req.getModelId())
                .orElseThrow(() -> new IllegalArgumentException("Modèle introuvable avec ID: " + req.getModelId()));

        StressRun run = StressRun.builder()
                .ownerUser(user)
                .scenario(scenario)
                .model(model)
                .status(StressRunStatus.QUEUED)
                .build();

        run = stressRunRepository.save(run);

        // Async execution
        executeStressRunAsync(run.getId());

        return toRunDto(run);
    }

    @Async
    public void executeStressRunAsync(Long runId) {
        log.info("Début de l'exécution asynchrone du stress test runId={}", runId);
        Optional<StressRun> runOpt = stressRunRepository.findById(runId);
        if (runOpt.isEmpty()) return;

        StressRun run = runOpt.get();
        run.setStatus(StressRunStatus.RUNNING);
        run.setStartedAt(LocalDateTime.now());
        stressRunRepository.save(run);

        try {
            StressScenario scenario = run.getScenario();
            StressModel model = run.getModel();
            if (model == null) throw new IllegalStateException("Aucun modèle associé au run.");

            Map<String, Double> shocks = objectMapper.readValue(scenario.getShocksJson(), new TypeReference<>() {});
            List<String> featureKeys = objectMapper.readValue(model.getFeatureKeysJson(), new TypeReference<>() {});

            // Load latest observation for each bank
            List<BankObservation> latestObsList = bankObservationRepository.findLatestObservationPerBank();
            if (latestObsList.isEmpty()) {
                throw new IllegalStateException("Aucune observation bancaire en base de données pour exécuter le stress test.");
            }

            ScenarioRowsBundle bundle = buildScenarioRows(latestObsList, featureKeys, shocks);
            List<Map<String, Object>> baselineRows = bundle.baselineRows;
            List<Map<String, Object>> stressedRows = bundle.stressedRows;
            Map<Long, Bank> bankMap = bundle.bankMap;

            // Call AI predict for Baseline and Stressed using model artifact
            Map<Long, Double> baselinePreds = aiServiceClient.predict(model.getModelArtifactB64(), featureKeys, baselineRows);
            Map<Long, Double> stressedPreds = aiServiceClient.predict(model.getModelArtifactB64(), featureKeys, stressedRows);

            List<StressResult> resultsToSave = new ArrayList<>();

            for (Map<String, Object> bRow : baselineRows) {
                Long bankId = (Long) bRow.get("id");
                Bank bank = bankMap.get(bankId);
                Double baseVal = baselinePreds.getOrDefault(bankId, 0.0);
                Double stressVal = stressedPreds.getOrDefault(bankId, 0.0);
                Double deltaVal = stressVal - baseVal;

                BigDecimal riskScore = BigDecimal.valueOf(Math.max(0.0, deltaVal))
                        .setScale(6, RoundingMode.HALF_UP);

                StressResult res = StressResult.builder()
                        .run(run)
                        .bank(bank)
                        .baselinePred(BigDecimal.valueOf(baseVal).setScale(6, RoundingMode.HALF_UP))
                        .stressedPred(BigDecimal.valueOf(stressVal).setScale(6, RoundingMode.HALF_UP))
                        .deltaPred(BigDecimal.valueOf(deltaVal).setScale(6, RoundingMode.HALF_UP))
                        .riskScore(riskScore)
                        .build();

                resultsToSave.add(res);
            }

            stressResultRepository.saveAll(resultsToSave);

            // =================================================================
            // XAI Computations
            // =================================================================
            try {
                // 1. Global Explanation
                Map<String, Object> globalXai = aiServiceClient.explain(model.getModelArtifactB64(), featureKeys, "GLOBAL", stressedRows);
                XaiExplanation globalExp = XaiExplanation.builder()
                        .run(run)
                        .bank(null)
                        .explanationType("GLOBAL")
                        .contentJson(objectMapper.writeValueAsString(globalXai))
                        .build();
                xaiExplanationRepository.save(globalExp);

                // 2. Local Explanations for top impacted banks (enriched with baseline vs stress & causal reasons)
                List<Map<String, Object>> topStressedRows = stressedRows.stream()
                        .sorted((r1, r2) -> {
                            Long id1 = (Long) r1.get("id");
                            Long id2 = (Long) r2.get("id");
                            Double d1 = stressedPreds.getOrDefault(id1, 0.0) - baselinePreds.getOrDefault(id1, 0.0);
                            Double d2 = stressedPreds.getOrDefault(id2, 0.0) - baselinePreds.getOrDefault(id2, 0.0);
                            return Double.compare(Math.abs(d2), Math.abs(d1));
                        })
                        .limit(Math.max(1, maxLocalXaiBanks))
                        .collect(Collectors.toList());

                Set<Long> topIds = topStressedRows.stream()
                        .map(r -> (Long) r.get("id"))
                        .collect(Collectors.toSet());
                List<Map<String, Object>> topBaselineRows = baselineRows.stream()
                        .filter(r -> topIds.contains((Long) r.get("id")))
                        .collect(Collectors.toList());

                Map<String, Object> localXai = aiServiceClient.explain(model.getModelArtifactB64(), featureKeys, "LOCAL", topStressedRows);
                List<Map<String, Object>> localExplanations = extractLocalList(localXai);

                Map<Long, Map<String, Object>> baselineLocalByBank = new HashMap<>();
                try {
                    Map<String, Object> baseLocalXai = aiServiceClient.explain(model.getModelArtifactB64(), featureKeys, "LOCAL", topBaselineRows);
                    for (Map<String, Object> bItem : extractLocalList(baseLocalXai)) {
                        if (bItem.get("id") != null) {
                            baselineLocalByBank.put(Long.valueOf(bItem.get("id").toString()), bItem);
                        }
                    }
                } catch (Exception ex) {
                    log.debug("SHAP baseline optionnel indisponible pour runId={}: {}", runId, ex.getMessage());
                }

                if (localExplanations != null) {
                    for (Map<String, Object> item : localExplanations) {
                        if (item.get("id") == null) continue;
                        Long bId = Long.valueOf(item.get("id").toString());
                        Bank bank = bankMap.get(bId);
                        if (bank != null) {
                            Map<String, Object> enrichedItem = StressXaiEnricher.enrichLocalExplanation(
                                    item,
                                    baselineLocalByBank.get(bId),
                                    bank,
                                    bundle.baselineFeatsByBank.get(bId),
                                    bundle.stressedFeatsByBank.get(bId),
                                    bundle.effectiveShocks,
                                    bundle.stressedSectorMeans,
                                    bundle.baselineSectorMeans,
                                    bundle.diagnosticsByBank.get(bId),
                                    baselinePreds.getOrDefault(bId, 0.0),
                                    stressedPreds.getOrDefault(bId, 0.0),
                                    model.getTargetKey()
                            );
                            XaiExplanation localExp = XaiExplanation.builder()
                                    .run(run)
                                    .bank(bank)
                                    .explanationType("LOCAL")
                                    .contentJson(objectMapper.writeValueAsString(enrichedItem))
                                    .build();
                            xaiExplanationRepository.save(localExp);
                        }
                    }
                }
            } catch (Exception e) {
                log.warn("Erreur calcul XAI pour runId={}: {}", runId, e.getMessage());
            }

            run.setStatus(StressRunStatus.DONE);
            run.setFinishedAt(LocalDateTime.now());
            stressRunRepository.save(run);
            log.info("Stress test runId={} terminé avec succès.", runId);

        } catch (Exception e) {
            log.error("Erreur exécution stress test runId={}: {}", runId, e.getMessage(), e);
            run.setStatus(StressRunStatus.FAILED);
            run.setErrorMessage(e.getMessage());
            run.setFinishedAt(LocalDateTime.now());
            stressRunRepository.save(run);
        }
    }

    public List<StressRunDto> listUserRuns(User user) {
        return stressRunRepository.findAllByUserOrderByCreatedAtDesc(user)
                .stream()
                .map(this::toRunDto)
                .collect(Collectors.toList());
    }

    public StressRunDetailDto getRunDetail(Long runId, User user) {
        StressRun run = stressRunRepository.findById(runId)
                .orElseThrow(() -> new IllegalArgumentException("Run introuvable avec ID: " + runId));

        if (!run.getUser().getId().equals(user.getId()) && !user.getRole().equals(Role.ADMIN)) {
            throw new IllegalArgumentException("Accès non autorisé à ce run de stress testing.");
        }

        List<StressResult> results = stressResultRepository.findByRunOrderByRiskScoreDesc(run);
        StressRunDetailDto detail = toRunDetailDto(run);

        if (results.isEmpty()) {
            return detail;
        }

        // Aggregate KPIs
        List<Double> baselines = new ArrayList<>();
        List<Double> stresseds = new ArrayList<>();
        List<Double> deltas = new ArrayList<>();

        List<Double> convDeltas = new ArrayList<>();
        List<Double> nonConvDeltas = new ArrayList<>();
        List<Double> convBase = new ArrayList<>();
        List<Double> nonConvBase = new ArrayList<>();
        List<Double> convStress = new ArrayList<>();
        List<Double> nonConvStress = new ArrayList<>();

        double maxDelta = -Double.MAX_VALUE;
        String mostImpactedName = "";

        for (StressResult r : results) {
            double b = r.getBaselinePred() != null ? r.getBaselinePred().doubleValue() : 0.0;
            double s = r.getStressedPred() != null ? r.getStressedPred().doubleValue() : 0.0;
            double d = r.getDeltaPred() != null ? r.getDeltaPred().doubleValue() : 0.0;

            baselines.add(b);
            stresseds.add(s);
            deltas.add(d);

            if (d > maxDelta) {
                maxDelta = d;
                mostImpactedName = r.getBank().getName();
            }

            if (r.getBank().getBankType() == BankType.CONVENTIONAL) {
                convDeltas.add(d);
                convBase.add(b);
                convStress.add(s);
            } else {
                nonConvDeltas.add(d);
                nonConvBase.add(b);
                nonConvStress.add(s);
            }
        }

        detail.setTotalBanksCount(results.size());
        detail.setAvgBaseline(roundDouble(baselines.stream().mapToDouble(Double::doubleValue).average().orElse(0.0)));
        detail.setAvgStressed(roundDouble(stresseds.stream().mapToDouble(Double::doubleValue).average().orElse(0.0)));
        detail.setAvgDelta(roundDouble(deltas.stream().mapToDouble(Double::doubleValue).average().orElse(0.0)));
        detail.setMaxDelta(roundDouble(maxDelta > -Double.MAX_VALUE ? maxDelta : 0.0));
        detail.setMostImpactedBankName(mostImpactedName);

        // Conventional Stats
        detail.setConventionalStats(StressRunDetailDto.BankTypeComparisonDto.builder()
                .type("CONVENTIONAL")
                .count(convDeltas.size())
                .avgBaseline(roundDouble(convBase.stream().mapToDouble(Double::doubleValue).average().orElse(0.0)))
                .avgStressed(roundDouble(convStress.stream().mapToDouble(Double::doubleValue).average().orElse(0.0)))
                .avgDelta(roundDouble(convDeltas.stream().mapToDouble(Double::doubleValue).average().orElse(0.0)))
                .maxDelta(roundDouble(convDeltas.stream().mapToDouble(Double::doubleValue).max().orElse(0.0)))
                .build());

        // Non-Conventional Stats
        detail.setNonConventionalStats(StressRunDetailDto.BankTypeComparisonDto.builder()
                .type("NON_CONVENTIONAL")
                .count(nonConvDeltas.size())
                .avgBaseline(roundDouble(nonConvBase.stream().mapToDouble(Double::doubleValue).average().orElse(0.0)))
                .avgStressed(roundDouble(nonConvStress.stream().mapToDouble(Double::doubleValue).average().orElse(0.0)))
                .avgDelta(roundDouble(nonConvDeltas.stream().mapToDouble(Double::doubleValue).average().orElse(0.0)))
                .maxDelta(roundDouble(nonConvDeltas.stream().mapToDouble(Double::doubleValue).max().orElse(0.0)))
                .build());

        // Top 10 Impacted Banks Preview
        detail.setTopImpactedBanks(results.stream().limit(10).map(this::toResultDto).collect(Collectors.toList()));

        // Global XAI importance preview
        Optional<XaiExplanation> globalExp = xaiExplanationRepository.findByRunAndExplanationType(run, "GLOBAL");
        if (globalExp.isPresent()) {
            try {
                Map<String, Object> expMap = objectMapper.readValue(globalExp.get().getContentJson(), new TypeReference<>() {});
                List<Map<String, Object>> gList = (List<Map<String, Object>>) (expMap.containsKey("global")
                        ? expMap.get("global")
                        : expMap.get("global_importance"));
                detail.setGlobalFeatureImportance(gList);
            } catch (Exception e) {
                log.warn("Erreur lecture explication globale {}: {}", globalExp.get().getId(), e.getMessage());
            }
        }

        return detail;
    }

    public List<StressResultDto> getRunResults(Long runId, User user) {
        StressRun run = stressRunRepository.findById(runId)
                .orElseThrow(() -> new IllegalArgumentException("Run introuvable avec ID: " + runId));

        if (!run.getUser().getId().equals(user.getId()) && !user.getRole().equals(Role.ADMIN)) {
            throw new IllegalArgumentException("Accès non autorisé à ce run de stress testing.");
        }

        return stressResultRepository.findByRunOrderByRiskScoreDesc(run)
                .stream()
                .map(this::toResultDto)
                .collect(Collectors.toList());
    }

    @Transactional
    public XaiExplanationDto getXaiExplanation(Long runId, String type, Long bankId, User user) {
        StressRun run = stressRunRepository.findById(runId)
                .orElseThrow(() -> new IllegalArgumentException("Run introuvable avec ID: " + runId));

        if (!run.getUser().getId().equals(user.getId()) && !user.getRole().equals(Role.ADMIN)) {
            throw new IllegalArgumentException("Accès non autorisé à ce run de stress testing.");
        }

        String expType = (type != null) ? type.toUpperCase() : "GLOBAL";

        if ("LOCAL".equals(expType)) {
            if (bankId == null) {
                throw new IllegalArgumentException("Le paramètre 'bankId' est obligatoire pour une explication XAI de type LOCAL.");
            }
            Bank bank = bankRepository.findById(bankId)
                    .orElseThrow(() -> new IllegalArgumentException("Banque introuvable avec ID: " + bankId));

            Optional<XaiExplanation> existing = xaiExplanationRepository.findByRunAndBankAndExplanationType(run, bank, "LOCAL");
            if (existing.isPresent() && isEnrichedV2(existing.get().getContentJson())) {
                return toXaiDto(existing.get());
            }

            // On-demand enriched SHAP computation & persistence (covers missing banks and upgrades legacy v1 records)
            XaiExplanation computed = computeAndPersistLocalXaiOnDemand(run, bank);
            return toXaiDto(computed);
        } else {
            XaiExplanation exp = xaiExplanationRepository.findByRunAndExplanationType(run, "GLOBAL")
                    .orElseThrow(() -> new IllegalArgumentException("Aucune explication XAI globale disponible pour ce run."));

            return toXaiDto(exp);
        }
    }

    private XaiExplanation computeAndPersistLocalXaiOnDemand(StressRun run, Bank requestedBank) {
        StressModel model = run.getModel();
        StressScenario scenario = run.getScenario();
        if (model == null || scenario == null) {
            throw new IllegalArgumentException("Impossible de calculer SHAP local : modèle ou scénario manquant pour ce run.");
        }

        try {
            Map<String, Double> shocks = objectMapper.readValue(scenario.getShocksJson(), new TypeReference<>() {});
            List<String> featureKeys = objectMapper.readValue(model.getFeatureKeysJson(), new TypeReference<>() {});
            List<BankObservation> latestObsList = bankObservationRepository.findLatestObservationPerBank();
            if (latestObsList == null || latestObsList.isEmpty()) {
                throw new IllegalArgumentException("Aucune observation bancaire disponible pour calculer l'explication SHAP.");
            }

            ScenarioRowsBundle bundle = buildScenarioRows(latestObsList, featureKeys, shocks);

            // Load persisted predictions when available, otherwise compute via AI service
            Map<Long, Double> baselinePreds = new HashMap<>();
            Map<Long, Double> stressedPreds = new HashMap<>();
            List<StressResult> savedResults = stressResultRepository.findByRunOrderByRiskScoreDesc(run);
            if (savedResults != null && !savedResults.isEmpty()) {
                for (StressResult sr : savedResults) {
                    if (sr.getBank() != null) {
                        baselinePreds.put(sr.getBank().getId(), sr.getBaselinePred() != null ? sr.getBaselinePred().doubleValue() : 0.0);
                        stressedPreds.put(sr.getBank().getId(), sr.getStressedPred() != null ? sr.getStressedPred().doubleValue() : 0.0);
                    }
                }
            }
            if (!baselinePreds.containsKey(requestedBank.getId())) {
                baselinePreds.putAll(aiServiceClient.predict(model.getModelArtifactB64(), featureKeys, bundle.baselineRows));
                stressedPreds.putAll(aiServiceClient.predict(model.getModelArtifactB64(), featureKeys, bundle.stressedRows));
            }

            Map<String, Object> localXai = aiServiceClient.explain(
                    model.getModelArtifactB64(), featureKeys, "LOCAL", bundle.stressedRows);
            List<Map<String, Object>> localExplanations = extractLocalList(localXai);

            Map<Long, Map<String, Object>> baselineLocalByBank = new HashMap<>();
            try {
                Map<String, Object> baseLocalXai = aiServiceClient.explain(
                        model.getModelArtifactB64(), featureKeys, "LOCAL", bundle.baselineRows);
                for (Map<String, Object> bItem : extractLocalList(baseLocalXai)) {
                    if (bItem.get("id") != null) {
                        baselineLocalByBank.put(Long.valueOf(bItem.get("id").toString()), bItem);
                    }
                }
            } catch (Exception ex) {
                log.debug("SHAP baseline à la demande indisponible: {}", ex.getMessage());
            }

            XaiExplanation matched = null;
            if (localExplanations != null) {
                for (Map<String, Object> item : localExplanations) {
                    if (item.get("id") == null) continue;
                    Long bId = Long.valueOf(item.get("id").toString());
                    Bank bank = bundle.bankMap.get(bId);
                    if (bank == null) continue;

                    Map<String, Object> enrichedItem = StressXaiEnricher.enrichLocalExplanation(
                            item,
                            baselineLocalByBank.get(bId),
                            bank,
                            bundle.baselineFeatsByBank.get(bId),
                            bundle.stressedFeatsByBank.get(bId),
                            bundle.effectiveShocks,
                            bundle.stressedSectorMeans,
                            bundle.baselineSectorMeans,
                            bundle.diagnosticsByBank.get(bId),
                            baselinePreds.getOrDefault(bId, 0.0),
                            stressedPreds.getOrDefault(bId, 0.0),
                            model.getTargetKey()
                    );
                    String enrichedJson = objectMapper.writeValueAsString(enrichedItem);

                    Optional<XaiExplanation> alreadySaved =
                            xaiExplanationRepository.findByRunAndBankAndExplanationType(run, bank, "LOCAL");
                    XaiExplanation saved;
                    if (alreadySaved.isPresent()) {
                        XaiExplanation existingExp = alreadySaved.get();
                        existingExp.setContentJson(enrichedJson);
                        saved = xaiExplanationRepository.save(existingExp);
                    } else {
                        saved = xaiExplanationRepository.save(XaiExplanation.builder()
                                .run(run)
                                .bank(bank)
                                .explanationType("LOCAL")
                                .contentJson(enrichedJson)
                                .build());
                    }
                    if (bank.getId().equals(requestedBank.getId())) {
                        matched = saved;
                    }
                }
            }

            if (matched != null) {
                return matched;
            }
            throw new IllegalArgumentException("Aucune explication XAI locale n'a pu être générée pour " + requestedBank.getName() + ".");
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            log.error("Erreur calcul SHAP local à la demande (runId={}, bankId={}): {}", run.getId(), requestedBank.getId(), e.getMessage(), e);
            throw new RuntimeException("Erreur lors du calcul SHAP local à la demande : " + e.getMessage(), e);
        }
    }

    /**
     * Builds baseline & EBA bank-specific stressed feature vectors for all banks.
     * - Automatically reconciles decimal shocks (e.g. 0.03) against percentage-point datasets (e.g. 3.75%).
     * - Applies bank-specific EBA second-round balance-sheet transmission (NPL, CET1, LCR, ROA, ROE)
     *   weighted by each bank's own credit fragility, capital buffer, liquidity cushion and banking model
     *   (CONVENTIONAL vs NON_CONVENTIONAL), so every institution receives a distinct realistic impact.
     */
    ScenarioRowsBundle buildScenarioRows(
            List<BankObservation> latestObsList,
            List<String> featureKeys,
            Map<String, Double> rawShocks
    ) throws Exception {
        List<Map<String, Double>> parsedBaselineList = new ArrayList<>(latestObsList.size());
        Map<String, Double> featureMaxAbs = new HashMap<>();

        for (BankObservation obs : latestObsList) {
            Map<String, Object> rawFeats = objectMapper.readValue(obs.getFeaturesJson(), new TypeReference<>() {});
            Map<String, Double> baseline = new HashMap<>();
            for (String fk : featureKeys) {
                double val = (rawFeats.get(fk) instanceof Number)
                        ? ((Number) rawFeats.get(fk)).doubleValue()
                        : 0.0;
                baseline.put(fk, val);
                featureMaxAbs.merge(fk, Math.abs(val), Math::max);
            }
            parsedBaselineList.add(baseline);
        }

        // Detect whether observed macro/ratio columns are stored in percentage points (e.g. 3.75 for 3.75%)
        boolean datasetUsesPercentageScale = featureKeys.stream()
                .filter(PERCENTAGE_POINT_KEYS::contains)
                .anyMatch(k -> featureMaxAbs.getOrDefault(k, 0.0) >= 1.5);

        // Normalize shocks to the dataset's unit scale (e.g., 0.03 -> 3.00 pp on a percentage-point dataset)
        Map<String, Double> effectiveShocks = new HashMap<>();
        if (rawShocks != null) {
            for (Map.Entry<String, Double> entry : rawShocks.entrySet()) {
                String k = entry.getKey();
                double shockVal = entry.getValue() != null ? entry.getValue() : 0.0;
                if (datasetUsesPercentageScale
                        && PERCENTAGE_POINT_KEYS.contains(k)
                        && Math.abs(shockVal) > 0.0
                        && Math.abs(shockVal) <= 0.15) {
                    shockVal = shockVal * 100.0;
                }
                effectiveShocks.put(k, shockVal);
            }
        }

        List<Map<String, Object>> baselineRows = new ArrayList<>(latestObsList.size());
        List<Map<String, Object>> stressedRows = new ArrayList<>(latestObsList.size());
        Map<Long, Bank> bankMap = new HashMap<>();
        Map<Long, Map<String, Double>> baselineFeatsByBank = new HashMap<>();
        Map<Long, Map<String, Double>> stressedFeatsByBank = new HashMap<>();
        Map<Long, BankStressDiagnostics> diagnosticsByBank = new HashMap<>();
        Map<String, Double> baselineSums = new HashMap<>();
        Map<String, Double> stressedSums = new HashMap<>();

        for (int idx = 0; idx < latestObsList.size(); idx++) {
            BankObservation obs = latestObsList.get(idx);
            Bank bank = obs.getBank();
            bankMap.put(bank.getId(), bank);

            Map<String, Double> baselineFeats = parsedBaselineList.get(idx);
            BankStressComputation comp = computeBankStressedFeaturesWithDiagnostics(
                    bank, featureKeys, baselineFeats, effectiveShocks, datasetUsesPercentageScale);
            Map<String, Double> stressedFeats = comp.stressedFeats;

            baselineFeatsByBank.put(bank.getId(), baselineFeats);
            stressedFeatsByBank.put(bank.getId(), stressedFeats);
            diagnosticsByBank.put(bank.getId(), comp.diagnostics);

            for (String fk : featureKeys) {
                baselineSums.merge(fk, baselineFeats.getOrDefault(fk, 0.0), Double::sum);
                stressedSums.merge(fk, stressedFeats.getOrDefault(fk, 0.0), Double::sum);
            }

            Map<String, Object> bRow = new HashMap<>();
            bRow.put("id", bank.getId());
            bRow.put("features", baselineFeats);
            baselineRows.add(bRow);

            Map<String, Object> sRow = new HashMap<>();
            sRow.put("id", bank.getId());
            sRow.put("name", bank.getName());
            sRow.put("features", stressedFeats);
            stressedRows.add(sRow);
        }

        int count = Math.max(1, latestObsList.size());
        Map<String, Double> baselineMeans = new HashMap<>();
        Map<String, Double> stressedMeans = new HashMap<>();
        for (String fk : featureKeys) {
            baselineMeans.put(fk, baselineSums.getOrDefault(fk, 0.0) / count);
            stressedMeans.put(fk, stressedSums.getOrDefault(fk, 0.0) / count);
        }

        return new ScenarioRowsBundle(
                baselineRows,
                stressedRows,
                bankMap,
                baselineFeatsByBank,
                stressedFeatsByBank,
                diagnosticsByBank,
                effectiveShocks,
                stressedMeans,
                baselineMeans
        );
    }

    private BankStressComputation computeBankStressedFeaturesWithDiagnostics(
            Bank bank,
            List<String> featureKeys,
            Map<String, Double> baselineFeats,
            Map<String, Double> effectiveShocks,
            boolean datasetUsesPercentageScale
    ) {
        Map<String, Double> stressed = new HashMap<>(baselineFeats);
        boolean isNonConv = bank.getBankType() == BankType.NON_CONVENTIONAL;

        // Bank-specific fragility factors derived from observed balance sheet
        double baseNpl = baselineFeats.getOrDefault("npl_ratio", 2.5);
        double baseCet1 = baselineFeats.getOrDefault("cet1_ratio", 13.5);
        double baseLcr = baselineFeats.getOrDefault("lcr", 145.0);

        double nplFactor = clamp(baseNpl / 2.5, 0.55, 2.25);
        double cet1Factor = clamp(14.0 / Math.max(baseCet1, 6.0), 0.72, 1.85);
        double lcrFactor = clamp(145.0 / Math.max(baseLcr, 80.0), 0.72, 1.65);
        double typeFactor = isNonConv ? 0.78 : 1.08;
        double fragilityMultiplier = (0.45 * nplFactor + 0.35 * cet1Factor + 0.20 * lcrFactor) * typeFactor;

        // 1. Apply direct scenario shocks
        for (String fk : featureKeys) {
            double val = baselineFeats.getOrDefault(fk, 0.0);
            double delta = effectiveShocks.getOrDefault(fk, 0.0);
            if (delta == 0.0) continue;

            if (datasetUsesPercentageScale) {
                if ("interest_rate".equals(fk) && isNonConv) {
                    // Asset-backed / non-conventional banks have lower direct interest-rate pass-through
                    delta = delta * 0.65;
                } else if ("npl_ratio".equals(fk)) {
                    // Direct credit-default shock scales with each bank's capital & structural vulnerability
                    delta = delta * clamp(0.60 * cet1Factor + 0.40 * nplFactor, 0.70, 1.45) * (isNonConv ? 0.85 : 1.05);
                }
            }
            stressed.put(fk, val + delta);
        }

        if (!datasetUsesPercentageScale) {
            return new BankStressComputation(
                    stressed,
                    new BankStressDiagnostics(fragilityMultiplier, nplFactor, cet1Factor, lcrFactor, typeFactor, 0.0)
            );
        }

        // 2. EBA Second-Round Macro-to-Balance-Sheet Transmission
        double rateShock = effectiveShocks.getOrDefault("interest_rate", 0.0);
        double inflShock = effectiveShocks.getOrDefault("inflation_rate", 0.0);
        double gdpShock = effectiveShocks.getOrDefault("gdp_growth", 0.0);
        double unempShock = effectiveShocks.getOrDefault("unemployment_rate", 0.0);
        double fxShock = Math.abs(effectiveShocks.getOrDefault("fx_change", 0.0));

        double gdpStress = Math.max(0.0, -gdpShock);
        double unempStress = Math.max(0.0, unempShock);
        double rateStress = Math.max(0.0, rateShock) * (isNonConv ? 0.60 : 1.0);
        double inflStress = Math.max(0.0, inflShock);

        double macroStressImpulse =
                0.35 * gdpStress + 0.30 * unempStress + 0.20 * rateStress + 0.15 * inflStress + 0.05 * fxShock;

        if (macroStressImpulse > 1e-6) {
            if (featureKeys.contains("npl_ratio") && !effectiveShocks.containsKey("npl_ratio")) {
                double nplJump = 0.32 * macroStressImpulse * fragilityMultiplier;
                stressed.put("npl_ratio", Math.max(0.0, baseNpl + nplJump));
            }
            if (featureKeys.contains("cet1_ratio") && !effectiveShocks.containsKey("cet1_ratio")) {
                double cet1Erosion = 0.38 * macroStressImpulse * fragilityMultiplier;
                stressed.put("cet1_ratio", Math.max(4.0, baseCet1 - cet1Erosion));
            }
            if (featureKeys.contains("lcr") && !effectiveShocks.containsKey("lcr")) {
                double lcrDrop = (2.8 * rateStress + 1.5 * gdpStress) * lcrFactor * (isNonConv ? 0.75 : 1.0);
                stressed.put("lcr", Math.max(60.0, baseLcr - lcrDrop));
            }
            if (featureKeys.contains("roa") && !effectiveShocks.containsKey("roa")) {
                double baseRoa = baselineFeats.getOrDefault("roa", 0.6);
                stressed.put("roa", baseRoa - 0.08 * macroStressImpulse * fragilityMultiplier);
            }
            if (featureKeys.contains("roe") && !effectiveShocks.containsKey("roe")) {
                double baseRoe = baselineFeats.getOrDefault("roe", 9.0);
                stressed.put("roe", baseRoe - 0.95 * macroStressImpulse * fragilityMultiplier);
            }
            if (featureKeys.contains("loan_growth") && !effectiveShocks.containsKey("loan_growth")) {
                double baseLoanG = baselineFeats.getOrDefault("loan_growth", 2.0);
                stressed.put("loan_growth", baseLoanG - (0.65 * gdpStress + 0.35 * rateStress) * typeFactor);
            }
        }

        return new BankStressComputation(
                stressed,
                new BankStressDiagnostics(fragilityMultiplier, nplFactor, cet1Factor, lcrFactor, typeFactor, macroStressImpulse)
        );
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> extractLocalList(Map<String, Object> localXai) {
        if (localXai == null) return List.of();
        Object raw = localXai.containsKey("local") ? localXai.get("local") : localXai.get("local_explanations");
        return raw instanceof List<?> ? (List<Map<String, Object>>) raw : List.of();
    }

    private boolean isEnrichedV2(String contentJson) {
        if (contentJson == null || contentJson.isBlank()) return false;
        return contentJson.contains("\"enrichmentVersion\":2")
                || contentJson.contains("\"enrichmentVersion\": 2")
                || contentJson.contains("\"changeReason\"");
    }

    private double clamp(double v, double min, double max) {
        return Math.max(min, Math.min(max, v));
    }

    static class BankStressDiagnostics {
        final double fragilityMultiplier;
        final double nplFactor;
        final double cet1Factor;
        final double lcrFactor;
        final double typeFactor;
        final double macroStressImpulse;

        BankStressDiagnostics(
                double fragilityMultiplier,
                double nplFactor,
                double cet1Factor,
                double lcrFactor,
                double typeFactor,
                double macroStressImpulse
        ) {
            this.fragilityMultiplier = fragilityMultiplier;
            this.nplFactor = nplFactor;
            this.cet1Factor = cet1Factor;
            this.lcrFactor = lcrFactor;
            this.typeFactor = typeFactor;
            this.macroStressImpulse = macroStressImpulse;
        }
    }

    private static class BankStressComputation {
        final Map<String, Double> stressedFeats;
        final BankStressDiagnostics diagnostics;

        BankStressComputation(Map<String, Double> stressedFeats, BankStressDiagnostics diagnostics) {
            this.stressedFeats = stressedFeats;
            this.diagnostics = diagnostics;
        }
    }

    static class ScenarioRowsBundle {
        final List<Map<String, Object>> baselineRows;
        final List<Map<String, Object>> stressedRows;
        final Map<Long, Bank> bankMap;
        final Map<Long, Map<String, Double>> baselineFeatsByBank;
        final Map<Long, Map<String, Double>> stressedFeatsByBank;
        final Map<Long, BankStressDiagnostics> diagnosticsByBank;
        final Map<String, Double> effectiveShocks;
        final Map<String, Double> stressedSectorMeans;
        final Map<String, Double> baselineSectorMeans;

        ScenarioRowsBundle(
                List<Map<String, Object>> baselineRows,
                List<Map<String, Object>> stressedRows,
                Map<Long, Bank> bankMap,
                Map<Long, Map<String, Double>> baselineFeatsByBank,
                Map<Long, Map<String, Double>> stressedFeatsByBank,
                Map<Long, BankStressDiagnostics> diagnosticsByBank,
                Map<String, Double> effectiveShocks,
                Map<String, Double> stressedSectorMeans,
                Map<String, Double> baselineSectorMeans
        ) {
            this.baselineRows = baselineRows;
            this.stressedRows = stressedRows;
            this.bankMap = bankMap;
            this.baselineFeatsByBank = baselineFeatsByBank;
            this.stressedFeatsByBank = stressedFeatsByBank;
            this.diagnosticsByBank = diagnosticsByBank;
            this.effectiveShocks = effectiveShocks;
            this.stressedSectorMeans = stressedSectorMeans;
            this.baselineSectorMeans = baselineSectorMeans;
        }
    }

    public List<BankDto> listBanks() {
        return bankRepository.findAllWithObservationCount()
                .stream()
                .map(row -> BankDto.builder()
                        .id((Long) row[0])
                        .name((String) row[1])
                        .country((String) row[2])
                        .bankType((BankType) row[3])
                        .observationCount(((Number) row[4]).longValue())
                        .build())
                .collect(Collectors.toList());
    }

    // =========================================================================
    // DTO Mappers
    // =========================================================================

    private StressModelDto toModelDto(StressModel m) {
        List<String> featureKeys = Collections.emptyList();
        Map<String, Object> metrics = Collections.emptyMap();
        try {
            if (m.getFeatureKeysJson() != null) {
                featureKeys = objectMapper.readValue(m.getFeatureKeysJson(), new TypeReference<>() {});
            }
            if (m.getMetricsJson() != null) {
                metrics = objectMapper.readValue(m.getMetricsJson(), new TypeReference<>() {});
            }
        } catch (Exception e) {
            log.warn("Erreur parsing JSON modèle {}: {}", m.getId(), e.getMessage());
        }

        return StressModelDto.builder()
                .id(m.getId())
                .modelUuid(m.getModelUuid())
                .name(m.getName())
                .modelType(m.getModelType())
                .targetKey(m.getTargetKey())
                .featureKeys(featureKeys)
                .metrics(metrics)
                .createdAt(m.getCreatedAt())
                .build();
    }

    private StressScenarioDto toScenarioDto(StressScenario s) {
        Map<String, Double> shocks = Collections.emptyMap();
        try {
            shocks = objectMapper.readValue(s.getShocksJson(), new TypeReference<>() {});
        } catch (Exception e) {
            log.warn("Erreur parsing JSON scénario {}: {}", s.getId(), e.getMessage());
        }

        return StressScenarioDto.builder()
                .id(s.getId())
                .name(s.getName())
                .description(s.getDescription())
                .shocks(shocks)
                .createdByEmail(s.getCreatedBy() != null ? s.getCreatedBy().getEmail() : null)
                .createdAt(s.getCreatedAt())
                .build();
    }

    private StressRunDto toRunDto(StressRun r) {
        return StressRunDto.builder()
                .id(r.getId())
                .scenarioId(r.getScenario().getId())
                .scenarioName(r.getScenario().getName())
                .modelId(r.getModel() != null ? r.getModel().getId() : null)
                .modelName(r.getModel() != null ? r.getModel().getName() : null)
                .targetKey(r.getModel() != null ? r.getModel().getTargetKey() : null)
                .status(r.getStatus())
                .errorMessage(r.getErrorMessage())
                .startedAt(r.getStartedAt())
                .finishedAt(r.getFinishedAt())
                .createdAt(r.getCreatedAt())
                .build();
    }

    private StressRunDetailDto toRunDetailDto(StressRun r) {
        Map<String, Double> shocks = Collections.emptyMap();
        try {
            shocks = objectMapper.readValue(r.getScenario().getShocksJson(), new TypeReference<>() {});
        } catch (Exception e) {
            log.warn("Erreur parsing shocks JSON: {}", e.getMessage());
        }

        return StressRunDetailDto.builder()
                .id(r.getId())
                .scenarioId(r.getScenario().getId())
                .scenarioName(r.getScenario().getName())
                .scenarioShocks(shocks)
                .modelId(r.getModel() != null ? r.getModel().getId() : null)
                .modelName(r.getModel() != null ? r.getModel().getName() : null)
                .targetKey(r.getModel() != null ? r.getModel().getTargetKey() : null)
                .status(r.getStatus())
                .errorMessage(r.getErrorMessage())
                .startedAt(r.getStartedAt())
                .finishedAt(r.getFinishedAt())
                .createdAt(r.getCreatedAt())
                .build();
    }

    private StressResultDto toResultDto(StressResult sr) {
        String targetKey = (sr.getRun() != null && sr.getRun().getModel() != null && sr.getRun().getModel().getTargetKey() != null)
                ? sr.getRun().getModel().getTargetKey()
                : "target";
        double bVal = sr.getBaselinePred() != null ? sr.getBaselinePred().doubleValue() : 0.0;
        double sVal = sr.getStressedPred() != null ? sr.getStressedPred().doubleValue() : 0.0;
        double dVal = sr.getDeltaPred() != null ? sr.getDeltaPred().doubleValue() : 0.0;

        Map<String, Object> base = Map.of(targetKey, bVal);
        Map<String, Object> stress = Map.of(targetKey, sVal);
        Map<String, Object> delta = Map.of(targetKey, dVal);

        return StressResultDto.builder()
                .id(sr.getId())
                .bankId(sr.getBank().getId())
                .bankName(sr.getBank().getName())
                .country(sr.getBank().getCountry())
                .bankType(sr.getBank().getBankType())
                .baseline(base)
                .stressed(stress)
                .delta(delta)
                .baselinePred(sr.getBaselinePred())
                .stressedPred(sr.getStressedPred())
                .deltaPred(sr.getDeltaPred())
                .riskScore(sr.getRiskScore())
                .build();
    }

    private XaiExplanationDto toXaiDto(XaiExplanation exp) {
        Map<String, Object> contentMap = Collections.emptyMap();
        try {
            contentMap = objectMapper.readValue(exp.getContentJson(), new TypeReference<>() {});
        } catch (Exception e) {
            log.warn("Erreur parsing JSON explication XAI: {}", e.getMessage());
        }

        return XaiExplanationDto.builder()
                .id(exp.getId())
                .runId(exp.getRun().getId())
                .bankId(exp.getBank() != null ? exp.getBank().getId() : null)
                .bankName(exp.getBank() != null ? exp.getBank().getName() : null)
                .explanationType(exp.getExplanationType())
                .content(contentMap)
                .build();
    }

    private double roundDouble(double val) {
        return BigDecimal.valueOf(val).setScale(4, RoundingMode.HALF_UP).doubleValue();
    }
}

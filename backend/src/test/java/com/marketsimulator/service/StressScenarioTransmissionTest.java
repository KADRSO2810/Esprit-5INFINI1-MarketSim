package com.marketsimulator.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.domain.Bank;
import com.marketsimulator.domain.BankObservation;
import com.marketsimulator.domain.BankType;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class StressScenarioTransmissionTest {

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final StressTestingService service = new StressTestingService(
            null, null, null, null, null, null, null, null, objectMapper
    );

    @Test
    @SuppressWarnings("unchecked")
    void buildScenarioRows_normalizesDecimalShocksAndDifferentiatesBanks() throws Exception {
        Bank fragileConv = Bank.builder().id(1L).name("Fragile Conv Bank").bankType(BankType.CONVENTIONAL).build();
        Bank strongIslamic = Bank.builder().id(2L).name("Strong Islamic Bank").bankType(BankType.NON_CONVENTIONAL).build();

        BankObservation obs1 = BankObservation.builder()
                .id(1L)
                .bank(fragileConv)
                .periodDate(LocalDate.of(2024, 6, 30))
                .featuresJson("{\"cet1_ratio\":11.5,\"npl_ratio\":3.8,\"roa\":0.45,\"roe\":7.5,\"lcr\":122.0,\"interest_rate\":3.75,\"inflation_rate\":2.6,\"gdp_growth\":0.6,\"unemployment_rate\":6.4}")
                .targetJson("{\"expected_loss\":2.9}")
                .build();

        BankObservation obs2 = BankObservation.builder()
                .id(2L)
                .bank(strongIslamic)
                .periodDate(LocalDate.of(2024, 6, 30))
                .featuresJson("{\"cet1_ratio\":17.2,\"npl_ratio\":1.1,\"roa\":1.4,\"roe\":14.5,\"lcr\":178.0,\"interest_rate\":3.75,\"inflation_rate\":2.4,\"gdp_growth\":2.1,\"unemployment_rate\":5.0}")
                .targetJson("{\"expected_loss\":1.1}")
                .build();

        List<String> keys = List.of(
                "cet1_ratio", "npl_ratio", "roa", "roe", "lcr",
                "interest_rate", "inflation_rate", "gdp_growth", "unemployment_rate"
        );
        // Legacy decimal shock format (0.03 = +300 bps) applied to percentage-point dataset
        Map<String, Double> legacyDecimalShocks = Map.of(
                "interest_rate", 0.03,
                "inflation_rate", 0.04,
                "gdp_growth", -0.03,
                "unemployment_rate", 0.025
        );

        StressTestingService.ScenarioRowsBundle bundle =
                service.buildScenarioRows(List.of(obs1, obs2), keys, legacyDecimalShocks);

        Map<String, Double> convStress = (Map<String, Double>) bundle.stressedRows.get(0).get("features");
        Map<String, Double> islamicStress = (Map<String, Double>) bundle.stressedRows.get(1).get("features");

        // Decimal shocks scaled cleanly to percentage points
        assertThat(convStress.get("gdp_growth")).isEqualTo(0.6 - 3.0);
        assertThat(convStress.get("interest_rate")).isEqualTo(3.75 + 3.0);
        assertThat(islamicStress.get("interest_rate")).isLessThan(3.75 + 3.0);

        // Bank-specific second-round NPL and CET1 transmission is strictly differentiated!
        double convNplJump = convStress.get("npl_ratio") - 3.8;
        double islamicNplJump = islamicStress.get("npl_ratio") - 1.1;
        assertThat(convNplJump).isGreaterThan(islamicNplJump * 1.8);

        double convCet1Drop = 11.5 - convStress.get("cet1_ratio");
        double islamicCet1Drop = 17.2 - islamicStress.get("cet1_ratio");
        assertThat(convCet1Drop).isGreaterThan(islamicCet1Drop * 1.8);
    }

    @Test
    @SuppressWarnings("unchecked")
    void buildScenarioRows_preservesDecimalScaleDatasets() throws Exception {
        Bank bank = Bank.builder().id(1L).name("UnitTest Bank").bankType(BankType.CONVENTIONAL).build();
        BankObservation obs = BankObservation.builder()
                .id(1L)
                .bank(bank)
                .periodDate(LocalDate.of(2025, 1, 1))
                .featuresJson("{\"interest_rate\":0.02,\"inflation_rate\":0.03}")
                .targetJson("{\"expected_loss\":0.05}")
                .build();

        StressTestingService.ScenarioRowsBundle bundle = service.buildScenarioRows(
                List.of(obs),
                List.of("interest_rate", "inflation_rate"),
                Map.of("interest_rate", 0.03)
        );
        Map<String, Double> stressed = (Map<String, Double>) bundle.stressedRows.get(0).get("features");
        assertThat(stressed.get("interest_rate")).isEqualTo(0.05);
    }

    @Test
    @SuppressWarnings("unchecked")
    void enrichLocalExplanation_producesCausalReasonsAndExactShockSum() {
        Bank bbva = Bank.builder().id(17L).name("BBVA").bankType(BankType.CONVENTIONAL).build();
        Map<String, Double> baseFeats = Map.of(
                "npl_ratio", 3.55,
                "cet1_ratio", 13.13,
                "unemployment_rate", 10.78,
                "nsfr", 117.30
        );
        Map<String, Double> stressFeats = Map.of(
                "npl_ratio", 4.83,
                "cet1_ratio", 11.61,
                "unemployment_rate", 13.28,
                "nsfr", 117.30
        );
        Map<String, Double> effShocks = Map.of(
                "unemployment_rate", 2.50,
                "gdp_growth", -3.00,
                "interest_rate", 3.00
        );
        Map<String, Double> stressedMeans = Map.of(
                "npl_ratio", 3.40,
                "cet1_ratio", 13.20,
                "unemployment_rate", 9.80,
                "nsfr", 114.50
        );

        Map<String, Object> rawStress = Map.of(
                "id", "17",
                "base_value", 3.10,
                "predicted_value", 4.58,
                "contributions", List.of(
                        Map.of("feature", "npl_ratio", "value", 4.83, "contribution", 0.94),
                        Map.of("feature", "unemployment_rate", "value", 13.28, "contribution", 0.33),
                        Map.of("feature", "cet1_ratio", "value", 11.61, "contribution", 0.25),
                        Map.of("feature", "nsfr", "value", 117.30, "contribution", -0.04)
                )
        );
        Map<String, Object> rawBase = Map.of(
                "id", "17",
                "base_value", 2.40,
                "predicted_value", 3.51,
                "contributions", List.of(
                        Map.of("feature", "npl_ratio", "value", 3.55, "contribution", 0.65),
                        Map.of("feature", "unemployment_rate", "value", 10.78, "contribution", 0.28),
                        Map.of("feature", "cet1_ratio", "value", 13.13, "contribution", 0.22),
                        Map.of("feature", "nsfr", "value", 117.30, "contribution", -0.04)
                )
        );

        StressTestingService.BankStressDiagnostics diag =
                new StressTestingService.BankStressDiagnostics(1.34, 1.42, 1.07, 1.05, 1.08, 2.95);

        Map<String, Object> enriched = StressXaiEnricher.enrichLocalExplanation(
                rawStress, rawBase, bbva, baseFeats, stressFeats, effShocks,
                stressedMeans, stressedMeans, diag, 3.51, 4.58, "expected_loss"
        );

        assertThat(enriched.get("enrichmentVersion")).isEqualTo(2);
        assertThat(String.valueOf(enriched.get("summaryFr"))).contains("BBVA");

        List<Map<String, Object>> contribs = (List<Map<String, Object>>) enriched.get("contributions");
        assertThat(contribs).hasSize(4);

        Map<String, Map<String, Object>> byFeat = new java.util.HashMap<>();
        double shockSum = 0.0;
        for (Map<String, Object> c : contribs) {
            byFeat.put(String.valueOf(c.get("feature")), c);
            shockSum += ((Number) c.get("shockAttribution")).doubleValue();
            assertThat(String.valueOf(c.get("changeReason"))).isNotBlank();
            assertThat(String.valueOf(c.get("labelFr"))).isNotBlank();
        }

        assertThat(byFeat.get("npl_ratio").get("changeSource")).isEqualTo("EBA_TRANSMISSION");
        assertThat(byFeat.get("cet1_ratio").get("changeSource")).isEqualTo("EBA_TRANSMISSION");
        assertThat(byFeat.get("unemployment_rate").get("changeSource")).isEqualTo("DIRECT_MACRO_SHOCK");
        assertThat(byFeat.get("nsfr").get("changeSource")).isEqualTo("STRUCTURAL_UNCHANGED");

        // Sum of shockAttribution reconciles exactly with (stressedPred - baselinePred = 1.07)
        assertThat(Math.abs(shockSum - (4.58 - 3.51))).isLessThan(0.001);
    }
}

package com.marketsimulator.dto.signal;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DailyTopPickDto {
    private int rank; // 1, 2, 3
    private String symbol; // ex: "BINANCE:SOLUSDT"
    private String cleanSymbol; // "SOL"
    private String assetName; // "Solana Parabolique"
    private String assetClass; // "CRYPTO", "EQUITY", "COMMODITY"
    private BigDecimal currentPrice;
    private BigDecimal previousClose; // Cours clôture J-1
    private double dailyChangePct; // Variation depuis J-1
    private double expectedReturnPct; // Ex: +3.95%
    private int confidenceScore; // Ex: 74%
    private String recommendation; // "ACHAT IMMÉDIAT"
    private String catalyst; // Catalyseur J-1 / Technique
    private String pattern; // Figure chandelier
    private String timeframe; // "M15 / H1"
    private BigDecimal targetPrice; // TP1
    private BigDecimal stopLoss;
    private String periodOfDay; // Période précise de la séance
    private String periodAdvice; // Thèse complète expliquant pourquoi ce signal est favori aujourd'hui
    private Boolean isBestSignalOfDay; // true pour le signal N°1 maître du jour
    private Integer guaranteedTpRate; // Probabilité statistique estimée d'atteinte TP (%)
    private Double riskRewardRatio; // Ex: 1.60
    private String setupType; // ex: "Momentum Haussier Confirmé" ou "Rebond Technique sur Support"
    private Double expectancyPct; // Espérance mathématique par trade (%)
    private Double rsi14;
    private Double atrPct;
    private Double empiricalTpHitRate;
    private Integer backtestSampleSize;
    private List<SignalFactorDto> factors;
    private List<String> riskWarnings;
}

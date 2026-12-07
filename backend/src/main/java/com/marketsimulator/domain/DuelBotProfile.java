package com.marketsimulator.domain;

public enum DuelBotProfile {
    // 3 niveaux de difficulté IA strictement causaux (aucune connaissance du futur)
    AI_DEBUTANT,
    AI_MOYEN,
    AI_INTERMEDIAIRE,
    // Profils historiques conservés pour rétrocompatibilité des anciens matchs en base
    HFT_MOMENTUM,
    ALPHA_MEAN_REVERSION,
    CTA_TREND_BREAKOUT
}

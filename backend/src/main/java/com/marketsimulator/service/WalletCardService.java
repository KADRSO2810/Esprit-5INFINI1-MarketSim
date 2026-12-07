package com.marketsimulator.service;

import com.marketsimulator.domain.*;
import com.marketsimulator.dto.PortfolioStructurerRequest;
import com.marketsimulator.dto.PortfolioStructurerResponse;
import com.marketsimulator.dto.RiskLimitsDto;
import com.marketsimulator.dto.WalletDeckDtos.*;
import com.marketsimulator.exception.ResourceNotFoundException;
import com.marketsimulator.repository.*;
import com.marketsimulator.service.market.MarketDataIngestionService;
import com.marketsimulator.service.multiasset.MultiAssetMarketService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class WalletCardService {

    private static final List<String> DEFAULT_MULTI_CLASS_UNIVERSE = List.of(
            "NVDA", "AAPL", "JPM",
            "BINANCE:BTCUSDT", "BINANCE:ETHUSDT",
            "EUR/USD",
            "GLD",
            "TLT"
    );

    private final WalletAssetCardRepository cardRepository;
    private final WalletCardProfileRepository profileRepository;
    private final PortfolioService portfolioService;
    private final PositionRepository positionRepository;
    private final PreTradeRiskService preTradeRiskService;
    private final PortfolioStructurerService structurerService;
    private final MarketDataIngestionService ingestionService;

    @Autowired(required = false)
    @Lazy
    private MultiAssetMarketService multiAssetMarketService;

    @Transactional
    public WalletDeckResponse getWalletDeck(Long userId, Long sessionId) {
        long sId = sessionId != null ? sessionId : 0L;
        initializeDefaultCardsIfNeeded(userId, sId);
        return buildDeck(userId, sId, null);
    }

    @Transactional
    public WalletDeckResponse createCard(Long userId, Long sessionId, CreateWalletCardRequest request) {
        long sId = sessionId != null ? sessionId : 0L;
        initializeDefaultCardsIfNeeded(userId, sId);

        AssetClass assetClass = request.getAssetClass();
        if (assetClass == null) {
            throw new IllegalArgumentException("Le type d'actif de la carte est obligatoire.");
        }
        if (cardRepository.findByUserIdAndSessionIdAndAssetClass(userId, sId, assetClass).isPresent()) {
            throw new IllegalArgumentException(
                    "Une carte existe déjà pour le type d'actif " + assetClass.getFrenchLabel() + ".");
        }

        CardTemplate tpl = defaultTemplateFor(assetClass);
        String label = (request.getCardLabel() != null && !request.getCardLabel().isBlank())
                ? request.getCardLabel().trim()
                : tpl.label();
        String theme = (request.getCardTheme() != null && !request.getCardTheme().isBlank())
                ? request.getCardTheme().trim()
                : tpl.theme();

        WalletAssetCard card = WalletAssetCard.builder()
                .userId(userId)
                .sessionId(sId)
                .assetClass(assetClass)
                .cardLabel(label.length() > 80 ? label.substring(0, 80) : label)
                .cardTheme(theme)
                .last4(tpl.last4())
                .allocatedCash(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP))
                .build();

        cardRepository.save(card);
        return buildDeck(userId, sId, null);
    }

    @Transactional
    public WalletDeckResponse deleteCard(Long userId, Long sessionId, Long cardId) {
        long sId = sessionId != null ? sessionId : 0L;
        WalletAssetCard card = cardRepository.findByIdAndUserIdAndSessionId(cardId, userId, sId)
                .orElseThrow(() -> new ResourceNotFoundException("Carte d'actif introuvable."));

        cardRepository.delete(card);
        log.info("[WALLET CARDS] Carte {} ({}) supprimée pour userId={}, ${} restitués vers liquidités",
                card.getCardLabel(), card.getAssetClass(), userId, card.getAllocatedCash());
        return buildDeck(userId, sId, null);
    }

    @Transactional
    public WalletDeckResponse fundCard(Long userId, Long sessionId, Long cardId, FundWalletCardRequest request) {
        long sId = sessionId != null ? sessionId : 0L;
        WalletAssetCard card = cardRepository.findByIdAndUserIdAndSessionId(cardId, userId, sId)
                .orElseThrow(() -> new ResourceNotFoundException("Carte d'actif introuvable."));

        BigDecimal amount = request.getAmount().setScale(2, RoundingMode.HALF_UP);
        if (amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Le montant du transfert doit être strictement positif.");
        }

        boolean withdrawToLiquidity = "TO_LIQUIDITY".equalsIgnoreCase(request.getDirection());
        if (withdrawToLiquidity) {
            if (card.getAllocatedCash().compareTo(amount) < 0) {
                throw new IllegalArgumentException(
                        String.format("Solde insuffisant sur la carte %s (disponible : $%.2f).",
                                card.getCardLabel(), card.getAllocatedCash()));
            }
            card.setAllocatedCash(card.getAllocatedCash().subtract(amount).setScale(2, RoundingMode.HALF_UP));
            cardRepository.save(card);
            return buildDeck(userId, sId, null);
        }

        // FROM_LIQUIDITY -> Validate free liquidity AND Risk Management limits!
        Portfolio portfolio = portfolioService.ensurePortfolio(userId, sId);
        List<Position> positions = positionRepository.findByPortfolioId(portfolio.getId());
        List<WalletAssetCard> allCards = cardRepository.findByUserIdAndSessionIdOrderByIdAsc(userId, sId);
        RiskLimitsDto limits = preTradeRiskService.getRiskLimits(userId);

        PortfolioValuation valuation = valuatePortfolio(portfolio, positions);
        BigDecimal allocatedTotal = allCards.stream()
                .map(WalletAssetCard::getAllocatedCash)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal freeLiquidity = valuation.totalCash().subtract(allocatedTotal).max(BigDecimal.ZERO);

        if (amount.compareTo(freeLiquidity) > 0) {
            throw new IllegalArgumentException(
                    String.format("Liquidités insuffisantes sur la Carte Liquidité (disponible : $%.2f, demandé : $%.2f).",
                            freeLiquidity, amount));
        }

        BigDecimal riskMaxPct = resolveClassRiskMaxPct(card.getAssetClass(), limits);
        BigDecimal riskMaxAmount = valuation.equity()
                .multiply(riskMaxPct)
                .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
        BigDecimal investedInClass = valuation.investedByClass().getOrDefault(card.getAssetClass(), BigDecimal.ZERO);
        BigDecimal newClassExposure = investedInClass.add(card.getAllocatedCash()).add(amount);

        if (newClassExposure.compareTo(riskMaxAmount) > 0) {
            BigDecimal currentUsed = investedInClass.add(card.getAllocatedCash());
            BigDecimal remainingAllowed = riskMaxAmount.subtract(currentUsed).max(BigDecimal.ZERO);
            throw new IllegalArgumentException(
                    String.format("Plafond Gestion de Risque dépassé pour %s (max %.1f%% du portefeuille = $%.2f, "
                                    + "déjà engagé/alloué : $%.2f, reste autorisé : $%.2f).",
                            card.getAssetClass().getFrenchLabel(), riskMaxPct, riskMaxAmount, currentUsed, remainingAllowed));
        }

        BigDecimal maxPortfolioExposurePct = limits.getMaxPortfolioExposurePct() != null
                ? limits.getMaxPortfolioExposurePct()
                : new BigDecimal("100.00");
        BigDecimal maxPortfolioAmount = valuation.equity()
                .multiply(maxPortfolioExposurePct)
                .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
        BigDecimal totalActiveAfter = valuation.totalInvested().add(allocatedTotal).add(amount);

        if (totalActiveAfter.compareTo(maxPortfolioAmount) > 0) {
            BigDecimal room = maxPortfolioAmount.subtract(valuation.totalInvested().add(allocatedTotal)).max(BigDecimal.ZERO);
            throw new IllegalArgumentException(
                    String.format("Exposition globale maximale atteinte (%.1f%% = $%.2f). Reste allouable : $%.2f.",
                            maxPortfolioExposurePct, maxPortfolioAmount, room));
        }

        card.setAllocatedCash(card.getAllocatedCash().add(amount).setScale(2, RoundingMode.HALF_UP));
        cardRepository.save(card);
        return buildDeck(userId, sId, null);
    }

    /**
     * Retire 100% du solde disponible sur une carte d'actif et le transfère automatiquement vers la Carte Liquidité.
     */
    @Transactional
    public WalletDeckResponse withdrawAllToLiquidity(Long userId, Long sessionId, Long cardId) {
        long sId = sessionId != null ? sessionId : 0L;
        WalletAssetCard card = cardRepository.findByIdAndUserIdAndSessionId(cardId, userId, sId)
                .orElseThrow(() -> new ResourceNotFoundException("Carte d'actif introuvable."));

        BigDecimal previous = card.getAllocatedCash() != null ? card.getAllocatedCash() : BigDecimal.ZERO;
        card.setAllocatedCash(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP));
        cardRepository.save(card);

        log.info("[WALLET CARDS] Retrait total de ${} depuis la carte {} ({}) vers Carte Liquidité pour userId={}",
                previous, card.getCardLabel(), card.getAssetClass(), userId);
        return buildDeck(userId, sId, null);
    }

    @Transactional
    public WalletDeckResponse applyStructurerToWallet(
            Long userId, Long sessionId, PortfolioStructurerRequest structurerRequest) {
        long sId = sessionId != null ? sessionId : 0L;
        initializeDefaultCardsIfNeeded(userId, sId);

        PortfolioStructurerResponse structRes = computeStructurerSnapshot(userId, sId, structurerRequest);
        Portfolio portfolio = portfolioService.ensurePortfolio(userId, sId);
        List<Position> positions = positionRepository.findByPortfolioId(portfolio.getId());
        PortfolioValuation valuation = valuatePortfolio(portfolio, positions);
        RiskLimitsDto limits = preTradeRiskService.getRiskLimits(userId);

        // Compute target dollar share per AssetClass from live HDSF allocations
        Map<AssetClass, BigDecimal> targetPctByClass = aggregateStructurerWeightsByClass(structRes);

        // Ensure cards exist for asset classes with positive target OR keep existing cards
        List<WalletAssetCard> cards = new ArrayList<>(cardRepository.findByUserIdAndSessionIdOrderByIdAsc(userId, sId));
        for (Map.Entry<AssetClass, BigDecimal> entry : targetPctByClass.entrySet()) {
            if (entry.getValue().compareTo(BigDecimal.ZERO) > 0
                    && cards.stream().noneMatch(c -> c.getAssetClass() == entry.getKey())) {
                CardTemplate tpl = defaultTemplateFor(entry.getKey());
                WalletAssetCard created = WalletAssetCard.builder()
                        .userId(userId)
                        .sessionId(sId)
                        .assetClass(entry.getKey())
                        .cardLabel(tpl.label())
                        .cardTheme(tpl.theme())
                        .last4(tpl.last4())
                        .allocatedCash(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP))
                        .build();
                cards.add(cardRepository.save(created));
            }
        }

        BigDecimal maxPortfolioPct = limits.getMaxPortfolioExposurePct() != null
                ? limits.getMaxPortfolioExposurePct()
                : new BigDecimal("100.00");
        BigDecimal maxPortfolioAmount = valuation.equity()
                .multiply(maxPortfolioPct)
                .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
        BigDecimal shieldPct = structRes != null
                ? BigDecimal.valueOf(Math.max(0.0, structRes.getCashShieldPct())).setScale(2, RoundingMode.HALF_UP)
                : BigDecimal.TEN;
        BigDecimal shieldReserve = valuation.equity()
                .multiply(shieldPct)
                .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);

        // Maximum cash distributable across cards without breaching Liquidity Shield or Portfolio Max Exposure
        BigDecimal maxDistributableByCash = valuation.totalCash().subtract(shieldReserve).max(BigDecimal.ZERO);
        BigDecimal maxDistributableByPortfolio = maxPortfolioAmount.subtract(valuation.totalInvested()).max(BigDecimal.ZERO);
        BigDecimal budgetPool = maxDistributableByCash.min(maxDistributableByPortfolio);

        BigDecimal remainingPool = budgetPool;
        for (WalletAssetCard card : cards) {
            BigDecimal hdsfPct = targetPctByClass.getOrDefault(card.getAssetClass(), BigDecimal.ZERO);
            card.setStructurerTargetPct(hdsfPct);

            BigDecimal riskMaxPct = resolveClassRiskMaxPct(card.getAssetClass(), limits);
            BigDecimal riskCapDollar = valuation.equity()
                    .multiply(riskMaxPct)
                    .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
            BigDecimal investedInClass = valuation.investedByClass().getOrDefault(card.getAssetClass(), BigDecimal.ZERO);
            BigDecimal desiredTotalClass = valuation.equity()
                    .multiply(hdsfPct)
                    .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);

            // Clamp desired class exposure under Gestion de Risque ceiling, then reserve uninvested cash onto card
            BigDecimal safeTotalClass = desiredTotalClass.min(riskCapDollar);
            BigDecimal neededCashOnCard = safeTotalClass.subtract(investedInClass).max(BigDecimal.ZERO);
            BigDecimal granted = neededCashOnCard.min(remainingPool).setScale(2, RoundingMode.HALF_UP);

            card.setAllocatedCash(granted);
            remainingPool = remainingPool.subtract(granted).max(BigDecimal.ZERO);
            cardRepository.save(card);
        }

        WalletCardProfile profile = profileRepository.findByUserIdAndSessionId(userId, sId)
                .orElseGet(() -> WalletCardProfile.builder().userId(userId).sessionId(sId).cardsInitialized(true).build());
        profile.setLastCashShieldPct(shieldPct);
        profile.setLastStructurerSyncAt(Instant.now());
        profileRepository.save(profile);

        return buildDeck(userId, sId, structRes);
    }

    private WalletDeckResponse buildDeck(Long userId, Long sessionId, PortfolioStructurerResponse precomputed) {
        Portfolio portfolio = portfolioService.ensurePortfolio(userId, sessionId);
        List<Position> positions = positionRepository.findByPortfolioId(portfolio.getId());
        List<WalletAssetCard> cards = cardRepository.findByUserIdAndSessionIdOrderByIdAsc(userId, sessionId);
        RiskLimitsDto limits = preTradeRiskService.getRiskLimits(userId);
        PortfolioStructurerResponse structRes = precomputed != null
                ? precomputed
                : computeStructurerSnapshot(userId, sessionId, null);

        PortfolioValuation valuation = valuatePortfolio(portfolio, positions);
        Map<AssetClass, BigDecimal> targetPctByClass = aggregateStructurerWeightsByClass(structRes);

        BigDecimal allocatedCardsTotal = cards.stream()
                .map(WalletAssetCard::getAllocatedCash)
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, RoundingMode.HALF_UP);
        BigDecimal freeLiquidityCash = valuation.totalCash()
                .subtract(allocatedCardsTotal)
                .max(BigDecimal.ZERO)
                .setScale(2, RoundingMode.HALF_UP);

        WalletCardProfile profile = profileRepository.findByUserIdAndSessionId(userId, sessionId).orElse(null);
        BigDecimal cashShieldPct = structRes != null
                ? BigDecimal.valueOf(Math.max(0.0, structRes.getCashShieldPct())).setScale(2, RoundingMode.HALF_UP)
                : (profile != null && profile.getLastCashShieldPct() != null
                        ? profile.getLastCashShieldPct()
                        : new BigDecimal("10.00"));
        BigDecimal cashShieldAmount = valuation.equity()
                .multiply(cashShieldPct)
                .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);

        BigDecimal maxPortfolioPct = limits.getMaxPortfolioExposurePct() != null
                ? limits.getMaxPortfolioExposurePct()
                : new BigDecimal("100.00");
        BigDecimal maxPortfolioAmount = valuation.equity()
                .multiply(maxPortfolioPct)
                .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
        BigDecimal remainingPortfolioRoom = maxPortfolioAmount
                .subtract(valuation.totalInvested().add(allocatedCardsTotal))
                .max(BigDecimal.ZERO)
                .setScale(2, RoundingMode.HALF_UP);

        Set<AssetClass> existingClasses = new HashSet<>();
        List<WalletAssetCardDto> cardDtos = new ArrayList<>();

        for (WalletAssetCard c : cards) {
            existingClasses.add(c.getAssetClass());
            BigDecimal riskMaxPct = resolveClassRiskMaxPct(c.getAssetClass(), limits);
            BigDecimal riskMaxAmount = valuation.equity()
                    .multiply(riskMaxPct)
                    .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);

            BigDecimal invested = valuation.investedByClass()
                    .getOrDefault(c.getAssetClass(), BigDecimal.ZERO)
                    .setScale(2, RoundingMode.HALF_UP);
            BigDecimal allocated = c.getAllocatedCash().setScale(2, RoundingMode.HALF_UP);
            BigDecimal totalClassExposure = invested.add(allocated);
            BigDecimal exposurePct = valuation.equity().compareTo(BigDecimal.ZERO) > 0
                    ? totalClassExposure.divide(valuation.equity(), 4, RoundingMode.HALF_UP)
                            .multiply(BigDecimal.valueOf(100))
                            .setScale(2, RoundingMode.HALF_UP)
                    : BigDecimal.ZERO;

            BigDecimal hdsfPct = targetPctByClass.containsKey(c.getAssetClass())
                    ? targetPctByClass.get(c.getAssetClass())
                    : (c.getStructurerTargetPct() != null ? c.getStructurerTargetPct() : BigDecimal.ZERO);
            BigDecimal structurerTargetAmount = valuation.equity()
                    .multiply(hdsfPct)
                    .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);

            BigDecimal classRoom = riskMaxAmount.subtract(totalClassExposure).max(BigDecimal.ZERO);
            BigDecimal maxFundableNow = freeLiquidityCash.min(classRoom).min(remainingPortfolioRoom)
                    .setScale(2, RoundingMode.HALF_UP);

            List<String> syms = valuation.symbolsByClass().getOrDefault(c.getAssetClass(), List.of());

            cardDtos.add(WalletAssetCardDto.builder()
                    .id(c.getId())
                    .assetClass(c.getAssetClass())
                    .assetClassLabel(c.getAssetClass().getFrenchLabel())
                    .cardLabel(c.getCardLabel())
                    .cardTheme(c.getCardTheme())
                    .last4(c.getLast4())
                    .allocatedCash(allocated)
                    .investedValue(invested)
                    .totalClassExposure(totalClassExposure)
                    .exposurePct(exposurePct)
                    .riskMaxPct(riskMaxPct)
                    .riskMaxAmount(riskMaxAmount)
                    .structurerTargetPct(hdsfPct)
                    .structurerTargetAmount(structurerTargetAmount)
                    .maxFundableNow(maxFundableNow)
                    .positionsCount(syms.size())
                    .symbolsPreview(syms.stream().limit(4).toList())
                    .build());
        }

        List<String> availableClasses = Arrays.stream(AssetClass.values())
                .filter(cls -> !existingClasses.contains(cls))
                .map(AssetClass::name)
                .toList();

        return WalletDeckResponse.builder()
                .totalCash(valuation.totalCash())
                .freeLiquidityCash(freeLiquidityCash)
                .allocatedCardsTotal(allocatedCardsTotal)
                .portfolioEquity(valuation.equity())
                .cashShieldPct(cashShieldPct)
                .cashShieldAmount(cashShieldAmount)
                .maxPortfolioExposurePct(maxPortfolioPct)
                .remainingPortfolioExposureAmount(remainingPortfolioRoom)
                .lastStructurerSyncAt(profile != null ? profile.getLastStructurerSyncAt() : null)
                .riskLimits(limits)
                .cards(cardDtos)
                .availableAssetClasses(availableClasses)
                .build();
    }

    private void initializeDefaultCardsIfNeeded(Long userId, Long sessionId) {
        if (profileRepository.findByUserIdAndSessionId(userId, sessionId).isPresent()) {
            return;
        }
        profileRepository.save(WalletCardProfile.builder()
                .userId(userId)
                .sessionId(sessionId)
                .cardsInitialized(true)
                .build());

        List<WalletAssetCard> existing = cardRepository.findByUserIdAndSessionIdOrderByIdAsc(userId, sessionId);
        if (!existing.isEmpty()) {
            return;
        }
        for (AssetClass cls : AssetClass.values()) {
            CardTemplate tpl = defaultTemplateFor(cls);
            cardRepository.save(WalletAssetCard.builder()
                    .userId(userId)
                    .sessionId(sessionId)
                    .assetClass(cls)
                    .cardLabel(tpl.label())
                    .cardTheme(tpl.theme())
                    .last4(tpl.last4())
                    .allocatedCash(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP))
                    .build());
        }
    }

    private PortfolioStructurerResponse computeStructurerSnapshot(
            Long userId, Long sessionId, PortfolioStructurerRequest customRequest) {
        try {
            PortfolioStructurerRequest req = customRequest != null ? customRequest : new PortfolioStructurerRequest();
            if (req.getSymbols() == null || req.getSymbols().isEmpty()) {
                req.setSymbols(DEFAULT_MULTI_CLASS_UNIVERSE);
            }
            return structurerService.structurePortfolio(userId, sessionId, req);
        } catch (Throwable ex) {
            log.debug("[WALLET CARDS] Repli hors-ligne snapshot structureur pour userId={}: {}", userId, ex.getMessage());
            return null;
        }
    }

    private Map<AssetClass, BigDecimal> aggregateStructurerWeightsByClass(PortfolioStructurerResponse res) {
        Map<AssetClass, Double> sumMap = new EnumMap<>(AssetClass.class);
        if (res != null && res.getAllocations() != null) {
            for (PortfolioStructurerResponse.StructuredAssetAllocationDto alloc : res.getAllocations()) {
                AssetClass cls = parseAssetClass(alloc.getAssetClass(), alloc.getSymbol());
                sumMap.merge(cls, Math.max(0.0, alloc.getFinalWeightPct()), Double::sum);
            }
        }
        Map<AssetClass, BigDecimal> out = new EnumMap<>(AssetClass.class);
        sumMap.forEach((k, v) -> out.put(k, BigDecimal.valueOf(v).setScale(2, RoundingMode.HALF_UP)));
        return out;
    }

    private AssetClass parseAssetClass(String rawClass, String symbol) {
        if (rawClass != null) {
            String up = rawClass.trim().toUpperCase(Locale.ROOT);
            if (up.contains("CRYPTO")) return AssetClass.CRYPTO;
            if (up.contains("FOREX") || up.contains("FX")) return AssetClass.FOREX;
            if (up.contains("COMMODITY") || up.contains("MATI")) return AssetClass.COMMODITY;
            if (up.contains("BOND") || up.contains("OBLIG")) return AssetClass.BOND;
            if (up.contains("EQUITY") || up.contains("STOCK") || up.contains("ACTION")) return AssetClass.EQUITY;
        }
        return AssetClass.fromSymbol(symbol);
    }

    private BigDecimal resolveClassRiskMaxPct(AssetClass cls, RiskLimitsDto limits) {
        BigDecimal explicit = switch (cls) {
            case EQUITY -> limits.getMaxEquityPct();
            case CRYPTO -> limits.getMaxCryptoPct();
            case FOREX -> limits.getMaxForexPct();
            case COMMODITY -> limits.getMaxCommodityPct();
            case BOND -> limits.getMaxBondPct();
        };
        if (explicit != null) {
            return explicit.setScale(2, RoundingMode.HALF_UP);
        }
        BigDecimal sectorCap = limits.getMaxSectorExposurePct() != null
                ? limits.getMaxSectorExposurePct()
                : new BigDecimal("40.00");
        BigDecimal assetCap = limits.getMaxAssetExposurePct() != null
                ? limits.getMaxAssetExposurePct()
                : new BigDecimal("20.00");
        return switch (cls) {
            case CRYPTO -> assetCap;
            case EQUITY -> sectorCap.min(new BigDecimal("100.00"));
            case FOREX, COMMODITY, BOND -> sectorCap;
        };
    }

    private PortfolioValuation valuatePortfolio(Portfolio portfolio, List<Position> positions) {
        BigDecimal cash = portfolio.getCashBalance() != null
                ? portfolio.getCashBalance().setScale(2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;
        BigDecimal totalInvested = BigDecimal.ZERO;
        Map<AssetClass, BigDecimal> investedByClass = new EnumMap<>(AssetClass.class);
        Map<AssetClass, List<String>> symbolsByClass = new EnumMap<>(AssetClass.class);

        for (Position pos : positions) {
            if (pos.getQuantity() == null || pos.getQuantity().compareTo(BigDecimal.ZERO) <= 0) continue;
            BigDecimal px = resolveLivePrice(pos);
            BigDecimal mv = px.multiply(pos.getQuantity());
            totalInvested = totalInvested.add(mv);
            AssetClass cls = AssetClass.fromSymbol(pos.getSymbol());
            investedByClass.merge(cls, mv, BigDecimal::add);
            symbolsByClass.computeIfAbsent(cls, _k -> new ArrayList<>()).add(pos.getSymbol());
        }
        BigDecimal equity = cash.add(totalInvested).setScale(2, RoundingMode.HALF_UP);
        return new PortfolioValuation(cash, totalInvested.setScale(2, RoundingMode.HALF_UP), equity, investedByClass, symbolsByClass);
    }

    private BigDecimal resolveLivePrice(Position pos) {
        try {
            var q = ingestionService.getLatestQuote(pos.getSymbol());
            if (q != null && q.getPrice() != null && q.getPrice().compareTo(BigDecimal.ZERO) > 0) {
                return q.getPrice();
            }
        } catch (Throwable ignored) {}
        if (multiAssetMarketService != null) {
            try {
                BigDecimal p = multiAssetMarketService.resolveExecutionPrice(pos.getSymbol(), "SELL");
                if (p != null && p.compareTo(BigDecimal.ZERO) > 0) return p;
            } catch (Throwable ignored) {}
        }
        return pos.getAvgPrice() != null ? pos.getAvgPrice() : BigDecimal.ZERO;
    }

    private CardTemplate defaultTemplateFor(AssetClass cls) {
        return switch (cls) {
            case EQUITY -> new CardTemplate("Carte Actions & ETFs", "sapphire", "4010");
            case CRYPTO -> new CardTemplate("Carte Crypto 24/7", "obsidian", "8821");
            case FOREX -> new CardTemplate("Carte Devises Forex", "emerald", "2405");
            case COMMODITY -> new CardTemplate("Carte Matières Premières", "gold", "7900");
            case BOND -> new CardTemplate("Carte Obligations & Taux", "crimson", "1010");
        };
    }

    private record CardTemplate(String label, String theme, String last4) {}

    private record PortfolioValuation(
            BigDecimal totalCash,
            BigDecimal totalInvested,
            BigDecimal equity,
            Map<AssetClass, BigDecimal> investedByClass,
            Map<AssetClass, List<String>> symbolsByClass
    ) {}
}

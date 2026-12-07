package com.marketsimulator.service.duel;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketsimulator.domain.*;
import com.marketsimulator.dto.duel.*;
import com.marketsimulator.exception.ResourceNotFoundException;
import com.marketsimulator.repository.CustomChallengeRepository;
import com.marketsimulator.repository.DuelMatchRepository;
import com.marketsimulator.repository.UserRepository;
import com.marketsimulator.service.challenge.CustomChallengeService;
import com.marketsimulator.service.social.SocialMessagingService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class DuelService {

    private final DuelMatchRepository duelMatchRepository;
    private final UserRepository userRepository;
    private final CustomChallengeRepository customChallengeRepository;
    private final ObjectMapper objectMapper;

    @Autowired(required = false)
    private SocialMessagingService socialMessagingService;

    private static final BigDecimal INITIAL_CAPITAL = new BigDecimal("50000.00");

    // ─────────────────────────────────────────────────────────────────────────────
    // SCÉNARIOS DE MARCHÉ À L'AVEUGLE (Blind Replays)
    // ─────────────────────────────────────────────────────────────────────────────

    public List<DuelScenarioDto> getScenarios() {
        return List.of(
                buildBtc2017Scenario(),
                buildNvda2023Scenario(),
                buildTsla2020Scenario(),
                buildBrexit2016Scenario()
        );
    }

    public DuelScenarioDto getScenarioById(String scenarioId) {
        if (scenarioId != null && scenarioId.toUpperCase().startsWith("CUSTOM_")) {
            try {
                Long customId = Long.parseLong(scenarioId.substring("CUSTOM_".length()));
                Optional<CustomChallenge> ccOpt = customChallengeRepository.findById(customId);
                if (ccOpt.isPresent()) {
                    CustomChallenge cc = ccOpt.get();
                    List<DuelPricePointDto> trajectory = CustomChallengeService.normalizeCandlestickContinuity(
                            deserializeTrajectory(cc.getGeneratedTrajectory()),
                            cc.getInitialPrice()
                    );
                    return DuelScenarioDto.builder()
                            .id(scenarioId)
                            .codeName(cc.getAssetName() + " (" + cc.getAssetSymbol() + ")")
                            .category(cc.getCategory())
                            .difficulty(cc.getDurationMinutes() >= 20 ? "HARD" : "NORMAL")
                            .description(cc.getDescription())
                            .durationSeconds(cc.getDurationMinutes() * 60)
                            .initialCapital(cc.getInitialCapital() != null ? cc.getInitialCapital() : new BigDecimal("50000.00"))
                            .priceTrajectory(trajectory)
                            .realAssetSymbol(cc.getAssetSymbol())
                            .realAssetName(cc.getAssetName())
                            .realPeriod("Challenge Admin " + cc.getDurationMinutes() + " Min")
                            .historicalContext("Défi officiel créé sur-mesure par l'administrateur.")
                            .build();
                }
            } catch (Exception e) {
                log.warn("Impossible de charger le CustomChallenge id={}: {}", scenarioId, e.getMessage());
            }
        }

        return getScenarios().stream()
                .filter(s -> s.getId().equalsIgnoreCase(scenarioId))
                .findFirst()
                .orElse(buildBtc2017Scenario());
    }

    private List<DuelPricePointDto> deserializeTrajectory(String json) {
        if (json == null || json.isBlank()) return Collections.emptyList();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            log.warn("Erreur désérialisation trajectoire duel: {}", e.getMessage());
            return Collections.emptyList();
        }
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // CRÉATION DE DUELS
    // ─────────────────────────────────────────────────────────────────────────────

    @Transactional
    public DuelMatchDto createAiDuel(User challenger, CreateAiDuelRequest request) {
        DuelScenarioDto scenario = getScenarioById(request.getScenarioId());
        String token = UUID.randomUUID().toString().replace("-", "");
        DuelBotProfile profile = request.getBotProfile() != null ? request.getBotProfile() : DuelBotProfile.AI_INTERMEDIAIRE;
        BigDecimal capital = scenario.getInitialCapital() != null ? scenario.getInitialCapital() : INITIAL_CAPITAL;

        // Simuler le run strictement causal de l'Agent IA (sans aucune connaissance des bougies futures)
        AiBotSimulationResult botResult = simulateBotTrading(scenario, profile);

        String opponentCurveJson = serializeCurve(botResult.equityCurve());

        DuelMatch match = DuelMatch.builder()
                .challenger(challenger)
                .opponentType(DuelOpponentType.AI_QUANT)
                .botProfile(profile)
                .scenarioId(scenario.getId())
                .scenarioTitle(scenario.getCodeName())
                .status(DuelStatus.ACTIVE)
                .inviteToken(token)
                .initialCapital(capital)
                .opponentPnl(botResult.finalPnl())
                .opponentRoi(botResult.roi())
                .opponentScore(botResult.score())
                .opponentTrades(botResult.tradesCount())
                .opponentEquityCurve(opponentCurveJson)
                .build();

        duelMatchRepository.save(match);
        return toDto(match, scenario);
    }

    @Transactional
    public DuelMatchDto createFriendDuel(User challenger, CreateFriendDuelRequest request) {
        DuelScenarioDto scenario = getScenarioById(request.getScenarioId());
        String token = UUID.randomUUID().toString().replace("-", "");
        BigDecimal capital = scenario.getInitialCapital() != null ? scenario.getInitialCapital() : INITIAL_CAPITAL;

        Optional<User> friendOpt = Optional.empty();
        String targetEmail = null;

        if (request.getFriendPseudo() != null && !request.getFriendPseudo().isBlank()) {
            final String cleanPseudo = request.getFriendPseudo().trim().startsWith("@")
                    ? request.getFriendPseudo().trim().substring(1).trim()
                    : request.getFriendPseudo().trim();
            friendOpt = userRepository.findByPseudoIgnoreCase(cleanPseudo);
            if (friendOpt.isEmpty()) {
                throw new ResourceNotFoundException("Aucun trader trouvé avec le pseudo @" + cleanPseudo);
            }
            if (friendOpt.get().getId().equals(challenger.getId())) {
                throw new IllegalArgumentException("Vous ne pouvez pas vous défier vous-même.");
            }
            targetEmail = friendOpt.get().getEmail();
        } else if (request.getFriendEmail() != null && !request.getFriendEmail().isBlank()) {
            targetEmail = request.getFriendEmail().trim().toLowerCase();
            friendOpt = userRepository.findByEmail(targetEmail);
        } else {
            targetEmail = "ami_" + System.currentTimeMillis() + "@marketsim.local";
        }

        DuelMatch match = DuelMatch.builder()
                .challenger(challenger)
                .opponentType(DuelOpponentType.HUMAN)
                .opponent(friendOpt.orElse(null))
                .opponentEmail(targetEmail)
                .scenarioId(scenario.getId())
                .scenarioTitle(scenario.getCodeName())
                .status(DuelStatus.PENDING)
                .inviteToken(token)
                .initialCapital(capital)
                .build();

        duelMatchRepository.save(match);
        if (friendOpt.isPresent() && socialMessagingService != null) {
            socialMessagingService.sendDuelInviteIfFriends(
                    challenger,
                    friendOpt.get(),
                    scenario.getCodeName(),
                    "/app/duels?token=" + token
            );
        }
        return toDto(match, scenario);
    }

    @Transactional
    public void deleteDuel(User user, Long matchId) {
        DuelMatch match = duelMatchRepository.findById(matchId)
                .orElseThrow(() -> new ResourceNotFoundException("Duel introuvable : " + matchId));

        boolean isChallenger = match.getChallenger() != null && match.getChallenger().getId().equals(user.getId());
        boolean isOpponent = (match.getOpponent() != null && match.getOpponent().getId().equals(user.getId()))
                || (match.getOpponentEmail() != null && match.getOpponentEmail().equalsIgnoreCase(user.getEmail()));
        boolean isAdmin = user.getRole() == Role.ADMIN;

        if (!isChallenger && !isOpponent && !isAdmin) {
            throw new IllegalArgumentException("Vous n'êtes pas autorisé à supprimer ce duel.");
        }

        duelMatchRepository.delete(match);
        log.info("Duel #{} supprimé par {}", matchId, user.getEmail());
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // SOUMISSION D'UN RUN ET CALCUL DU VAINQUEUR
    // ─────────────────────────────────────────────────────────────────────────────

    @Transactional
    public DuelMatchDto submitDuelRun(User user, SubmitDuelRunRequest request) {
        DuelMatch match;
        if (request.getMatchId() != null) {
            match = duelMatchRepository.findById(request.getMatchId())
                    .orElseThrow(() -> new ResourceNotFoundException("Match introuvable : " + request.getMatchId()));
        } else if (request.getInviteToken() != null) {
            match = duelMatchRepository.findByInviteToken(request.getInviteToken())
                    .orElseThrow(() -> new ResourceNotFoundException("Défi introuvable avec ce jeton d'invitation"));
        } else {
            throw new IllegalArgumentException("matchId ou inviteToken requis");
        }

        DuelScenarioDto scenario = getScenarioById(match.getScenarioId());
        int calculatedScore = computeScore(request.getNetPnl(), request.getMaxDrawdownPct(), request.getTradesCount());
        String curveJson = serializeCurve(request.getEquityCurve());

        boolean isChallenger = match.getChallenger().getId().equals(user.getId());
        boolean isOpponent = (match.getOpponent() != null && match.getOpponent().getId().equals(user.getId()))
                || (match.getOpponentEmail() != null && match.getOpponentEmail().equalsIgnoreCase(user.getEmail()));

        if (isChallenger) {
            match.setChallengerPnl(request.getNetPnl());
            match.setChallengerRoi(request.getReturnPct());
            match.setChallengerScore(calculatedScore);
            match.setChallengerTrades(request.getTradesCount() != null ? request.getTradesCount() : 0);
            match.setChallengerEquityCurve(curveJson);

            // Si c'est un duel contre IA, l'IA a déjà son run pré-enregistré : le duel est instantanément COMPLETED
            if (match.getOpponentType() == DuelOpponentType.AI_QUANT) {
                match.setStatus(DuelStatus.COMPLETED);
                match.setCompletedAt(LocalDateTime.now());
                resolveWinner(match);
            }
        } else if (isOpponent || match.getOpponentType() == DuelOpponentType.HUMAN) {
            // L'adversaire humain valide son run
            if (match.getOpponent() == null) {
                match.setOpponent(user);
            }
            match.setOpponentPnl(request.getNetPnl());
            match.setOpponentRoi(request.getReturnPct());
            match.setOpponentScore(calculatedScore);
            match.setOpponentTrades(request.getTradesCount() != null ? request.getTradesCount() : 0);
            match.setOpponentEquityCurve(curveJson);

            // Si le challenger a déjà fini son run (ou si status = ACTIVE), match terminé
            match.setStatus(DuelStatus.COMPLETED);
            match.setCompletedAt(LocalDateTime.now());
            resolveWinner(match);
        }

        duelMatchRepository.save(match);
        return toDto(match, scenario);
    }

    private void resolveWinner(DuelMatch match) {
        int challengerScore = match.getChallengerScore() != null ? match.getChallengerScore() : 0;
        int opponentScore = match.getOpponentScore() != null ? match.getOpponentScore() : 0;

        if (challengerScore > opponentScore) {
            match.setWinnerRole(DuelWinnerRole.CHALLENGER);
            match.setWinnerId(match.getChallenger().getId());
        } else if (opponentScore > challengerScore) {
            match.setWinnerRole(DuelWinnerRole.OPPONENT);
            if (match.getOpponent() != null) {
                match.setWinnerId(match.getOpponent().getId());
            }
        } else {
            match.setWinnerRole(DuelWinnerRole.TIE);
            match.setWinnerId(null);
        }
    }

    private int computeScore(BigDecimal pnl, BigDecimal maxDd, Integer trades) {
        double pnlVal = pnl != null ? pnl.doubleValue() : 0.0;
        double ddVal = maxDd != null ? maxDd.doubleValue() : 0.0;
        int t = trades != null ? trades : 0;

        // Base score = PnL ($) * 1.5, avec pénalité sur Drawdown (%)
        double score = (pnlVal * 1.5) - (ddVal * 250.0) + (t * 15.0);
        return (int) Math.max(0, Math.round(score + 1000));
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // CONSULTATION
    // ─────────────────────────────────────────────────────────────────────────────

    public DuelMatchDto getDuelById(Long matchId) {
        DuelMatch match = duelMatchRepository.findById(matchId)
                .orElseThrow(() -> new ResourceNotFoundException("Match introuvable : " + matchId));
        return toDto(match, getScenarioById(match.getScenarioId()));
    }

    public DuelMatchDto getDuelByInviteToken(String inviteToken) {
        DuelMatch match = duelMatchRepository.findByInviteToken(inviteToken)
                .orElseThrow(() -> new ResourceNotFoundException("Défi introuvable"));
        return toDto(match, getScenarioById(match.getScenarioId()));
    }

    public List<DuelMatchDto> getUserDuels(User user) {
        List<DuelMatch> matches = duelMatchRepository.findUserDuels(user.getId(), user.getEmail());
        return matches.stream()
                .map(m -> toDto(m, getScenarioById(m.getScenarioId())))
                .toList();
    }

    public List<DuelLeaderboardDto> getLeaderboard() {
        List<DuelMatch> completed = duelMatchRepository.findTop20ByStatusOrderByCompletedAtDesc(DuelStatus.COMPLETED);
        List<DuelLeaderboardDto> list = new ArrayList<>();
        int rank = 1;
        for (DuelMatch m : completed) {
            String winnerName = "Égalité";
            String loserName = "";
            BigDecimal winnerPnl = BigDecimal.ZERO;
            BigDecimal winnerRoi = BigDecimal.ZERO;
            int winnerScore = 0;

            if (m.getWinnerRole() == DuelWinnerRole.CHALLENGER) {
                winnerName = resolveUserName(m.getChallenger());
                loserName = m.getOpponentType() == DuelOpponentType.AI_QUANT ? ("Bot " + m.getBotProfile()) : (m.getOpponent() != null ? resolveUserName(m.getOpponent()) : m.getOpponentEmail());
                winnerPnl = m.getChallengerPnl();
                winnerRoi = m.getChallengerRoi();
                winnerScore = m.getChallengerScore() != null ? m.getChallengerScore() : 0;
            } else if (m.getWinnerRole() == DuelWinnerRole.OPPONENT) {
                winnerName = m.getOpponentType() == DuelOpponentType.AI_QUANT ? ("Bot " + m.getBotProfile()) : (m.getOpponent() != null ? resolveUserName(m.getOpponent()) : m.getOpponentEmail());
                loserName = resolveUserName(m.getChallenger());
                winnerPnl = m.getOpponentPnl();
                winnerRoi = m.getOpponentRoi();
                winnerScore = m.getOpponentScore() != null ? m.getOpponentScore() : 0;
            }

            list.add(DuelLeaderboardDto.builder()
                    .rank(rank++)
                    .matchId(m.getId())
                    .winnerName(winnerName)
                    .loserName(loserName)
                    .scenarioTitle(m.getScenarioTitle())
                    .winnerPnl(winnerPnl)
                    .winnerRoi(winnerRoi)
                    .winnerScore(winnerScore)
                    .completedAt(m.getCompletedAt())
                    .build());
        }
        return list;
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // SIMULATEUR D'AGENTS IA STRICTEMENT CAUSAL (ZÉRO TRICHE / ZÉRO LOOK-AHEAD)
    // ─────────────────────────────────────────────────────────────────────────────

    record AiBotSimulationResult(
            BigDecimal finalPnl,
            BigDecimal roi,
            int score,
            int tradesCount,
            List<BigDecimal> equityCurve
    ) {}

    AiBotSimulationResult simulateBotTrading(DuelScenarioDto scenario, DuelBotProfile profile) {
        List<DuelPricePointDto> prices = scenario.getPriceTrajectory();
        BigDecimal startCap = scenario.getInitialCapital() != null ? scenario.getInitialCapital() : INITIAL_CAPITAL;
        if (prices == null || prices.isEmpty()) {
            return new AiBotSimulationResult(BigDecimal.ZERO, BigDecimal.ZERO, 500, 0, List.of(startCap));
        }

        DuelBotProfile effective = profile != null ? profile : DuelBotProfile.AI_INTERMEDIAIRE;

        double capital = startCap.doubleValue();
        double cash = capital;
        double positionQty = 0.0;
        double entryPrice = 0.0;
        double postEntryHigh = 0.0;
        int trades = 0;
        int cooldown = 0;
        double peakEquity = capital;
        double maxDrawdown = 0.0;

        // Indicateurs strictement causaux mis à jour bougie par bougie (jamais d'accès à i+1)
        double p0 = prices.get(0).getClose().doubleValue();
        double emaFast = p0;
        double emaMed = p0;
        double emaSlow = p0;
        double avgGain = 0.0;
        double avgLoss = 0.0;
        List<Double> recentReturns = new ArrayList<>();
        List<Double> closeHistory = new ArrayList<>();
        closeHistory.add(p0);

        List<BigDecimal> equity = new ArrayList<>();
        equity.add(startCap.setScale(2, RoundingMode.HALF_UP));

        // Graine déterministe par scénario + profil (pour comportement réaliste sans look-ahead)
        Random noiseRng = new Random((scenario.getId() != null ? scenario.getId().hashCode() : 17L) * 31L + effective.ordinal());

        for (int i = 1; i < prices.size(); i++) {
            double price = prices.get(i).getClose().doubleValue();
            double prevPrice = prices.get(i - 1).getClose().doubleValue();
            double ret = prevPrice > 0 ? (price - prevPrice) / prevPrice : 0.0;
            closeHistory.add(price);
            recentReturns.add(ret);
            if (recentReturns.size() > 12) {
                recentReturns.remove(0);
            }

            // Mise à jour strictement causale des EMAs & RSI
            emaFast = (2.0 / 6.0) * price + (1.0 - 2.0 / 6.0) * emaFast;     // EMA 5
            emaMed = (2.0 / 14.0) * price + (1.0 - 2.0 / 14.0) * emaMed;     // EMA 13
            emaSlow = (2.0 / 27.0) * price + (1.0 - 2.0 / 27.0) * emaSlow;   // EMA 26

            double gain = Math.max(0.0, price - prevPrice);
            double loss = Math.max(0.0, prevPrice - price);
            int rsiPeriod = 12;
            if (i <= rsiPeriod) {
                avgGain = ((avgGain * (i - 1)) + gain) / i;
                avgLoss = ((avgLoss * (i - 1)) + loss) / i;
            } else {
                avgGain = (avgGain * (rsiPeriod - 1) + gain) / rsiPeriod;
                avgLoss = (avgLoss * (rsiPeriod - 1) + loss) / rsiPeriod;
            }
            double rsi = avgLoss <= 1e-9 ? 100.0 : 100.0 - (100.0 / (1.0 + (avgGain / avgLoss)));

            double rollingVol = computeStdDev(recentReturns);

            if (positionQty > 0 && price > postEntryHigh) {
                postEntryHigh = price;
            }
            if (cooldown > 0) {
                cooldown--;
            }

            boolean buySignal = false;
            boolean sellSignal = false;
            double allocRatio = 0.35;

            if (effective == DuelBotProfile.AI_DEBUTANT) {
                // IA Débutant : réagit tardivement aux mouvements simples, sizing prudent, hésitations humaines
                allocRatio = 0.28;
                double sma3 = simpleMovingAvg(closeHistory, 3);
                double sma9 = simpleMovingAvg(closeHistory, 9);
                if (positionQty <= 0 && cooldown == 0) {
                    // Achète en retard après une poussée visible ou croisement simple
                    if ((sma3 > sma9 * 1.004 && ret > 0.005) || (ret > 0.018 && noiseRng.nextDouble() < 0.45)) {
                        buySignal = true;
                    }
                } else if (positionQty > 0) {
                    double unrealizedPct = entryPrice > 0 ? (price - entryPrice) / entryPrice : 0.0;
                    // Stop lâche (-7.5%), prise de profit impatiente (+3.5%) ou panique sur chute
                    if (unrealizedPct <= -0.075 || unrealizedPct >= 0.035 || (sma3 < sma9 * 0.996 && ret < -0.012)) {
                        sellSignal = true;
                    }
                }
            } else if (effective == DuelBotProfile.AI_MOYEN || effective == DuelBotProfile.CTA_TREND_BREAKOUT) {
                // IA Moyen : EMA(5/13) + filtre RSI + gestion de risque standard (SL -4%, TP +7.5%)
                allocRatio = 0.48;
                if (positionQty <= 0 && cooldown == 0 && i >= 6) {
                    boolean trendUp = emaFast > emaMed && price > emaMed;
                    boolean oversoldBounce = rsi < 33.0 && ret > 0.003;
                    if ((trendUp && rsi < 72.0) || oversoldBounce) {
                        buySignal = true;
                    }
                } else if (positionQty > 0) {
                    double unrealizedPct = entryPrice > 0 ? (price - entryPrice) / entryPrice : 0.0;
                    if (unrealizedPct <= -0.040 || unrealizedPct >= 0.075 || (emaFast < emaMed && rsi < 48.0)) {
                        sellSignal = true;
                    }
                }
            } else if (effective == DuelBotProfile.AI_INTERMEDIAIRE) {
                // IA Expert Intermédiaire : multi-signaux causaux (EMA 5/13/26 + RSI + Volatilité + Trailing Stop)
                // Ne connaît JAMAIS les bougies futures -> peut perdre sur retournements brutaux / pièges de l'Admin !
                allocRatio = rollingVol > 0.025 ? 0.38 : (rollingVol < 0.012 ? 0.62 : 0.52);
                if (positionQty <= 0 && cooldown == 0 && i >= 5) {
                    boolean strongUptrend = emaFast > emaMed && emaMed >= emaSlow * 0.997 && rsi >= 44.0 && rsi <= 69.0 && ret > -0.004;
                    boolean capitulationRebound = rsi <= 29.0 && ret > 0.004;
                    if (strongUptrend || capitulationRebound) {
                        buySignal = true;
                    }
                } else if (positionQty > 0) {
                    double unrealizedPct = entryPrice > 0 ? (price - entryPrice) / entryPrice : 0.0;
                    double dropFromHighPct = postEntryHigh > 0 ? (price - postEntryHigh) / postEntryHigh : 0.0;
                    boolean hardStop = unrealizedPct <= -0.032;
                    boolean trailingStop = unrealizedPct > 0.025 && dropFromHighPct <= -0.026;
                    boolean parabolicExhaustion = rsi >= 79.0 && unrealizedPct >= 0.045;
                    boolean shockExit = ret <= -0.038;
                    boolean trendBreak = emaFast < emaMed * 0.997 && rsi < 45.0;
                    if (hardStop || trailingStop || parabolicExhaustion || shockExit || trendBreak) {
                        sellSignal = true;
                    }
                }
            } else if (effective == DuelBotProfile.HFT_MOMENTUM) {
                allocRatio = 0.35;
                if (ret > 0.008) buySignal = true;
                if (ret < -0.008) sellSignal = true;
            } else { // ALPHA_MEAN_REVERSION
                allocRatio = 0.35;
                if (ret < -0.012) buySignal = true;
                if (ret > 0.015) sellSignal = true;
            }

            // Exécution causale au cours courant de la bougie i
            if (buySignal && positionQty <= 0 && cash > 10.0 && price > 0) {
                double alloc = cash * allocRatio;
                double qtyToBuy = alloc / price;
                cash -= qtyToBuy * price;
                positionQty = qtyToBuy;
                entryPrice = price;
                postEntryHigh = price;
                trades++;
                cooldown = effective == DuelBotProfile.AI_DEBUTANT ? 5 : 2;
            } else if (sellSignal && positionQty > 0) {
                cash += positionQty * price;
                positionQty = 0.0;
                entryPrice = 0.0;
                postEntryHigh = 0.0;
                trades++;
                cooldown = effective == DuelBotProfile.AI_DEBUTANT ? 5 : 2;
            }

            double currentEquity = cash + (positionQty * price);
            equity.add(BigDecimal.valueOf(currentEquity).setScale(2, RoundingMode.HALF_UP));

            if (currentEquity > peakEquity) {
                peakEquity = currentEquity;
            } else if (peakEquity > 0) {
                double dd = (peakEquity - currentEquity) / peakEquity;
                if (dd > maxDrawdown) maxDrawdown = dd;
            }
        }

        // Clôture automatique à la fin du match au dernier prix observé
        double finalEq = equity.get(equity.size() - 1).doubleValue();
        BigDecimal netPnl = BigDecimal.valueOf(finalEq - capital).setScale(2, RoundingMode.HALF_UP);
        BigDecimal roi = capital > 0
                ? BigDecimal.valueOf(((finalEq - capital) / capital) * 100.0).setScale(2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;
        BigDecimal maxDdBd = BigDecimal.valueOf(maxDrawdown).setScale(4, RoundingMode.HALF_UP);
        int score = computeScore(netPnl, maxDdBd, trades);

        return new AiBotSimulationResult(netPnl, roi, score, trades, equity);
    }

    private static double simpleMovingAvg(List<Double> values, int window) {
        int n = values.size();
        int count = Math.min(n, window);
        double sum = 0.0;
        for (int i = n - count; i < n; i++) {
            sum += values.get(i);
        }
        return count > 0 ? sum / count : 0.0;
    }

    private static double computeStdDev(List<Double> values) {
        if (values.size() < 2) return 0.015;
        double mean = 0.0;
        for (double v : values) mean += v;
        mean /= values.size();
        double var = 0.0;
        for (double v : values) var += (v - mean) * (v - mean);
        return Math.sqrt(var / values.size());
    }

    private static String formatBotDisplayName(DuelBotProfile profile) {
        if (profile == null) return "IA Expert Intermédiaire";
        return switch (profile) {
            case AI_DEBUTANT -> "IA Débutant";
            case AI_MOYEN -> "IA Moyen";
            case AI_INTERMEDIAIRE -> "IA Expert Intermédiaire";
            case HFT_MOMENTUM -> "Bot Scalper HFT";
            case ALPHA_MEAN_REVERSION -> "Bot Alpha Quant";
            case CTA_TREND_BREAKOUT -> "Bot CTA Trend";
        };
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // UTILITAIRES DE MAPPAGE
    // ─────────────────────────────────────────────────────────────────────────────

    private DuelMatchDto toDto(DuelMatch match, DuelScenarioDto scenario) {
        List<BigDecimal> challengerCurve = deserializeCurve(match.getChallengerEquityCurve());
        List<BigDecimal> opponentCurve = deserializeCurve(match.getOpponentEquityCurve());

        String winnerName = null;
        if (match.getWinnerRole() == DuelWinnerRole.CHALLENGER) {
            winnerName = resolveUserName(match.getChallenger());
        } else if (match.getWinnerRole() == DuelWinnerRole.OPPONENT) {
            winnerName = match.getOpponentType() == DuelOpponentType.AI_QUANT
                    ? formatBotDisplayName(match.getBotProfile())
                    : (match.getOpponent() != null ? resolveUserName(match.getOpponent()) : match.getOpponentEmail());
        } else if (match.getWinnerRole() == DuelWinnerRole.TIE) {
            winnerName = "Égalité parfaite";
        }

        DuelMatchDto.DuelMatchDtoBuilder builder = DuelMatchDto.builder()
                .id(match.getId())
                .challengerId(match.getChallenger().getId())
                .challengerName(resolveUserName(match.getChallenger()))
                .opponentType(match.getOpponentType())
                .opponentId(match.getOpponent() != null ? match.getOpponent().getId() : null)
                .opponentName(match.getOpponent() != null
                        ? resolveUserName(match.getOpponent())
                        : (match.getOpponentType() == DuelOpponentType.AI_QUANT
                                ? formatBotDisplayName(match.getBotProfile())
                                : (match.getOpponentEmail() != null ? match.getOpponentEmail() : "Ami invité")))
                .opponentEmail(match.getOpponentEmail())
                .botProfile(match.getBotProfile())
                .scenarioId(match.getScenarioId())
                .scenarioTitle(match.getScenarioTitle())
                .status(match.getStatus())
                .inviteToken(match.getInviteToken())
                .inviteUrl("/app/duels/join?token=" + match.getInviteToken())
                .initialCapital(match.getInitialCapital())
                .challengerPnl(match.getChallengerPnl())
                .challengerRoi(match.getChallengerRoi())
                .challengerScore(match.getChallengerScore())
                .challengerTrades(match.getChallengerTrades())
                .challengerEquityCurve(challengerCurve)
                .opponentPnl(match.getOpponentPnl())
                .opponentRoi(match.getOpponentRoi())
                .opponentScore(match.getOpponentScore())
                .opponentTrades(match.getOpponentTrades())
                .opponentEquityCurve(opponentCurve)
                .winnerId(match.getWinnerId())
                .winnerRole(match.getWinnerRole())
                .winnerName(winnerName)
                .createdAt(match.getCreatedAt())
                .completedAt(match.getCompletedAt());

        // Le dévoilement (Big Reveal) est exposé dès que le match est terminé
        if (match.getStatus() == DuelStatus.COMPLETED && scenario != null) {
            builder.realAssetSymbol(scenario.getRealAssetSymbol())
                    .realAssetName(scenario.getRealAssetName())
                    .realPeriod(scenario.getRealPeriod())
                    .historicalContext(scenario.getHistoricalContext());
        }

        return builder.build();
    }

    private String serializeCurve(List<BigDecimal> curve) {
        if (curve == null || curve.isEmpty()) return "[]";
        try {
            return objectMapper.writeValueAsString(curve);
        } catch (Exception e) {
            return "[]";
        }
    }

    private List<BigDecimal> deserializeCurve(String json) {
        if (json == null || json.isBlank()) return Collections.emptyList();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return Collections.emptyList();
        }
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // DÉFINITION DES SCÉNARIOS BLIND HISTORIQUES
    // ─────────────────────────────────────────────────────────────────────────────

    private String resolveUserName(User u) {
        if (u == null) return "Trader";
        if (u.getPseudo() != null && !u.getPseudo().isBlank()) return "@" + u.getPseudo();
        if (u.getEmail() != null) return u.getEmail().split("@")[0];
        return "Trader";
    }

    private DuelScenarioDto buildBtc2017Scenario() {
        List<DuelPricePointDto> points = new ArrayList<>();
        double p = 4300.0;
        Random rng = new Random(42);
        for (int i = 0; i < 120; i++) {
            double openVal = p;
            double drift = (i < 90) ? 0.015 : -0.025; // Bulle puis crash brutal
            double shock = (rng.nextDouble() - 0.48) * 0.04;
            p = Math.max(100.0, p * (1.0 + drift + shock));
            double hi = Math.max(openVal, p) * (1.0 + 0.004 + rng.nextDouble() * 0.012);
            double lo = Math.max(50.0, Math.min(openVal, p) * (1.0 - (0.004 + rng.nextDouble() * 0.012)));
            points.add(DuelPricePointDto.builder()
                    .step(i + 1)
                    .open(BigDecimal.valueOf(openVal).setScale(2, RoundingMode.HALF_UP))
                    .high(BigDecimal.valueOf(hi).setScale(2, RoundingMode.HALF_UP))
                    .low(BigDecimal.valueOf(lo).setScale(2, RoundingMode.HALF_UP))
                    .close(BigDecimal.valueOf(p).setScale(2, RoundingMode.HALF_UP))
                    .volume((long) (10000 + rng.nextInt(50000)))
                    .hint(i == 88 ? "ATH Majeur détecté - Volume en divergence" : (i == 95 ? "Cascade de liquidations - Support brisé" : null))
                    .build());
        }

        return DuelScenarioDto.builder()
                .id("BTC_2017")
                .codeName("ACTIF MYSTÈRE : DELTA-9")
                .category("Hyper-Croissance & Volatilité Extrême")
                .difficulty("EXTREME")
                .description("Un actif inconnu connaît une explosion parabolique sans précédent, suivie d'un retournement féroce. Sortez au sommet avant la purge.")
                .durationSeconds(120)
                .initialCapital(INITIAL_CAPITAL)
                .priceTrajectory(points)
                .realAssetSymbol("BTC/USD")
                .realAssetName("Bitcoin (Rally Historique 2017)")
                .realPeriod("Septembre - Décembre 2017")
                .historicalContext("La première frénésie mondiale crypto propulsant le Bitcoin de 4 000$ à 19 800$ avant une correction de -40% en quelques jours.")
                .build();
    }

    private DuelScenarioDto buildNvda2023Scenario() {
        List<DuelPricePointDto> points = new ArrayList<>();
        double p = 145.0;
        Random rng = new Random(101);
        for (int i = 0; i < 120; i++) {
            double openVal = p;
            double drift = (i == 40) ? 0.22 : 0.005; // Gap des résultats IA
            double shock = (rng.nextDouble() - 0.49) * 0.02;
            p = Math.max(50.0, p * (1.0 + drift + shock));
            double hi = Math.max(openVal, p) * (1.0 + 0.003 + rng.nextDouble() * 0.007);
            double lo = Math.max(20.0, Math.min(openVal, p) * (1.0 - (0.003 + rng.nextDouble() * 0.007)));
            points.add(DuelPricePointDto.builder()
                    .step(i + 1)
                    .open(BigDecimal.valueOf(openVal).setScale(2, RoundingMode.HALF_UP))
                    .high(BigDecimal.valueOf(hi).setScale(2, RoundingMode.HALF_UP))
                    .low(BigDecimal.valueOf(lo).setScale(2, RoundingMode.HALF_UP))
                    .close(BigDecimal.valueOf(p).setScale(2, RoundingMode.HALF_UP))
                    .volume((long) (50000 + rng.nextInt(150000)))
                    .hint(i == 40 ? "EARNINGS GAP +22% - Demande institutionnelle massive" : null)
                    .build());
        }

        return DuelScenarioDto.builder()
                .id("NVDA_AI_2023")
                .codeName("ACTIF MYSTÈRE : SILICON-AI")
                .category("Technologie & Super-Cycle IA")
                .difficulty("NORMAL")
                .description("Une action technologique bénéficie d'une rupture technologique historique. Surfez la tendance avec discipline.")
                .durationSeconds(120)
                .initialCapital(INITIAL_CAPITAL)
                .priceTrajectory(points)
                .realAssetSymbol("NVDA")
                .realAssetName("NVIDIA Corporation (Boom de l'IA Générative)")
                .realPeriod("Janvier - Juin 2023")
                .historicalContext("Le trimestre record propulsé par la demande mondiale pour les puces H100 et ChatGPT, transformant Nvidia en géant du trillion de dollars.")
                .build();
    }

    private DuelScenarioDto buildTsla2020Scenario() {
        List<DuelPricePointDto> points = new ArrayList<>();
        double p = 85.0;
        Random rng = new Random(77);
        for (int i = 0; i < 120; i++) {
            double openVal = p;
            double drift = (i > 30 && i < 80) ? 0.018 : (i >= 80 ? -0.006 : 0.003);
            double shock = (rng.nextDouble() - 0.47) * 0.035;
            p = Math.max(20.0, p * (1.0 + drift + shock));
            double hi = Math.max(openVal, p) * (1.0 + 0.004 + rng.nextDouble() * 0.012);
            double lo = Math.max(10.0, Math.min(openVal, p) * (1.0 - (0.004 + rng.nextDouble() * 0.012)));
            points.add(DuelPricePointDto.builder()
                    .step(i + 1)
                    .open(BigDecimal.valueOf(openVal).setScale(2, RoundingMode.HALF_UP))
                    .high(BigDecimal.valueOf(hi).setScale(2, RoundingMode.HALF_UP))
                    .low(BigDecimal.valueOf(lo).setScale(2, RoundingMode.HALF_UP))
                    .close(BigDecimal.valueOf(p).setScale(2, RoundingMode.HALF_UP))
                    .volume((long) (80000 + rng.nextInt(200000)))
                    .hint(i == 55 ? "Short-Squeeze en cours : Rachat forcé des positions vendeuses" : null)
                    .build());
        }

        return DuelScenarioDto.builder()
                .id("TSLA_2020")
                .codeName("ACTIF MYSTÈRE : QUANTUM-DRIVE")
                .category("Short Squeeze & Momentum")
                .difficulty("HARD")
                .description("Vendeurs à découvert piégés et ruée des traders particuliers. Le levier est à double tranchant.")
                .durationSeconds(120)
                .initialCapital(INITIAL_CAPITAL)
                .priceTrajectory(points)
                .realAssetSymbol("TSLA")
                .realAssetName("Tesla Inc. (Short Squeeze & Split)")
                .realPeriod("Année 2020")
                .historicalContext("La hausse stratosphérique de plus de +700% sur l'année 2020 détruisant les fonds de hedge funds short.")
                .build();
    }

    private DuelScenarioDto buildBrexit2016Scenario() {
        List<DuelPricePointDto> points = new ArrayList<>();
        double p = 1.4850;
        Random rng = new Random(888);
        for (int i = 0; i < 120; i++) {
            double openVal = p;
            double drift = (i >= 45 && i <= 60) ? -0.015 : 0.001; // Crash Brexit
            double shock = (rng.nextDouble() - 0.50) * 0.012;
            p = Math.max(0.8000, p * (1.0 + drift + shock));
            double hi = Math.max(openVal, p) * (1.0 + 0.001 + rng.nextDouble() * 0.003);
            double lo = Math.max(0.5000, Math.min(openVal, p) * (1.0 - (0.001 + rng.nextDouble() * 0.003)));
            points.add(DuelPricePointDto.builder()
                    .step(i + 1)
                    .open(BigDecimal.valueOf(openVal).setScale(4, RoundingMode.HALF_UP))
                    .high(BigDecimal.valueOf(hi).setScale(4, RoundingMode.HALF_UP))
                    .low(BigDecimal.valueOf(lo).setScale(4, RoundingMode.HALF_UP))
                    .close(BigDecimal.valueOf(p).setScale(4, RoundingMode.HALF_UP))
                    .volume((long) (200000 + rng.nextInt(400000)))
                    .hint(i == 46 ? "FLASH EVENT GÉOPOLITIQUE : Résultats du dépouillement en direct" : null)
                    .build());
        }

        return DuelScenarioDto.builder()
                .id("EURUSD_BREXIT_2016")
                .codeName("ACTIF MYSTÈRE : TITAN-FOREX")
                .category("Devises & Choc Géopolitique")
                .difficulty("HARD")
                .description("Une devise majeure s'effondre pendant la nuit suite à un vote géopolitique historique. Jouez la baisse ou protégez vos arrières.")
                .durationSeconds(120)
                .initialCapital(INITIAL_CAPITAL)
                .priceTrajectory(points)
                .realAssetSymbol("GBP/USD")
                .realAssetName("Livre Sterling vs Dollar US (Nuit du Brexit)")
                .realPeriod("23 - 24 Juin 2016")
                .historicalContext("Le vote historique des Britanniques pour quitter l'UE provoquant l'effondrement de 12% de la livre en quelques heures.")
                .build();
    }
}

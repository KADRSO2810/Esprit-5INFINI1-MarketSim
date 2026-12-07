package com.marketsimulator.controller;

import com.marketsimulator.dto.PortfolioStructurerRequest;
import com.marketsimulator.dto.PortfolioStructurerResponse;
import com.marketsimulator.dto.PortfolioSummaryDto;
import com.marketsimulator.dto.PositionDto;
import com.marketsimulator.dto.TradeDto;
import com.marketsimulator.dto.UpdateSlTpRequest;
import com.marketsimulator.dto.WalletDeckDtos.CreateWalletCardRequest;
import com.marketsimulator.dto.WalletDeckDtos.FundWalletCardRequest;
import com.marketsimulator.dto.WalletDeckDtos.WalletDeckResponse;
import com.marketsimulator.repository.UserRepository;
import com.marketsimulator.service.PortfolioService;
import com.marketsimulator.service.PortfolioStructurerService;
import com.marketsimulator.service.StopLossTakeProfitService;
import com.marketsimulator.service.WalletCardService;
import org.springframework.beans.factory.annotation.Autowired;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/portfolio")
@RequiredArgsConstructor
@Tag(name = "Portfolio", description = "Paper trading portfolio management")
@SecurityRequirement(name = "bearerAuth")
public class PortfolioController {

    private final PortfolioService portfolioService;
    private final PortfolioStructurerService portfolioStructurerService;
    private final StopLossTakeProfitService slTpService;
    private final UserRepository userRepository;

    @Autowired(required = false)
    private WalletCardService walletCardService;

    @Operation(summary = "Get portfolio summary (equity, cash, PnL)")
    @GetMapping("/summary")
    public ResponseEntity<PortfolioSummaryDto> getSummary(
            @AuthenticationPrincipal UserDetails userDetails) {
        Long userId = resolveUserId(userDetails);
        return ResponseEntity.ok(portfolioService.getSummary(userId));
    }

    @Operation(summary = "List open positions with live PnL")
    @GetMapping("/positions")
    public ResponseEntity<List<PositionDto>> getPositions(
            @AuthenticationPrincipal UserDetails userDetails) {
        Long userId = resolveUserId(userDetails);
        return ResponseEntity.ok(portfolioService.listPositions(userId));
    }

    @Operation(summary = "List trade history (most recent first)")
    @GetMapping("/trades")
    public ResponseEntity<List<TradeDto>> getTrades(
            @AuthenticationPrincipal UserDetails userDetails,
            @RequestParam(defaultValue = "50") int limit) {
        Long userId = resolveUserId(userDetails);
        return ResponseEntity.ok(portfolioService.listTrades(userId, limit));
    }

    @Operation(summary = "Configure or update Stop-Loss and Take-Profit for an open position")
    @PutMapping("/positions/{symbol}/sl-tp")
    public ResponseEntity<PositionDto> updateSlTp(
            @AuthenticationPrincipal UserDetails userDetails,
            @PathVariable String symbol,
            @Valid @RequestBody UpdateSlTpRequest request,
            @RequestParam(defaultValue = "0") Long sessionId) {
        Long userId = resolveUserId(userDetails);
        PositionDto updated = slTpService.updateSlTp(userId, symbol, request.getStopLoss(), request.getTakeProfit(), sessionId);
        return ResponseEntity.ok(updated);
    }

    @Operation(summary = "Remove Stop-Loss and Take-Profit from an open position")
    @DeleteMapping("/positions/{symbol}/sl-tp")
    public ResponseEntity<PositionDto> removeSlTp(
            @AuthenticationPrincipal UserDetails userDetails,
            @PathVariable String symbol,
            @RequestParam(defaultValue = "0") Long sessionId) {
        Long userId = resolveUserId(userDetails);
        PositionDto updated = slTpService.removeSlTp(userId, symbol, sessionId);
        return ResponseEntity.ok(updated);
    }

    @Operation(summary = "Run Hybrid Multi-Algorithm Portfolio Structurer (GMV + ERC + Min-CVaR + Inv-DD + CPPI Shield)")
    @PostMapping("/structurer")
    public ResponseEntity<PortfolioStructurerResponse> structurePortfolio(
            @AuthenticationPrincipal UserDetails userDetails,
            @RequestParam(defaultValue = "0") Long sessionId,
            @RequestBody(required = false) PortfolioStructurerRequest request) {
        Long userId = resolveUserId(userDetails);
        return ResponseEntity.ok(portfolioStructurerService.structurePortfolio(userId, sessionId, request));
    }

    @Operation(summary = "Get real wallet asset-class cards governed by Risk Management and Portfolio Structurer")
    @GetMapping("/wallet-cards")
    public ResponseEntity<WalletDeckResponse> getWalletCards(
            @AuthenticationPrincipal UserDetails userDetails,
            @RequestParam(defaultValue = "0") Long sessionId) {
        Long userId = resolveUserId(userDetails);
        return ResponseEntity.ok(walletCardService.getWalletDeck(userId, sessionId));
    }

    @Operation(summary = "Create an asset-class card slot in user wallet")
    @PostMapping("/wallet-cards")
    public ResponseEntity<WalletDeckResponse> createWalletCard(
            @AuthenticationPrincipal UserDetails userDetails,
            @RequestParam(defaultValue = "0") Long sessionId,
            @Valid @RequestBody CreateWalletCardRequest request) {
        Long userId = resolveUserId(userDetails);
        return ResponseEntity.ok(walletCardService.createCard(userId, sessionId, request));
    }

    @Operation(summary = "Delete an asset-class card and return allocated liquidity back to Liquidity Card")
    @DeleteMapping("/wallet-cards/{cardId}")
    public ResponseEntity<WalletDeckResponse> deleteWalletCard(
            @AuthenticationPrincipal UserDetails userDetails,
            @PathVariable Long cardId,
            @RequestParam(defaultValue = "0") Long sessionId) {
        Long userId = resolveUserId(userDetails);
        return ResponseEntity.ok(walletCardService.deleteCard(userId, sessionId, cardId));
    }

    @Operation(summary = "Transfer funds between Liquidity Card and an Asset-Class Card under Risk limits")
    @PostMapping("/wallet-cards/{cardId}/fund")
    public ResponseEntity<WalletDeckResponse> fundWalletCard(
            @AuthenticationPrincipal UserDetails userDetails,
            @PathVariable Long cardId,
            @RequestParam(defaultValue = "0") Long sessionId,
            @Valid @RequestBody FundWalletCardRequest request) {
        Long userId = resolveUserId(userDetails);
        return ResponseEntity.ok(walletCardService.fundCard(userId, sessionId, cardId, request));
    }

    @Operation(summary = "Withdraw 100% of an Asset-Class Card balance back to Liquidity Card")
    @PostMapping("/wallet-cards/{cardId}/withdraw-all")
    public ResponseEntity<WalletDeckResponse> withdrawAllFromWalletCard(
            @AuthenticationPrincipal UserDetails userDetails,
            @PathVariable Long cardId,
            @RequestParam(defaultValue = "0") Long sessionId) {
        Long userId = resolveUserId(userDetails);
        return ResponseEntity.ok(walletCardService.withdrawAllToLiquidity(userId, sessionId, cardId));
    }

    @Operation(summary = "Apply Portfolio Structurer HDSF allocation across wallet asset-class cards under Risk limits")
    @PostMapping("/wallet-cards/apply-structurer")
    public ResponseEntity<WalletDeckResponse> applyStructurerToWallet(
            @AuthenticationPrincipal UserDetails userDetails,
            @RequestParam(defaultValue = "0") Long sessionId,
            @RequestBody(required = false) PortfolioStructurerRequest request) {
        Long userId = resolveUserId(userDetails);
        return ResponseEntity.ok(walletCardService.applyStructurerToWallet(userId, sessionId, request));
    }

    // ── Helper ────────────────────────────────────────────────────────────────

    private Long resolveUserId(UserDetails userDetails) {
        return userRepository.findByEmail(userDetails.getUsername())
                .orElseThrow(() -> new RuntimeException("User not found"))
                .getId();
    }
}

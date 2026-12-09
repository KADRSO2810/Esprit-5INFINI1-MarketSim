package com.marketsimulator.controller;

import com.marketsimulator.dto.auth.AccountSecurityDtos.*;
import com.marketsimulator.service.AccountSecurityService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
@Tag(name = "Sécurité Compte & Google OAuth", description = "Réinitialisation mot de passe via email, changement mot de passe connecté, confirmation email et Google Sign-In + Pseudo")
public class AccountSecurityController {

    private final AccountSecurityService accountSecurityService;

    @Operation(summary = "Configuration publique Auth (Google Client ID, statut SMTP)")
    @GetMapping("/public-config")
    public ResponseEntity<PublicAuthConfigResponse> getPublicConfig() {
        return ResponseEntity.ok(accountSecurityService.getPublicConfig());
    }

    @Operation(summary = "Demander la réinitialisation du mot de passe par email (code 6 chiffres + lien)")
    @PostMapping("/forgot-password")
    public ResponseEntity<ForgotPasswordResponse> forgotPassword(@RequestBody ForgotPasswordRequest request) {
        return ResponseEntity.ok(accountSecurityService.requestPasswordReset(request));
    }

    @Operation(summary = "Réinitialiser le mot de passe via lien sécurisé ou (email + code 6 chiffres)")
    @PostMapping("/reset-password")
    public ResponseEntity<SimpleMessageResponse> resetPassword(@RequestBody ResetPasswordRequest request) {
        return ResponseEntity.ok(accountSecurityService.resetPassword(request));
    }

    @Operation(summary = "Changer son mot de passe en étant connecté (mot de passe actuel + nouveau + confirmation)")
    @PostMapping("/change-password")
    public ResponseEntity<SimpleMessageResponse> changePassword(
            @AuthenticationPrincipal UserDetails userDetails,
            @RequestBody ChangePasswordRequest request) {
        return ResponseEntity.ok(accountSecurityService.changePassword(userDetails.getUsername(), request));
    }

    @Operation(summary = "Confirmer son adresse email via le lien reçu dans le mail d'inscription MarketSim")
    @PostMapping("/verify-email")
    public ResponseEntity<SimpleMessageResponse> verifyEmail(@RequestBody VerifyEmailRequest request) {
        return ResponseEntity.ok(accountSecurityService.verifyEmail(request != null ? request.getToken() : null));
    }

    @Operation(summary = "Renvoyer l'email de confirmation MarketSim")
    @PostMapping("/resend-verification")
    public ResponseEntity<SimpleMessageResponse> resendVerification(@AuthenticationPrincipal UserDetails userDetails) {
        return ResponseEntity.ok(accountSecurityService.resendVerificationEmail(userDetails.getUsername()));
    }

    @Operation(summary = "Vérifier l'identité via Google OAuth pour réinitialiser son mot de passe")
    @PostMapping("/forgot-password/google")
    public ResponseEntity<GooglePasswordResetVerifyResponse> verifyGoogleForPasswordReset(
            @RequestBody GooglePasswordResetVerifyRequest request) {
        return ResponseEntity.ok(accountSecurityService.verifyGoogleForPasswordReset(request));
    }

    @Operation(summary = "Réinitialiser directement le mot de passe après vérification Google OAuth")
    @PostMapping("/reset-password/google")
    public ResponseEntity<SimpleMessageResponse> resetPasswordWithGoogle(
            @RequestBody GoogleResetPasswordDirectRequest request) {
        return ResponseEntity.ok(accountSecurityService.resetPasswordWithGoogle(request));
    }

    @Operation(summary = "Connexion ou inscription avec Google OAuth (avec choix obligatoire d'un @pseudo unique)")
    @PostMapping("/google")
    public ResponseEntity<GoogleLoginResponse> loginWithGoogle(@RequestBody GoogleLoginRequest request) {
        return ResponseEntity.ok(accountSecurityService.authenticateWithGoogle(request));
    }
}

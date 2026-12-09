package com.marketsimulator.service.mail;

import com.marketsimulator.domain.CertificationReward;
import com.marketsimulator.domain.MailOutbox;
import com.marketsimulator.domain.User;
import com.marketsimulator.repository.MailOutboxRepository;
import com.marketsimulator.repository.UserRepository;
import jakarta.mail.Authenticator;
import jakarta.mail.Message;
import jakarta.mail.PasswordAuthentication;
import jakarta.mail.Session;
import jakarta.mail.Transport;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Properties;

/**
 * Service officiel d'envoi d'emails MarketSim Quant (design Quantum Glass / Neon Obsidian) :
 * - Email de bienvenue à la connexion (Local & Google OAuth, envoyé en asynchrone vers Gmail)
 * - Confirmation d'inscription (Local & Google)
 * - Certification Académie & Récompense Admin
 * - Réinitialisation de mot de passe (Email/Code & Google) + Confirmation de modification
 * - Notifications de modération Admin (Kick, Ban, Débannissement)
 *
 * Envoie via SMTP STARTTLS (Gmail / Brevo / Jakarta Mail) si configuré, et archive systématiquement
 * chaque email HTML dans la table `mail_outbox` pour consultation et audit dans l'application.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class MarketSimMailService {

    private static final DateTimeFormatter FMT = DateTimeFormatter.ofPattern("dd/MM/yyyy à HH:mm");

    private final MailOutboxRepository mailOutboxRepository;

    @Autowired(required = false)
    private UserRepository userRepository;

    @Value("${app.mail.enabled:false}")
    private boolean mailEnabled;

    @Value("${app.mail.host:smtp.gmail.com}")
    private String smtpHost;

    @Value("${app.mail.port:587}")
    private int smtpPort;

    @Value("${app.mail.username:}")
    private String smtpUsername;

    @Value("${app.mail.password:}")
    private String smtpPassword;

    @Value("${app.mail.from:no-reply@marketsimulator.com}")
    private String mailFrom;

    @Value("${app.mail.from-name:MarketSim Quant}")
    private String mailFromName;

    @Value("${app.mail.starttls:true}")
    private boolean startTls;

    @Value("${app.frontend.base-url:http://localhost:5173}")
    private String frontendBaseUrl;

    public boolean isSmtpConfigured() {
        return mailEnabled
                && smtpHost != null && !smtpHost.isBlank()
                && smtpUsername != null && !smtpUsername.isBlank()
                && smtpPassword != null && !smtpPassword.isBlank();
    }

    /**
     * Envoi asynchrone de l'email de bienvenue lors d'une connexion (0 ms d'impact sur /api/auth/login ou /google).
     */
    @Async
    public void sendLoginWelcomeAsync(Long userId, String loginMethod) {
        if (userId == null || userRepository == null) return;
        try {
            userRepository.findById(userId).ifPresent(user -> sendLoginWelcome(user, loginMethod));
        } catch (Exception ex) {
            log.warn("Envoi asynchrone de l'email de bienvenue au login différé (userId={}): {}", userId, ex.getMessage());
        }
    }

    @Transactional
    public MailOutbox sendLoginWelcome(User user, String loginMethod) {
        if (user == null || user.getEmail() == null) return null;
        String pseudo = safePseudo(user);
        String baseUrl = cleanBaseUrl();
        String appUrl = baseUrl + "/app";
        String resetUrl = baseUrl + "/forgot-password";
        String methodLabel = (loginMethod != null && !loginMethod.isBlank()) ? loginMethod : "Email & Mot de passe";
        String loginTime = LocalDateTime.now().format(FMT);

        String subject = "Bienvenue sur MarketSim Quant, @" + pseudo + " — Salle de marché prête";

        String innerHtml = """
                <!-- Hero Card Quantum Glass -->
                <div style="padding:24px 24px 22px 24px;background:linear-gradient(135deg,#0D1B34 0%%,#16133A 55%%,#0B1426 100%%);border:1px solid #1E3A5F;border-radius:16px;margin-bottom:20px;">
                  <div style="display:inline-block;padding:4px 12px;border-radius:999px;background:#052E16;border:1px solid #16A34A;color:#4ADE80;font-size:11px;font-weight:700;letter-spacing:0.6px;margin-bottom:14px;">
                    ● CONNEXION RÉUSSIE · TERMINAL LIVE
                  </div>
                  <h1 style="margin:0 0 10px 0;color:#F8FAFC;font-size:24px;line-height:1.25;font-weight:800;letter-spacing:-0.4px;">
                    Bienvenue sur MarketSim Quant, <span style="color:#38BDF8;">@%s</span> !
                  </h1>
                  <p style="margin:0;color:#CBD5E1;font-size:14px;line-height:1.65;">
                    Ravi de vous retrouver dans votre salle de marché institutionnelle. Vos flux temps réel
                    <strong style="color:#F8FAFC;">Actions US &amp; Crypto 24/7</strong>, votre portefeuille Paper Trading et vos moteurs
                    d’<strong style="color:#A78BFA;">IA explicable (SHAP &amp; FinBERT)</strong> sont prêts pour votre session.
                  </p>
                </div>

                <!-- Session Telemetry Row -->
                <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="border-collapse:separate;border-spacing:8px 0;margin:0 -8px 20px -8px;">
                  <tr>
                    <td width="33%%" style="background:#0F172A;border:1px solid #1E293B;border-radius:12px;padding:12px 14px;vertical-align:top;">
                      <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.9px;color:#64748B;font-weight:700;">Identifiant</div>
                      <div style="font-size:13px;font-weight:700;color:#38BDF8;font-family:monospace;margin-top:4px;">@%s</div>
                    </td>
                    <td width="34%%" style="background:#0F172A;border:1px solid #1E293B;border-radius:12px;padding:12px 14px;vertical-align:top;">
                      <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.9px;color:#64748B;font-weight:700;">Méthode</div>
                      <div style="font-size:13px;font-weight:700;color:#F8FAFC;margin-top:4px;">%s</div>
                    </td>
                    <td width="33%%" style="background:#0F172A;border:1px solid #1E293B;border-radius:12px;padding:12px 14px;vertical-align:top;">
                      <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.9px;color:#64748B;font-weight:700;">Session ouverte</div>
                      <div style="font-size:12px;font-weight:700;color:#E2E8F0;margin-top:4px;">%s</div>
                    </td>
                  </tr>
                </table>

                <!-- Quick Modules Grid -->
                <div style="font-size:11px;text-transform:uppercase;letter-spacing:1.1px;color:#94A3B8;font-weight:700;margin:0 0 10px 2px;">
                  Votre écosystème quantitatif prêt à l'emploi
                </div>
                <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="border-collapse:separate;border-spacing:8px;margin:0 -8px 22px -8px;">
                  <tr>
                    <td width="50%%" style="background:#0A1222;border:1px solid #1E293B;border-radius:12px;padding:13px 14px;vertical-align:top;">
                      <div style="font-size:13px;font-weight:700;color:#38BDF8;">Terminal Live &amp; Paper Desk</div>
                      <div style="font-size:12px;color:#94A3B8;line-height:1.5;margin-top:4px;">Cotations temps réel, chandeliers OHLC et ordres simulés sur capital virtuel.</div>
                    </td>
                    <td width="50%%" style="background:#0A1222;border:1px solid #1E293B;border-radius:12px;padding:13px 14px;vertical-align:top;">
                      <div style="font-size:13px;font-weight:700;color:#A78BFA;">AI Stress Testing &amp; SHAP</div>
                      <div style="font-size:12px;color:#94A3B8;line-height:1.5;margin-top:4px;">Chocs macroéconomiques bancaires et explicabilité locale de chaque variable.</div>
                    </td>
                  </tr>
                  <tr>
                    <td width="50%%" style="background:#0A1222;border:1px solid #1E293B;border-radius:12px;padding:13px 14px;vertical-align:top;">
                      <div style="font-size:13px;font-weight:700;color:#34D399;">Backtesting &amp; Strategy Lab</div>
                      <div style="font-size:12px;color:#94A3B8;line-height:1.5;margin-top:4px;">Validez vos stratégies SMA, RSI et Breakout avec Sharpe &amp; Max Drawdown.</div>
                    </td>
                    <td width="50%%" style="background:#0A1222;border:1px solid #1E293B;border-radius:12px;padding:13px 14px;vertical-align:top;">
                      <div style="font-size:13px;font-weight:700;color:#FB7185;">Flash Crash Arena &amp; Duels 1v1</div>
                      <div style="font-size:12px;color:#94A3B8;line-height:1.5;margin-top:4px;">Revivez les grands krachs historiques et affrontez d'autres traders en direct.</div>
                    </td>
                  </tr>
                </table>

                <!-- Primary CTA -->
                <div style="text-align:center;margin:24px 0 22px 0;">
                  <a href="%s" style="display:inline-block;padding:14px 30px;background:linear-gradient(90deg,#38BDF8 0%%,#0EA5E9 100%%);color:#060A13;font-size:14px;font-weight:800;text-decoration:none;border-radius:12px;letter-spacing:0.2px;">
                    Ouvrir mon Terminal Live &rarr;
                  </a>
                </div>

                <!-- Security Notice -->
                <div style="padding:13px 16px;background:#070C17;border:1px solid #1E293B;border-radius:12px;font-size:12px;color:#94A3B8;line-height:1.55;">
                  <strong style="color:#E2E8F0;">Sécurité de votre compte :</strong>
                  Vous n'êtes pas à l'origine de cette connexion sur <span style="color:#CBD5E1;">%s</span> ?
                  <a href="%s" style="color:#38BDF8;font-weight:700;text-decoration:none;">Réinitialisez immédiatement votre mot de passe &rarr;</a>
                </div>
                """.formatted(
                escape(pseudo),
                escape(pseudo),
                escape(methodLabel),
                escape(loginTime),
                escape(appUrl),
                escape(user.getEmail()),
                escape(resetUrl)
        );

        String preview = "Bienvenue sur MarketSim Quant @" + pseudo + " ! Connexion via " + methodLabel + " le " + loginTime + ".";
        return dispatchAndArchive(
                user,
                "LOGIN_WELCOME",
                subject,
                wrapBrandLayout("Bienvenue · Terminal Live", "#38BDF8", innerHtml),
                preview
        );
    }

    @Transactional
    public MailOutbox sendRegisterConfirmation(User user, String verificationToken) {
        if (user == null || user.getEmail() == null) return null;
        String pseudo = safePseudo(user);
        String baseUrl = cleanBaseUrl();
        boolean hasToken = verificationToken != null && !verificationToken.isBlank();
        String verifyUrl = hasToken ? baseUrl + "/verify-email?token=" + verificationToken : baseUrl + "/app";

        String subject = hasToken
                ? "Bienvenue sur MarketSim Quant — Confirmez votre inscription (@" + pseudo + ")"
                : "Bienvenue sur MarketSim Quant — Compte Google activé (@" + pseudo + ")";

        String ctaBlock = hasToken
                ? """
                  <div style="text-align:center;margin:24px 0 18px 0;">
                    <a href="%s" style="display:inline-block;padding:14px 28px;background:linear-gradient(90deg,#38BDF8 0%%,#0EA5E9 100%%);color:#060A13;font-size:14px;font-weight:800;text-decoration:none;border-radius:12px;">
                      Confirmer mon adresse email &rarr;
                    </a>
                  </div>
                  <p style="font-size:12px;color:#94A3B8;word-break:break-all;text-align:center;">
                    Lien direct : <a href="%s" style="color:#38BDF8;">%s</a>
                  </p>
                  """.formatted(escape(verifyUrl), escape(verifyUrl), escape(verifyUrl))
                : """
                  <div style="margin:18px 0;padding:14px 16px;background:#052E16;border:1px solid #16A34A;border-radius:12px;color:#86EFAC;font-size:13px;line-height:1.55;">
                    <strong>Compte Google vérifié :</strong> votre adresse email est confirmée et votre portefeuille virtuel de 100 000 $ est immédiatement actif.
                  </div>
                  <div style="text-align:center;margin:22px 0;">
                    <a href="%s" style="display:inline-block;padding:14px 28px;background:linear-gradient(90deg,#38BDF8 0%%,#0EA5E9 100%%);color:#060A13;font-size:14px;font-weight:800;text-decoration:none;border-radius:12px;">
                      Ouvrir ma Salle de Marché &rarr;
                    </a>
                  </div>
                  """.formatted(escape(verifyUrl));

        String innerHtml = """
                <div style="padding:22px;background:linear-gradient(135deg,#0D1B34 0%%,#16133A 100%%);border:1px solid #1E3A5F;border-radius:16px;margin-bottom:18px;">
                  <h2 style="margin:0 0 10px 0;color:#F8FAFC;font-size:22px;font-weight:800;">Bienvenue sur MarketSim Quant, <span style="color:#38BDF8;">@%s</span> !</h2>
                  <p style="margin:0;color:#CBD5E1;font-size:14px;line-height:1.6;">
                    Votre compte Trader a bien été créé avec le pseudo unique et définitif
                    <strong style="color:#38BDF8;">@%s</strong>.
                  </p>
                </div>
                <div style="margin:16px 0;padding:16px 18px;background:#0F172A;border:1px solid #1E293B;border-radius:12px;font-size:13px;color:#CBD5E1;line-height:1.7;">
                  <div><strong style="color:#94A3B8;">Email :</strong> <span style="color:#F8FAFC;">%s</span></div>
                  <div><strong style="color:#94A3B8;">Pseudo unique :</strong> <span style="color:#38BDF8;font-family:monospace;font-weight:700;">@%s</span></div>
                  <div><strong style="color:#94A3B8;">Capital Paper Trading initial :</strong> <span style="color:#34D399;font-weight:700;">100 000 USD</span></div>
                </div>
                %s
                """.formatted(escape(pseudo), escape(pseudo), escape(user.getEmail()), escape(pseudo), ctaBlock);

        String preview = hasToken
                ? "Confirmation d'inscription MarketSim pour @" + pseudo + " — cliquez pour vérifier votre adresse email."
                : "Bienvenue sur MarketSim Quant @" + pseudo + " — compte Google confirmé et actif.";

        return dispatchAndArchive(
                user,
                "REGISTER_CONFIRMATION",
                subject,
                wrapBrandLayout("Bienvenue · Inscription", "#38BDF8", innerHtml),
                preview
        );
    }

    @Transactional
    public MailOutbox sendCertificationEarned(User user, String certTitle, BigDecimal scorePct, String certificateId) {
        if (user == null || user.getEmail() == null) return null;
        String pseudo = safePseudo(user);
        String scoreStr = scorePct != null ? scorePct.setScale(1, RoundingMode.HALF_UP) + "%" : "100%";
        String academyUrl = cleanBaseUrl() + "/app/academy";
        String subject = "Félicitations @" + pseudo + " ! Certification MarketSim obtenue : " + certTitle;

        String innerHtml = """
                <h2 style="margin:0 0 12px 0;color:#FBBF24;font-size:20px;">Certification Officielle Débloquée</h2>
                <p style="color:#CBD5E1;font-size:14px;line-height:1.6;">
                  Félicitations <strong style="color:#38BDF8;">@%s</strong> ! Vous avez validé l'ensemble des cours et l'examen QCM de l'Académie Financière MarketSim.
                </p>
                <div style="margin:18px 0;padding:16px 18px;background:#1E1B4B;border:1px solid #4338CA;border-radius:12px;">
                  <div style="font-size:11px;text-transform:uppercase;letter-spacing:1.2px;color:#A5B4FC;font-weight:700;">Diplôme Certifié MarketSim</div>
                  <div style="font-size:18px;font-weight:800;color:#FFFFFF;margin-top:4px;">%s</div>
                  <div style="margin-top:10px;font-size:13px;color:#CBD5E1;">
                    <div><strong>Score d'examen :</strong> <span style="color:#34D399;font-weight:700;">%s</span></div>
                    <div><strong>Numéro de certificat :</strong> <span style="font-family:monospace;color:#FBBF24;">%s</span></div>
                    <div><strong>Date d'obtention :</strong> %s</div>
                  </div>
                </div>
                <p style="color:#CBD5E1;font-size:13px;line-height:1.6;">
                  L'administrateur a été notifié de votre réussite et pourra vous attribuer un <strong>Pack Récompense Officiel</strong> (Bonus Cash, Points XP, Mention et Privilèges VIP).
                </p>
                <div style="margin:22px 0;text-align:center;">
                  <a href="%s" style="display:inline-block;padding:13px 26px;background:#F59E0B;color:#0F172A;font-weight:800;text-decoration:none;border-radius:12px;">
                    Télécharger mon Certificat PDF &rarr;
                  </a>
                </div>
                """.formatted(
                escape(pseudo),
                escape(certTitle),
                escape(scoreStr),
                escape(certificateId != null ? certificateId : "ESPRIT-MS-2026"),
                LocalDateTime.now().format(FMT),
                escape(academyUrl)
        );

        String preview = "Certification '" + certTitle + "' validée avec " + scoreStr + " (ID: " + certificateId + ").";
        return dispatchAndArchive(user, "CERTIFICATION_EARNED", subject, wrapBrandLayout("Académie Financière", "#F59E0B", innerHtml), preview);
    }

    @Transactional
    public MailOutbox sendCertificationRewardGranted(User user, CertificationReward reward) {
        if (user == null || user.getEmail() == null || reward == null) return null;
        String pseudo = safePseudo(user);
        String academyUrl = cleanBaseUrl() + "/app/academy";
        String cashStr = reward.getCashBonusAmount() != null && reward.getCashBonusAmount().compareTo(BigDecimal.ZERO) > 0
                ? "+$" + reward.getCashBonusAmount().setScale(2, RoundingMode.HALF_UP)
                : "Aucun bonus cash";
        int xp = reward.getXpBonusPoints() != null ? reward.getXpBonusPoints() : 0;

        String subject = "Récompense Admin MarketSim attribuée : " + reward.getRewardTitle();

        StringBuilder perks = new StringBuilder();
        if (reward.getCashBonusAmount() != null && reward.getCashBonusAmount().compareTo(BigDecimal.ZERO) > 0) {
            perks.append("<li style=\"margin:6px 0;\"><strong style=\"color:#34D399;\">Capital Bonus crédité :</strong> ")
                    .append(escape(cashStr)).append(" (injecté dans votre portefeuille Paper Trading)</li>");
        }
        if (xp > 0) {
            perks.append("<li style=\"margin:6px 0;\"><strong style=\"color:#A78BFA;\">Points XP Académie :</strong> +")
                    .append(xp).append(" XP</li>");
        }
        if (reward.getHonorsTitle() != null && !reward.getHonorsTitle().isBlank()) {
            perks.append("<li style=\"margin:6px 0;\"><strong style=\"color:#FBBF24;\">Mention Honorifique :</strong> ")
                    .append(escape(reward.getHonorsTitle())).append("</li>");
        }
        if (reward.getVipPrivilegeLabel() != null && !reward.getVipPrivilegeLabel().isBlank()) {
            perks.append("<li style=\"margin:6px 0;\"><strong style=\"color:#38BDF8;\">Privilège VIP Desk :</strong> ")
                    .append(escape(reward.getVipPrivilegeLabel())).append("</li>");
        }

        String adminNoteBlock = (reward.getAdminNote() != null && !reward.getAdminNote().isBlank())
                ? "<div style=\"margin:14px 0;padding:12px 14px;background:#0F172A;border-left:3px solid #F59E0B;color:#E2E8F0;font-size:13px;\"><strong>Mot de l'Admin :</strong> "
                + escape(reward.getAdminNote()) + "</div>"
                : "";

        String innerHtml = """
                <h2 style="margin:0 0 12px 0;color:#34D399;font-size:20px;">Récompense Officielle Attribuée !</h2>
                <p style="color:#CBD5E1;font-size:14px;line-height:1.6;">
                  Bravo <strong style="color:#38BDF8;">@%s</strong> ! Suite à votre certification
                  <strong>%s</strong>, l'administrateur MarketSim vous a décerné le pack
                  <strong style="color:#FBBF24;">%s</strong>.
                </p>
                <div style="margin:16px 0;padding:16px;background:#022C22;border:1px solid #047857;border-radius:12px;color:#ECFDF5;font-size:13px;">
                  <ul style="margin:0;padding-left:18px;">%s</ul>
                </div>
                %s
                <div style="margin:22px 0;text-align:center;">
                  <a href="%s" style="display:inline-block;padding:13px 26px;background:#10B981;color:#FFFFFF;font-weight:800;text-decoration:none;border-radius:12px;">
                    Voir mes Récompenses &amp; Certificat &rarr;
                  </a>
                </div>
                """.formatted(
                escape(pseudo),
                escape(reward.getCertificateTitle()),
                escape(reward.getRewardTitle()),
                perks.toString(),
                adminNoteBlock,
                escape(academyUrl)
        );

        String preview = "Récompense '" + reward.getRewardTitle() + "' (" + cashStr + ", +" + xp + " XP) attribuée par l'Admin.";
        return dispatchAndArchive(user, "CERTIFICATION_REWARD", subject, wrapBrandLayout("Récompense Admin", "#34D399", innerHtml), preview);
    }

    @Transactional
    public MailOutbox sendPasswordReset(User user, String resetToken, String resetCode) {
        if (user == null || user.getEmail() == null) return null;
        String pseudo = safePseudo(user);
        String resetUrl = cleanBaseUrl() + "/reset-password?token=" + resetToken + "&email=" + user.getEmail();
        String subject = "MarketSim Quant — Réinitialisation de mot de passe (Code : " + resetCode + ")";

        String innerHtml = """
                <h2 style="margin:0 0 12px 0;color:#F8FAFC;font-size:21px;font-weight:800;">Réinitialisation de votre mot de passe</h2>
                <p style="color:#CBD5E1;font-size:14px;line-height:1.6;">
                  Bonjour <strong style="color:#38BDF8;">@%s</strong>, nous avons reçu une demande de réinitialisation de mot de passe pour votre compte MarketSim Quant.
                </p>
                <div style="margin:20px 0;padding:20px;background:linear-gradient(135deg,#0F172A 0%%,#16133A 100%%);border:1px solid #334155;border-radius:14px;text-align:center;">
                  <div style="font-size:11px;text-transform:uppercase;letter-spacing:1.5px;color:#94A3B8;font-weight:700;">Votre code de vérification à 6 chiffres</div>
                  <div style="font-size:34px;font-weight:900;letter-spacing:8px;color:#38BDF8;font-family:monospace;margin-top:10px;">%s</div>
                  <div style="font-size:12px;color:#94A3B8;margin-top:8px;">Valable pendant 30 minutes · Usage unique</div>
                </div>
                <div style="margin:22px 0;text-align:center;">
                  <a href="%s" style="display:inline-block;padding:14px 28px;background:linear-gradient(90deg,#38BDF8 0%%,#0EA5E9 100%%);color:#060A13;font-size:14px;font-weight:800;text-decoration:none;border-radius:12px;">
                    Choisir un nouveau mot de passe &rarr;
                  </a>
                </div>
                <p style="font-size:12px;color:#94A3B8;line-height:1.55;">
                  Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet email — votre mot de passe actuel restera inchangé.
                </p>
                """.formatted(escape(pseudo), escape(resetCode), escape(resetUrl));

        String preview = "Code de réinitialisation MarketSim : " + resetCode + " (valable 30 min) ou cliquez sur le lien sécurisé.";
        return dispatchAndArchive(user, "PASSWORD_RESET", subject, wrapBrandLayout("Sécurité · Mot de passe", "#38BDF8", innerHtml), preview);
    }

    @Transactional
    public MailOutbox sendPasswordChangedNotice(User user) {
        if (user == null || user.getEmail() == null) return null;
        String pseudo = safePseudo(user);
        String subject = "MarketSim Quant — Votre mot de passe a été modifié";

        String innerHtml = """
                <h2 style="margin:0 0 12px 0;color:#34D399;font-size:21px;font-weight:800;">Mot de passe mis à jour avec succès</h2>
                <p style="color:#CBD5E1;font-size:14px;line-height:1.6;">
                  Bonjour <strong style="color:#38BDF8;">@%s</strong>, le mot de passe associé à votre compte MarketSim Quant
                  (<strong style="color:#F8FAFC;">%s</strong>) a été modifié le <strong>%s</strong>.
                  Toutes les anciennes sessions actives ont été automatiquement déconnectées par sécurité.
                </p>
                <div style="color:#FCA5A5;font-size:13px;background:#450A0A;border:1px solid #991B1B;padding:14px 16px;border-radius:12px;line-height:1.55;">
                  Si vous n'avez pas effectué cette modification, contactez immédiatement l'administrateur ou réinitialisez votre accès avec Google.
                </div>
                """.formatted(escape(pseudo), escape(user.getEmail()), LocalDateTime.now().format(FMT));

        String preview = "Confirmation : le mot de passe du compte @" + pseudo + " vient d'être mis à jour.";
        return dispatchAndArchive(user, "PASSWORD_CHANGED", subject, wrapBrandLayout("Alerte Sécurité", "#34D399", innerHtml), preview);
    }

    @Async
    public void sendSessionKickedNoticeAsync(Long userId, String reason) {
        if (userId == null || userRepository == null) return;
        try {
            userRepository.findById(userId).ifPresent(user -> sendSessionKickedNotice(user, reason));
        } catch (Exception ex) {
            log.warn("Envoi asynchrone notice kick différé (userId={}): {}", userId, ex.getMessage());
        }
    }

    @Transactional
    public MailOutbox sendSessionKickedNotice(User user, String reason) {
        if (user == null || user.getEmail() == null) return null;
        String pseudo = safePseudo(user);
        String loginUrl = cleanBaseUrl() + "/login";
        String motif = (reason != null && !reason.isBlank()) ? reason.trim() : "Action de modération administrative";
        String subject = "MarketSim Quant — Votre session a été déconnectée par un administrateur";

        String innerHtml = """
                <h2 style="margin:0 0 12px 0;color:#FBBF24;font-size:21px;font-weight:800;">Session interrompue (Kick)</h2>
                <p style="color:#CBD5E1;font-size:14px;line-height:1.6;">
                  Bonjour <strong style="color:#38BDF8;">@%s</strong>, votre session active sur MarketSim Quant a été fermée par un administrateur le <strong>%s</strong>.
                </p>
                <div style="margin:16px 0;padding:14px 16px;background:#1C1917;border:1px solid #B45309;border-radius:12px;color:#FDE68A;font-size:13px;">
                  <strong>Motif indiqué :</strong> %s
                </div>
                <p style="color:#CBD5E1;font-size:13px;line-height:1.6;">
                  Votre compte reste actif : vous pouvez vous reconnecter dès maintenant en respectant les règles de la salle de marché.
                </p>
                <div style="margin:22px 0;text-align:center;">
                  <a href="%s" style="display:inline-block;padding:12px 24px;background:#F59E0B;color:#0F172A;font-weight:800;text-decoration:none;border-radius:12px;">
                    Se reconnecter &rarr;
                  </a>
                </div>
                """.formatted(escape(pseudo), LocalDateTime.now().format(FMT), escape(motif), escape(loginUrl));

        String preview = "Votre session @" + pseudo + " a été déconnectée par un administrateur (" + motif + ").";
        return dispatchAndArchive(user, "ADMIN_KICK", subject, wrapBrandLayout("Modération · Kick", "#F59E0B", innerHtml), preview);
    }

    @Async
    public void sendAccountBannedNoticeAsync(Long userId, String reason, LocalDateTime bannedUntil) {
        if (userId == null || userRepository == null) return;
        try {
            userRepository.findById(userId).ifPresent(user -> sendAccountBannedNotice(user, reason, bannedUntil));
        } catch (Exception ex) {
            log.warn("Envoi asynchrone notice ban différé (userId={}): {}", userId, ex.getMessage());
        }
    }

    @Transactional
    public MailOutbox sendAccountBannedNotice(User user, String reason, LocalDateTime bannedUntil) {
        if (user == null || user.getEmail() == null) return null;
        String pseudo = safePseudo(user);
        String motif = (reason != null && !reason.isBlank()) ? reason.trim() : "Non-respect des règles de la plateforme";
        String duree = bannedUntil != null ? "Jusqu'au " + bannedUntil.format(FMT) : "Permanente";
        String subject = "MarketSim Quant — Suspension de votre compte (@" + pseudo + ")";

        String innerHtml = """
                <h2 style="margin:0 0 12px 0;color:#FB7185;font-size:21px;font-weight:800;">Compte suspendu par l'administration</h2>
                <p style="color:#CBD5E1;font-size:14px;line-height:1.6;">
                  Bonjour <strong style="color:#38BDF8;">@%s</strong>, votre accès à MarketSim Quant a été suspendu le <strong>%s</strong>.
                </p>
                <div style="margin:16px 0;padding:16px;background:#450A0A;border:1px solid #BE123C;border-radius:12px;color:#FECDD3;font-size:13px;line-height:1.7;">
                  <div><strong>Motif :</strong> %s</div>
                  <div><strong>Durée :</strong> %s</div>
                </div>
                <p style="color:#94A3B8;font-size:12px;line-height:1.55;">
                  Si vous pensez qu'il s'agit d'une erreur, veuillez contacter l'équipe d'administration MarketSim Quant.
                </p>
                """.formatted(escape(pseudo), LocalDateTime.now().format(FMT), escape(motif), escape(duree));

        String preview = "Suspension du compte @" + pseudo + " (" + duree + ") — Motif : " + motif;
        return dispatchAndArchive(user, "ADMIN_BAN", subject, wrapBrandLayout("Modération · Suspension", "#F43F5E", innerHtml), preview);
    }

    @Async
    public void sendAccountUnbannedNoticeAsync(Long userId) {
        if (userId == null || userRepository == null) return;
        try {
            userRepository.findById(userId).ifPresent(this::sendAccountUnbannedNotice);
        } catch (Exception ex) {
            log.warn("Envoi asynchrone notice unban différé (userId={}): {}", userId, ex.getMessage());
        }
    }

    @Transactional
    public MailOutbox sendAccountUnbannedNotice(User user) {
        if (user == null || user.getEmail() == null) return null;
        String pseudo = safePseudo(user);
        String loginUrl = cleanBaseUrl() + "/login";
        String subject = "MarketSim Quant — Votre compte @" + pseudo + " a été réactivé";

        String innerHtml = """
                <h2 style="margin:0 0 12px 0;color:#34D399;font-size:21px;font-weight:800;">Suspension levée · Compte réactivé</h2>
                <p style="color:#CBD5E1;font-size:14px;line-height:1.6;">
                  Bonjour <strong style="color:#38BDF8;">@%s</strong>, la suspension de votre compte MarketSim Quant a été levée par un administrateur.
                  Vous pouvez de nouveau accéder à votre salle de marché.
                </p>
                <div style="margin:22px 0;text-align:center;">
                  <a href="%s" style="display:inline-block;padding:13px 26px;background:linear-gradient(90deg,#34D399 0%%,#10B981 100%%);color:#041209;font-weight:800;text-decoration:none;border-radius:12px;">
                    Accéder à MarketSim Quant &rarr;
                  </a>
                </div>
                """.formatted(escape(pseudo), escape(loginUrl));

        String preview = "Bonne nouvelle @" + pseudo + " : votre compte MarketSim Quant a été débanni et réactivé.";
        return dispatchAndArchive(user, "ADMIN_UNBAN", subject, wrapBrandLayout("Compte Réactivé", "#34D399", innerHtml), preview);
    }

    @Transactional(readOnly = true)
    public List<MailOutbox> getEmailsForUser(User user) {
        return mailOutboxRepository.findTop50ByRecipientUserIdOrRecipientEmailIgnoreCaseOrderByCreatedAtDesc(
                user.getId(), user.getEmail());
    }

    @Transactional(readOnly = true)
    public List<MailOutbox> getAllOutbox() {
        return mailOutboxRepository.findTop100ByOrderByCreatedAtDesc();
    }

    private MailOutbox dispatchAndArchive(User recipient, String mailType, String subject, String htmlBody, String preview) {
        String status = "LOCAL_INBOX";
        String errorMessage = null;

        if (isSmtpConfigured()) {
            try {
                sendViaJakartaSmtp(recipient.getEmail(), subject, htmlBody);
                status = "SENT";
                log.info("Email MarketSim [{}] envoyé via SMTP à {}", mailType, recipient.getEmail());
            } catch (Exception ex) {
                status = "FAILED";
                errorMessage = ex.getMessage();
                log.warn("Échec envoi SMTP [{}] vers {} (archivé dans mail_outbox): {}",
                        mailType, recipient.getEmail(), ex.getMessage());
            }
        } else {
            log.info("Email MarketSim [{}] archivé en boîte locale (SMTP désactivé) pour {} : {}",
                    mailType, recipient.getEmail(), subject);
        }

        MailOutbox record = MailOutbox.builder()
                .recipientEmail(recipient.getEmail())
                .recipientUserId(recipient.getId())
                .mailType(mailType)
                .subject(subject.length() > 240 ? subject.substring(0, 240) : subject)
                .htmlBody(htmlBody)
                .plainPreview(preview)
                .deliveryStatus(status)
                .errorMessage(errorMessage)
                .build();

        return mailOutboxRepository.save(record);
    }

    private void sendViaJakartaSmtp(String toEmail, String subject, String htmlBody) throws Exception {
        Properties props = new Properties();
        props.put("mail.smtp.auth", "true");
        props.put("mail.smtp.host", smtpHost);
        props.put("mail.smtp.port", String.valueOf(smtpPort));
        props.put("mail.smtp.starttls.enable", String.valueOf(startTls));
        props.put("mail.smtp.starttls.required", String.valueOf(startTls));
        props.put("mail.smtp.ssl.protocols", "TLSv1.2 TLSv1.3");
        props.put("mail.smtp.connectiontimeout", "8000");
        props.put("mail.smtp.timeout", "8000");
        props.put("mail.smtp.writetimeout", "8000");

        Session session = Session.getInstance(props, new Authenticator() {
            @Override
            protected PasswordAuthentication getPasswordAuthentication() {
                return new PasswordAuthentication(smtpUsername, smtpPassword);
            }
        });

        MimeMessage message = new MimeMessage(session);
        String senderAddr = (mailFrom != null && !mailFrom.isBlank()) ? mailFrom : smtpUsername;
        message.setFrom(new InternetAddress(senderAddr, mailFromName, StandardCharsets.UTF_8.name()));
        message.setRecipients(Message.RecipientType.TO, InternetAddress.parse(toEmail, false));
        message.setSubject(subject, StandardCharsets.UTF_8.name());
        message.setContent(htmlBody, "text/html; charset=UTF-8");
        Transport.send(message);
    }

    private String wrapBrandLayout(String badgeLabel, String accentHex, String bodyHtml) {
        return """
                <!DOCTYPE html>
                <html lang="fr">
                <head>
                  <meta charset="UTF-8" />
                  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
                  <meta name="color-scheme" content="dark" />
                  <meta name="supported-color-schemes" content="dark" />
                </head>
                <body style="margin:0;padding:24px 12px;background:#040711;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#F8FAFC;">
                  <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:0 auto;background:#0B1220;border:1px solid #1E293B;border-radius:20px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,0.55);">
                    <!-- Top Quantum Energy Gradient Accent Bar -->
                    <tr>
                      <td style="height:4px;background:linear-gradient(90deg,#38BDF8 0%%,#8B5CF6 55%%,#D946EF 100%%);font-size:0;line-height:0;">&nbsp;</td>
                    </tr>
                    <!-- Institutional Brand Header -->
                    <tr>
                      <td style="padding:20px 26px;background:linear-gradient(135deg,#0B1325 0%%,#13112E 100%%);border-bottom:1px solid #1E293B;">
                        <table role="presentation" width="100%%" cellspacing="0" cellpadding="0">
                          <tr>
                            <td style="vertical-align:middle;">
                              <span style="display:inline-block;width:30px;height:30px;line-height:30px;text-align:center;border-radius:9px;background:linear-gradient(135deg,#0EA5E9 0%%,#8B5CF6 100%%);color:#060A13;font-weight:900;font-size:14px;vertical-align:middle;margin-right:10px;">&#8599;</span>
                              <span style="font-size:18px;font-weight:900;color:#FFFFFF;letter-spacing:-0.4px;vertical-align:middle;">MarketSim</span>
                              <span style="margin-left:6px;font-size:10px;font-weight:800;padding:2px 7px;border-radius:6px;background:#0C2340;color:#38BDF8;border:1px solid #1E40AF;letter-spacing:0.8px;vertical-align:middle;">QUANT</span>
                            </td>
                            <td align="right" style="vertical-align:middle;">
                              <span style="display:inline-block;font-size:11px;font-weight:700;padding:4px 11px;border-radius:999px;background:#0F172A;color:%s;border:1px solid %s;">%s</span>
                            </td>
                          </tr>
                        </table>
                      </td>
                    </tr>
                    <!-- Email Body -->
                    <tr>
                      <td style="padding:26px;">
                        %s
                      </td>
                    </tr>
                    <!-- Footer -->
                    <tr>
                      <td style="padding:18px 26px;background:#060A13;border-top:1px solid #1E293B;text-align:center;">
                        <div style="font-size:11px;color:#94A3B8;font-weight:600;">
                          MarketSim Quant · Salle de Marché Temps Réel &amp; AI Risk Terminal
                        </div>
                        <div style="font-size:11px;color:#64748B;margin-top:5px;">
                          Plateforme pédagogique de simulation financière · Aucun argent réel engagé · Email automatique
                        </div>
                      </td>
                    </tr>
                  </table>
                </body>
                </html>
                """.formatted(accentHex, accentHex, escape(badgeLabel), bodyHtml);
    }

    private String cleanBaseUrl() {
        if (frontendBaseUrl == null || frontendBaseUrl.isBlank()) {
            return "http://localhost:5173";
        }
        return frontendBaseUrl.endsWith("/")
                ? frontendBaseUrl.substring(0, frontendBaseUrl.length() - 1)
                : frontendBaseUrl;
    }

    private static String safePseudo(User user) {
        if (user.getPseudo() != null && !user.getPseudo().isBlank()) return user.getPseudo();
        String email = user.getEmail() != null ? user.getEmail() : "trader";
        return email.contains("@") ? email.substring(0, email.indexOf('@')) : email;
    }

    private static String escape(String text) {
        if (text == null) return "";
        return text.replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;");
    }
}

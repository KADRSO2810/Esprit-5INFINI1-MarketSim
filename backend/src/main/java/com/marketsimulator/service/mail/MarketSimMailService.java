package com.marketsimulator.service.mail;

import com.marketsimulator.domain.CertificationReward;
import com.marketsimulator.domain.MailOutbox;
import com.marketsimulator.domain.User;
import com.marketsimulator.repository.MailOutboxRepository;
import jakarta.mail.Authenticator;
import jakarta.mail.Message;
import jakarta.mail.PasswordAuthentication;
import jakarta.mail.Session;
import jakarta.mail.Transport;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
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
 * Service officiel d'envoi d'emails MarketSim :
 * - Confirmation d'inscription (Local & Google)
 * - Certification Académie obtenue
 * - Récompense Admin attribuée (Cash, XP, Mention, Privilège VIP)
 * - Réinitialisation de mot de passe (Lien + Code 6 chiffres)
 * - Notification de changement de mot de passe
 *
 * Envoie via SMTP STARTTLS (Jakarta Mail) si configuré, et archive systématiquement
 * chaque email HTML dans la table `mail_outbox` pour consultation et audit dans l'application.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class MarketSimMailService {

    private static final DateTimeFormatter FMT = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");

    private final MailOutboxRepository mailOutboxRepository;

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

    @Value("${app.mail.from-name:MarketSim Terminal}")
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

    @Transactional
    public MailOutbox sendRegisterConfirmation(User user, String verificationToken) {
        if (user == null || user.getEmail() == null) return null;
        String pseudo = safePseudo(user);
        String baseUrl = cleanBaseUrl();
        boolean hasToken = verificationToken != null && !verificationToken.isBlank();
        String verifyUrl = hasToken ? baseUrl + "/verify-email?token=" + verificationToken : baseUrl + "/app";

        String subject = hasToken
                ? "Bienvenue sur MarketSim — Confirmez votre inscription (@" + pseudo + ")"
                : "Bienvenue sur MarketSim — Compte Google activé (@" + pseudo + ")";

        String ctaBlock = hasToken
                ? """
                  <p style="margin:22px 0;">
                    <a href="%s" style="display:inline-block;padding:13px 26px;background:#0ea5e9;color:#ffffff;font-weight:700;text-decoration:none;border-radius:10px;">
                      Confirmer mon adresse email MarketSim
                    </a>
                  </p>
                  <p style="font-size:12px;color:#94a3b8;word-break:break-all;">
                    Lien direct : <a href="%s" style="color:#38bdf8;">%s</a>
                  </p>
                  """.formatted(escape(verifyUrl), escape(verifyUrl), escape(verifyUrl))
                : """
                  <p style="margin:18px 0;padding:12px 16px;background:#052e16;border:1px solid #166534;border-radius:10px;color:#86efac;font-size:13px;">
                    Votre adresse email Google est déjà vérifiée. Votre compte MarketSim est immédiatement actif !
                  </p>
                  <p style="margin:20px 0;">
                    <a href="%s" style="display:inline-block;padding:13px 26px;background:#10b981;color:#ffffff;font-weight:700;text-decoration:none;border-radius:10px;">
                      Accéder à ma Salle de Marché
                    </a>
                  </p>
                  """.formatted(escape(verifyUrl));

        String innerHtml = """
                <h2 style="margin:0 0 12px 0;color:#f8fafc;font-size:20px;">Bienvenue sur MarketSim, @%s !</h2>
                <p style="color:#cbd5e1;font-size:14px;line-height:1.6;">
                  Votre compte Trader a bien été créé avec le pseudo unique et définitif
                  <strong style="color:#38bdf8;">@%s</strong>.
                </p>
                <div style="margin:16px 0;padding:14px 16px;background:#0f172a;border:1px solid #1e293b;border-radius:10px;font-size:13px;color:#cbd5e1;">
                  <div><strong>Email :</strong> %s</div>
                  <div><strong>Pseudo unique :</strong> @%s</div>
                  <div><strong>Capital Paper Trading initial :</strong> 100 000 USD</div>
                </div>
                %s
                """.formatted(escape(pseudo), escape(pseudo), escape(user.getEmail()), escape(pseudo), ctaBlock);

        String preview = hasToken
                ? "Confirmation d'inscription MarketSim pour @" + pseudo + " — cliquez pour vérifier votre adresse email."
                : "Bienvenue sur MarketSim @" + pseudo + " — compte Google confirmé et actif.";

        return dispatchAndArchive(user, "REGISTER_CONFIRMATION", subject, wrapBrandLayout("Confirmation d'inscription", innerHtml), preview);
    }

    @Transactional
    public MailOutbox sendCertificationEarned(User user, String certTitle, BigDecimal scorePct, String certificateId) {
        if (user == null || user.getEmail() == null) return null;
        String pseudo = safePseudo(user);
        String scoreStr = scorePct != null ? scorePct.setScale(1, RoundingMode.HALF_UP) + "%" : "100%";
        String academyUrl = cleanBaseUrl() + "/app/academy";
        String subject = "Félicitations @" + pseudo + " ! Certification MarketSim obtenue : " + certTitle;

        String innerHtml = """
                <h2 style="margin:0 0 12px 0;color:#fbbf24;font-size:20px;">Certification Officielle Débloquée</h2>
                <p style="color:#cbd5e1;font-size:14px;line-height:1.6;">
                  Félicitations <strong style="color:#38bdf8;">@%s</strong> ! Vous avez validé l'ensemble des cours et l'examen QCM de l'Académie Financière MarketSim.
                </p>
                <div style="margin:18px 0;padding:16px 18px;background:#1e1b4b;border:1px solid #4338ca;border-radius:12px;">
                  <div style="font-size:11px;text-transform:uppercase;letter-spacing:1.2px;color:#a5b4fc;font-weight:700;">Diplôme Certifié MarketSim</div>
                  <div style="font-size:18px;font-weight:800;color:#ffffff;margin-top:4px;">%s</div>
                  <div style="margin-top:10px;font-size:13px;color:#cbd5e1;">
                    <div><strong>Score d'examen :</strong> <span style="color:#34d399;font-weight:700;">%s</span></div>
                    <div><strong>Numéro de certificat :</strong> <span style="font-family:monospace;color:#fbbf24;">%s</span></div>
                    <div><strong>Date d'obtention :</strong> %s</div>
                  </div>
                </div>
                <p style="color:#cbd5e1;font-size:13px;line-height:1.6;">
                  L'administrateur a été notifié de votre réussite et pourra vous attribuer un <strong>Pack Récompense Officiel</strong> (Bonus Cash, Points XP, Mention et Privilèges VIP).
                </p>
                <p style="margin:22px 0;">
                  <a href="%s" style="display:inline-block;padding:12px 24px;background:#f59e0b;color:#0f172a;font-weight:800;text-decoration:none;border-radius:10px;">
                    Télécharger mon Certificat PDF
                  </a>
                </p>
                """.formatted(
                escape(pseudo),
                escape(certTitle),
                escape(scoreStr),
                escape(certificateId != null ? certificateId : "ESPRIT-MS-2026"),
                LocalDateTime.now().format(FMT),
                escape(academyUrl)
        );

        String preview = "Certification '" + certTitle + "' validée avec " + scoreStr + " (ID: " + certificateId + ").";
        return dispatchAndArchive(user, "CERTIFICATION_EARNED", subject, wrapBrandLayout("Académie Financière", innerHtml), preview);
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
            perks.append("<li style=\"margin:6px 0;\"><strong style=\"color:#34d399;\">Capital Bonus crédité :</strong> ")
                    .append(escape(cashStr)).append(" (injecté dans votre portefeuille Paper Trading)</li>");
        }
        if (xp > 0) {
            perks.append("<li style=\"margin:6px 0;\"><strong style=\"color:#a78bfa;\">Points XP Académie :</strong> +")
                    .append(xp).append(" XP</li>");
        }
        if (reward.getHonorsTitle() != null && !reward.getHonorsTitle().isBlank()) {
            perks.append("<li style=\"margin:6px 0;\"><strong style=\"color:#fbbf24;\">Mention Honorifique :</strong> ")
                    .append(escape(reward.getHonorsTitle())).append("</li>");
        }
        if (reward.getVipPrivilegeLabel() != null && !reward.getVipPrivilegeLabel().isBlank()) {
            perks.append("<li style=\"margin:6px 0;\"><strong style=\"color:#38bdf8;\">Privilège VIP Desk :</strong> ")
                    .append(escape(reward.getVipPrivilegeLabel())).append("</li>");
        }

        String adminNoteBlock = (reward.getAdminNote() != null && !reward.getAdminNote().isBlank())
                ? "<div style=\"margin:14px 0;padding:12px 14px;background:#0f172a;border-left:3px solid #f59e0b;color:#e2e8f0;font-size:13px;\"><strong>Mot de l'Admin :</strong> "
                + escape(reward.getAdminNote()) + "</div>"
                : "";

        String innerHtml = """
                <h2 style="margin:0 0 12px 0;color:#34d399;font-size:20px;">Récompense Officielle Attribuée !</h2>
                <p style="color:#cbd5e1;font-size:14px;line-height:1.6;">
                  Bravo <strong style="color:#38bdf8;">@%s</strong> ! Suite à votre certification
                  <strong>%s</strong>, l'administrateur MarketSim vous a décerné le pack
                  <strong style="color:#fbbf24;">%s</strong>.
                </p>
                <div style="margin:16px 0;padding:16px;background:#022c22;border:1px solid #047857;border-radius:12px;color:#ecfdf5;font-size:13px;">
                  <ul style="margin:0;padding-left:18px;">%s</ul>
                </div>
                %s
                <p style="margin:22px 0;">
                  <a href="%s" style="display:inline-block;padding:12px 24px;background:#10b981;color:#ffffff;font-weight:700;text-decoration:none;border-radius:10px;">
                    Voir mes Récompenses & Certificat Mis à Jour
                  </a>
                </p>
                """.formatted(
                escape(pseudo),
                escape(reward.getCertificateTitle()),
                escape(reward.getRewardTitle()),
                perks.toString(),
                adminNoteBlock,
                escape(academyUrl)
        );

        String preview = "Récompense '" + reward.getRewardTitle() + "' (" + cashStr + ", +" + xp + " XP) attribuée par l'Admin.";
        return dispatchAndArchive(user, "CERTIFICATION_REWARD", subject, wrapBrandLayout("Récompense Admin", innerHtml), preview);
    }

    @Transactional
    public MailOutbox sendPasswordReset(User user, String resetToken, String resetCode) {
        if (user == null || user.getEmail() == null) return null;
        String pseudo = safePseudo(user);
        String resetUrl = cleanBaseUrl() + "/reset-password?token=" + resetToken + "&email=" + user.getEmail();
        String subject = "MarketSim — Réinitialisation de mot de passe (Code : " + resetCode + ")";

        String innerHtml = """
                <h2 style="margin:0 0 12px 0;color:#f8fafc;font-size:20px;">Réinitialisation de votre mot de passe</h2>
                <p style="color:#cbd5e1;font-size:14px;line-height:1.6;">
                  Bonjour <strong style="color:#38bdf8;">@%s</strong>, nous avons reçu une demande de réinitialisation de mot de passe pour votre compte MarketSim.
                </p>
                <div style="margin:18px 0;padding:18px;background:#0f172a;border:1px solid #334155;border-radius:12px;text-align:center;">
                  <div style="font-size:11px;text-transform:uppercase;letter-spacing:1.5px;color:#94a3b8;">Votre code de vérification à 6 chiffres</div>
                  <div style="font-size:32px;font-weight:900;letter-spacing:6px;color:#38bdf8;font-family:monospace;margin-top:8px;">%s</div>
                  <div style="font-size:12px;color:#94a3b8;margin-top:6px;">Valable pendant 30 minutes · Usage unique</div>
                </div>
                <p style="margin:22px 0;text-align:center;">
                  <a href="%s" style="display:inline-block;padding:13px 26px;background:#0ea5e9;color:#ffffff;font-weight:700;text-decoration:none;border-radius:10px;">
                    Choisir un nouveau mot de passe
                  </a>
                </p>
                <p style="font-size:12px;color:#94a3b8;line-height:1.5;">
                  Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet email — votre mot de passe actuel restera inchangé.
                </p>
                """.formatted(escape(pseudo), escape(resetCode), escape(resetUrl));

        String preview = "Code de réinitialisation MarketSim : " + resetCode + " (valable 30 min) ou cliquez sur le lien sécurisé.";
        return dispatchAndArchive(user, "PASSWORD_RESET", subject, wrapBrandLayout("Sécurité du Compte", innerHtml), preview);
    }

    @Transactional
    public MailOutbox sendPasswordChangedNotice(User user) {
        if (user == null || user.getEmail() == null) return null;
        String pseudo = safePseudo(user);
        String subject = "MarketSim — Votre mot de passe a été modifié";

        String innerHtml = """
                <h2 style="margin:0 0 12px 0;color:#34d399;font-size:20px;">Mot de passe mis à jour avec succès</h2>
                <p style="color:#cbd5e1;font-size:14px;line-height:1.6;">
                  Bonjour <strong style="color:#38bdf8;">@%s</strong>, le mot de passe associé à votre compte MarketSim
                  (<strong>%s</strong>) a été modifié le <strong>%s</strong>.
                </p>
                <p style="color:#fca5a5;font-size:13px;background:#450a0a;border:1px solid #991b1b;padding:12px 14px;border-radius:10px;">
                  Si vous n'avez pas effectué cette modification, contactez immédiatement l'administrateur via le module Réclamations.
                </p>
                """.formatted(escape(pseudo), escape(user.getEmail()), LocalDateTime.now().format(FMT));

        String preview = "Confirmation : le mot de passe du compte @" + pseudo + " vient d'être mis à jour.";
        return dispatchAndArchive(user, "PASSWORD_CHANGED", subject, wrapBrandLayout("Alerte Sécurité", innerHtml), preview);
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

    private String wrapBrandLayout(String badgeLabel, String bodyHtml) {
        return """
                <!DOCTYPE html>
                <html lang="fr">
                <head><meta charset="UTF-8" /></head>
                <body style="margin:0;padding:24px;background:#020617;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
                  <div style="max-width:600px;margin:0 auto;background:#0b1220;border:1px solid #1e293b;border-radius:16px;overflow:hidden;">
                    <div style="padding:20px 26px;background:linear-gradient(135deg,#0f172a 0%%,#1e1b4b 100%%);border-bottom:1px solid #1e293b;">
                      <span style="font-size:18px;font-weight:900;color:#ffffff;letter-spacing:-0.3px;">MarketSim</span>
                      <span style="margin-left:8px;font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:#0ea5e922;color:#38bdf8;border:1px solid #0ea5e955;">%s</span>
                    </div>
                    <div style="padding:26px;">
                      %s
                    </div>
                    <div style="padding:16px 26px;background:#060b16;border-top:1px solid #1e293b;font-size:11px;color:#64748b;text-align:center;">
                      MarketSim · Salle de Marché &amp; AI Risk Terminal · Email automatique envoyé par le service MarketSim Mailer
                    </div>
                  </div>
                </body>
                </html>
                """.formatted(escape(badgeLabel), bodyHtml);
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

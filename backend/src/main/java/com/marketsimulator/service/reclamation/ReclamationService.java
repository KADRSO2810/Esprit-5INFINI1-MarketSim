package com.marketsimulator.service.reclamation;

import com.marketsimulator.domain.Reclamation;
import com.marketsimulator.domain.ReclamationMessage;
import com.marketsimulator.domain.User;
import com.marketsimulator.dto.reclamation.ReclamationDtos.*;
import com.marketsimulator.exception.ResourceNotFoundException;
import com.marketsimulator.repository.ReclamationMessageRepository;
import com.marketsimulator.repository.ReclamationRepository;
import com.marketsimulator.service.social.SocialMessagingService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Slf4j
@Service
@RequiredArgsConstructor
public class ReclamationService {

    private static final Set<String> ALLOWED_CATEGORIES = Set.of(
            "BUG_TECHNIQUE", "DUEL_EQUITE", "PORTEFEUILLE_ORDRE",
            "ACADEMIE_CERTIF", "COMPORTEMENT_UTILISATEUR", "AUTRE"
    );
    private static final Set<String> ALLOWED_PRIORITIES = Set.of("LOW", "MEDIUM", "HIGH", "URGENT");
    private static final Set<String> ALLOWED_ADMIN_STATUSES = Set.of("OPEN", "IN_PROGRESS", "RESOLVED", "REJECTED");

    private final ReclamationRepository reclamationRepository;

    @Autowired(required = false)
    private ReclamationMessageRepository reclamationMessageRepository;

    @Autowired(required = false)
    private SimpMessagingTemplate messagingTemplate;

    @Transactional
    public ReclamationDto submitReclamation(User trader, CreateReclamationRequest req) {
        if (req == null || req.getSubject() == null || req.getSubject().isBlank()) {
            throw new IllegalArgumentException("L'objet de la réclamation est obligatoire.");
        }
        if (req.getDescription() == null || req.getDescription().trim().length() < 10) {
            throw new IllegalArgumentException("Veuillez détailler votre réclamation (au moins 10 caractères).");
        }

        String subject = req.getSubject().trim();
        if (subject.length() > 180) {
            subject = subject.substring(0, 180);
        }

        String category = req.getCategory() != null ? req.getCategory().trim().toUpperCase(Locale.ROOT) : "AUTRE";
        if (!ALLOWED_CATEGORIES.contains(category)) {
            category = "AUTRE";
        }

        String priority = req.getPriority() != null ? req.getPriority().trim().toUpperCase(Locale.ROOT) : "MEDIUM";
        if (!ALLOWED_PRIORITIES.contains(priority)) {
            priority = "MEDIUM";
        }

        LocalDateTime now = LocalDateTime.now();
        Reclamation entity = Reclamation.builder()
                .user(trader)
                .category(category)
                .subject(subject)
                .description(req.getDescription().trim())
                .priority(priority)
                .status("OPEN")
                .adminUnread(true)
                .traderUnreadReply(false)
                .lastMessageAt(now)
                .build();

        Reclamation saved = reclamationRepository.save(entity);
        saveConversationMessage(saved, trader, "USER", saved.getDescription());

        ReclamationDto dto = toDto(saved);
        log.info("Nouvelle réclamation #{} soumise par @{} ({})", saved.getId(), SocialMessagingService.resolvePseudo(trader), category);

        // Notifier l'administrateur en temps réel (Bulle Réclamation Admin)
        broadcastToAdmin("RECLAMATION_NEW", dto);

        return dto;
    }

    @Transactional
    public ReclamationDto addTraderReply(User trader, Long reclamationId, String rawContent) {
        if (rawContent == null || rawContent.isBlank()) {
            throw new IllegalArgumentException("Le message ne peut pas être vide.");
        }
        Reclamation rec = reclamationRepository.findById(reclamationId)
                .orElseThrow(() -> new ResourceNotFoundException("Réclamation introuvable : #" + reclamationId));

        if (rec.getUser() == null || !rec.getUser().getId().equals(trader.getId())) {
            throw new IllegalArgumentException("Vous ne pouvez répondre qu'à vos propres réclamations.");
        }

        String clean = rawContent.trim();
        saveConversationMessage(rec, trader, "USER", clean);

        rec.setAdminUnread(true);
        rec.setTraderUnreadReply(false);
        rec.setLastMessageAt(LocalDateTime.now());
        if ("RESOLVED".equals(rec.getStatus())) {
            rec.setStatus("IN_PROGRESS");
        }

        Reclamation saved = reclamationRepository.save(rec);
        ReclamationDto dto = toDto(saved);

        broadcastToAdmin("RECLAMATION_TRADER_REPLY", dto);
        return dto;
    }

    @Transactional(readOnly = true)
    public List<ReclamationDto> getMyReclamations(User trader) {
        return reclamationRepository.findByUserIdOrderByCreatedAtDesc(trader.getId()).stream()
                .map(this::toDto)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<ReclamationDto> getUnreadRepliesForTrader(User trader) {
        return reclamationRepository
                .findByUserIdAndTraderUnreadReplyTrueOrderByLastMessageAtDescUpdatedAtDesc(trader.getId())
                .stream()
                .map(this::toDto)
                .toList();
    }

    @Transactional
    public void markReplyReadByTrader(User trader, Long reclamationId) {
        Reclamation rec = reclamationRepository.findById(reclamationId)
                .orElseThrow(() -> new ResourceNotFoundException("Réclamation introuvable : #" + reclamationId));
        if (rec.getUser() != null && rec.getUser().getId().equals(trader.getId())) {
            rec.setTraderUnreadReply(false);
            reclamationRepository.save(rec);
        }
    }

    @Transactional(readOnly = true)
    public List<ReclamationDto> getUnreadForAdmin() {
        return reclamationRepository.findByAdminUnreadTrueOrderByLastMessageAtDescCreatedAtDesc().stream()
                .map(this::toDto)
                .toList();
    }

    @Transactional
    public void markReadByAdmin(Long reclamationId) {
        Reclamation rec = reclamationRepository.findById(reclamationId)
                .orElseThrow(() -> new ResourceNotFoundException("Réclamation introuvable : #" + reclamationId));
        rec.setAdminUnread(false);
        reclamationRepository.save(rec);
    }

    @Transactional(readOnly = true)
    public AdminReclamationsDashboardDto getAdminDashboard() {
        List<ReclamationDto> all = reclamationRepository.findAllByOrderByCreatedAtDesc().stream()
                .map(this::toDto)
                .toList();

        int open = 0, inProgress = 0, resolved = 0, rejected = 0, unread = 0;
        for (ReclamationDto r : all) {
            if (r.isAdminUnread()) unread++;
            switch (r.getStatus()) {
                case "OPEN" -> open++;
                case "IN_PROGRESS" -> inProgress++;
                case "RESOLVED" -> resolved++;
                case "REJECTED" -> rejected++;
                default -> {}
            }
        }

        return AdminReclamationsDashboardDto.builder()
                .totalCount(all.size())
                .openCount(open)
                .inProgressCount(inProgress)
                .resolvedCount(resolved)
                .rejectedCount(rejected)
                .unreadCount(unread)
                .reclamations(all)
                .build();
    }

    @Transactional
    public ReclamationDto respondToReclamation(User admin, Long reclamationId, RespondReclamationRequest req) {
        Reclamation rec = reclamationRepository.findById(reclamationId)
                .orElseThrow(() -> new ResourceNotFoundException("Réclamation introuvable : #" + reclamationId));

        String newStatus = req.getStatus() != null ? req.getStatus().trim().toUpperCase(Locale.ROOT) : "RESOLVED";
        if (!ALLOWED_ADMIN_STATUSES.contains(newStatus)) {
            throw new IllegalArgumentException("Statut invalide. Valeurs acceptées : OPEN, IN_PROGRESS, RESOLVED, REJECTED.");
        }

        if (req.getAdminResponse() == null || req.getAdminResponse().isBlank()) {
            throw new IllegalArgumentException("Veuillez rédiger une réponse officielle pour le trader.");
        }

        String responseText = req.getAdminResponse().trim();
        LocalDateTime now = LocalDateTime.now();

        rec.setStatus(newStatus);
        rec.setAdminResponse(responseText);
        rec.setHandledByEmail(admin != null ? admin.getEmail() : "admin@marketsim.local");
        rec.setAdminUnread(false);
        rec.setTraderUnreadReply(true);
        rec.setLastMessageAt(now);
        if ("RESOLVED".equals(newStatus) || "REJECTED".equals(newStatus)) {
            rec.setResolvedAt(now);
        }

        Reclamation saved = reclamationRepository.save(rec);
        if (admin != null) {
            saveConversationMessage(saved, admin, "ADMIN", responseText);
        }

        ReclamationDto dto = toDto(saved);

        // Notifier le trader en temps réel (Bulle Réclamation Trader)
        if (messagingTemplate != null && saved.getUser() != null) {
            try {
                Map<String, Object> payload = new LinkedHashMap<>();
                payload.put("type", "RECLAMATION_UPDATED");
                payload.put("reclamationId", saved.getId());
                payload.put("subject", saved.getSubject());
                payload.put("status", saved.getStatus());
                payload.put("adminResponse", saved.getAdminResponse());
                payload.put("reclamation", dto);
                messagingTemplate.convertAndSend(
                        "/topic/user." + saved.getUser().getId() + ".notifications",
                        payload
                );
            } catch (Exception ex) {
                log.debug("Notification réclamation WS Trader ignorée: {}", ex.getMessage());
            }
        }

        // Synchroniser les autres onglets Admin
        broadcastToAdmin("RECLAMATION_ADMIN_REPLIED", dto);

        return dto;
    }

    private void broadcastToAdmin(String eventType, ReclamationDto dto) {
        if (messagingTemplate == null || dto == null) return;
        try {
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("type", eventType);
            payload.put("reclamation", dto);
            messagingTemplate.convertAndSend("/topic/admin.reclamations", payload);
        } catch (Exception ex) {
            log.debug("Notification réclamation WS Admin ignorée: {}", ex.getMessage());
        }
    }

    private void saveConversationMessage(Reclamation rec, User sender, String role, String content) {
        if (reclamationMessageRepository == null || rec == null || sender == null || content == null || content.isBlank()) {
            return;
        }
        ReclamationMessage msg = ReclamationMessage.builder()
                .reclamation(rec)
                .sender(sender)
                .senderRole(role)
                .content(content)
                .build();
        reclamationMessageRepository.save(msg);
    }

    private ReclamationDto toDto(Reclamation r) {
        List<ReclamationMessageDto> thread = new ArrayList<>();
        if (reclamationMessageRepository != null && r.getId() != null) {
            List<ReclamationMessage> rows = reclamationMessageRepository.findByReclamationIdOrderByCreatedAtAsc(r.getId());
            for (ReclamationMessage m : rows) {
                thread.add(ReclamationMessageDto.builder()
                        .id(m.getId())
                        .reclamationId(r.getId())
                        .senderId(m.getSender() != null ? m.getSender().getId() : null)
                        .senderPseudo("ADMIN".equalsIgnoreCase(m.getSenderRole())
                                ? "admin"
                                : SocialMessagingService.resolvePseudo(m.getSender()))
                        .senderRole(m.getSenderRole())
                        .content(m.getContent())
                        .createdAt(m.getCreatedAt())
                        .build());
            }
        }
        // Fallback pour les tickets antérieurs à V29 sans lignes dans reclamation_messages
        if (thread.isEmpty()) {
            thread.add(ReclamationMessageDto.builder()
                    .id(-1L)
                    .reclamationId(r.getId())
                    .senderId(r.getUser() != null ? r.getUser().getId() : null)
                    .senderPseudo(SocialMessagingService.resolvePseudo(r.getUser()))
                    .senderRole("USER")
                    .content(r.getDescription())
                    .createdAt(r.getCreatedAt())
                    .build());
            if (r.getAdminResponse() != null && !r.getAdminResponse().isBlank()) {
                thread.add(ReclamationMessageDto.builder()
                        .id(-2L)
                        .reclamationId(r.getId())
                        .senderId(null)
                        .senderPseudo("admin")
                        .senderRole("ADMIN")
                        .content(r.getAdminResponse())
                        .createdAt(r.getUpdatedAt() != null ? r.getUpdatedAt() : r.getResolvedAt())
                        .build());
            }
        }

        return ReclamationDto.builder()
                .id(r.getId())
                .userId(r.getUser() != null ? r.getUser().getId() : null)
                .userPseudo(SocialMessagingService.resolvePseudo(r.getUser()))
                .userEmail(r.getUser() != null ? r.getUser().getEmail() : null)
                .category(r.getCategory())
                .subject(r.getSubject())
                .description(r.getDescription())
                .priority(r.getPriority())
                .status(r.getStatus())
                .adminResponse(r.getAdminResponse())
                .handledByEmail(r.getHandledByEmail())
                .adminUnread(Boolean.TRUE.equals(r.getAdminUnread()))
                .traderUnreadReply(Boolean.TRUE.equals(r.getTraderUnreadReply()))
                .lastMessageAt(r.getLastMessageAt() != null ? r.getLastMessageAt() : r.getUpdatedAt())
                .createdAt(r.getCreatedAt())
                .updatedAt(r.getUpdatedAt())
                .resolvedAt(r.getResolvedAt())
                .messages(thread)
                .build();
    }
}

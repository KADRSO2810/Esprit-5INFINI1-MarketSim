package com.marketsimulator.service.social;

import com.marketsimulator.domain.DirectMessage;
import com.marketsimulator.domain.Friendship;
import com.marketsimulator.domain.Role;
import com.marketsimulator.domain.User;
import com.marketsimulator.dto.social.SocialDtos.*;
import com.marketsimulator.exception.ResourceNotFoundException;
import com.marketsimulator.repository.DirectMessageRepository;
import com.marketsimulator.repository.FriendshipRepository;
import com.marketsimulator.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;

/**
 * Service de gestion des amis (par pseudo unique) et de la messagerie interne MarketSim
 * (messages texte, émojis, notes vocales, invitations 1v1 et notifications temps réel STOMP).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SocialMessagingService {

    private static final int MAX_TEXT_LENGTH = 4000;
    private static final int MAX_AUDIO_BASE64_LENGTH = 3_500_000; // ~2.5 MB (~60-90s WebM/Opus)

    private final UserRepository userRepository;
    private final FriendshipRepository friendshipRepository;
    private final DirectMessageRepository messageRepository;

    @Autowired(required = false)
    private SimpMessagingTemplate messagingTemplate;

    @Transactional(readOnly = true)
    public List<UserSearchDto> searchUsersByPseudo(User me, String rawQuery) {
        String query = rawQuery == null ? "" : rawQuery.trim();
        if (query.startsWith("@")) {
            query = query.substring(1).trim();
        }
        if (query.isEmpty()) {
            return Collections.emptyList();
        }

        List<User> matches = userRepository.findTop15ByPseudoContainingIgnoreCaseOrderByPseudoAsc(query);
        List<UserSearchDto> results = new ArrayList<>();

        for (User candidate : matches) {
            if (candidate.getId().equals(me.getId())) continue;
            Optional<Friendship> relOpt = friendshipRepository.findBetweenUsers(me.getId(), candidate.getId());
            String status = "NONE";
            Long friendshipId = null;
            if (relOpt.isPresent()) {
                Friendship f = relOpt.get();
                friendshipId = f.getId();
                if ("ACCEPTED".equals(f.getStatus())) {
                    status = "ACCEPTED";
                } else if ("PENDING".equals(f.getStatus())) {
                    status = f.getRequester().getId().equals(me.getId()) ? "PENDING_OUTGOING" : "PENDING_INCOMING";
                }
            }
            results.add(UserSearchDto.builder()
                    .userId(candidate.getId())
                    .pseudo(resolvePseudo(candidate))
                    .role(candidate.getRole() != null ? candidate.getRole().name() : "USER")
                    .relationStatus(status)
                    .friendshipId(friendshipId)
                    .build());
        }
        return results;
    }

    @Transactional
    public FriendRequestDto sendFriendRequest(User me, String rawTargetPseudo) {
        if (rawTargetPseudo == null || rawTargetPseudo.isBlank()) {
            throw new IllegalArgumentException("Veuillez saisir le pseudo de votre ami.");
        }
        final String cleanPseudo = rawTargetPseudo.trim().startsWith("@")
                ? rawTargetPseudo.trim().substring(1).trim()
                : rawTargetPseudo.trim();

        User target = userRepository.findByPseudoIgnoreCase(cleanPseudo)
                .orElseThrow(() -> new ResourceNotFoundException("Aucun utilisateur trouvé avec le pseudo @" + cleanPseudo));

        if (target.getId().equals(me.getId())) {
            throw new IllegalArgumentException("Vous ne pouvez pas vous ajouter vous-même en ami.");
        }

        Optional<Friendship> existingOpt = friendshipRepository.findBetweenUsers(me.getId(), target.getId());
        Friendship saved;

        if (existingOpt.isPresent()) {
            Friendship existing = existingOpt.get();
            if ("ACCEPTED".equals(existing.getStatus())) {
                throw new IllegalStateException("Vous êtes déjà ami avec @" + resolvePseudo(target) + ".");
            }
            if ("PENDING".equals(existing.getStatus())) {
                if (existing.getRequester().getId().equals(me.getId())) {
                    throw new IllegalStateException("Une demande d'amitié est déjà en attente pour @" + resolvePseudo(target) + ".");
                }
                // L'autre utilisateur nous avait déjà envoyé une demande : acceptation mutuelle automatique !
                existing.setStatus("ACCEPTED");
                existing.setRespondedAt(LocalDateTime.now());
                saved = friendshipRepository.save(existing);
                pushNotification(target.getId(), Map.of(
                        "type", "FRIEND_ACCEPTED",
                        "fromUserId", me.getId(),
                        "fromPseudo", resolvePseudo(me),
                        "friendshipId", saved.getId()
                ));
                return toFriendRequestDto(saved, target, "OUTGOING");
            }
            // Demande précédemment refusée : on réinitialise une nouvelle demande
            existing.setRequester(me);
            existing.setAddressee(target);
            existing.setStatus("PENDING");
            existing.setRespondedAt(null);
            saved = friendshipRepository.save(existing);
        } else {
            Friendship created = Friendship.builder()
                    .requester(me)
                    .addressee(target)
                    .status("PENDING")
                    .build();
            saved = friendshipRepository.save(created);
        }

        pushNotification(target.getId(), Map.of(
                "type", "FRIEND_REQUEST",
                "fromUserId", me.getId(),
                "fromPseudo", resolvePseudo(me),
                "friendshipId", saved.getId()
        ));

        return toFriendRequestDto(saved, target, "OUTGOING");
    }

    @Transactional
    public FriendRequestDto respondToFriendRequest(User me, Long friendshipId, boolean accept) {
        Friendship friendship = friendshipRepository.findById(friendshipId)
                .orElseThrow(() -> new ResourceNotFoundException("Demande d'amitié introuvable."));

        if (!friendship.getAddressee().getId().equals(me.getId())) {
            throw new IllegalArgumentException("Vous n'êtes pas destinataire de cette demande d'amitié.");
        }
        if (!"PENDING".equals(friendship.getStatus())) {
            throw new IllegalStateException("Cette demande d'amitié a déjà été traitée.");
        }

        friendship.setStatus(accept ? "ACCEPTED" : "REJECTED");
        friendship.setRespondedAt(LocalDateTime.now());
        Friendship saved = friendshipRepository.save(friendship);

        User requester = saved.getRequester();
        pushNotification(requester.getId(), Map.of(
                "type", accept ? "FRIEND_ACCEPTED" : "FRIEND_REJECTED",
                "fromUserId", me.getId(),
                "fromPseudo", resolvePseudo(me),
                "friendshipId", saved.getId()
        ));

        return toFriendRequestDto(saved, requester, "INCOMING");
    }

    @Transactional
    public void removeFriendship(User me, Long friendshipId) {
        Friendship friendship = friendshipRepository.findById(friendshipId)
                .orElseThrow(() -> new ResourceNotFoundException("Relation introuvable."));
        boolean involved = friendship.getRequester().getId().equals(me.getId())
                || friendship.getAddressee().getId().equals(me.getId());
        if (!involved) {
            throw new IllegalArgumentException("Accès non autorisé à cette relation.");
        }
        friendshipRepository.delete(friendship);
    }

    @Transactional(readOnly = true)
    public FriendsOverviewDto getFriendsOverview(User me) {
        List<Friendship> accepted = friendshipRepository.findAcceptedForUser(me.getId());
        List<FriendItemDto> friendItems = new ArrayList<>();

        for (Friendship f : accepted) {
            User other = f.getRequester().getId().equals(me.getId()) ? f.getAddressee() : f.getRequester();
            long unread = messageRepository.countBySenderIdAndRecipientIdAndReadFalse(other.getId(), me.getId());
            List<DirectMessage> conv = messageRepository.findConversation(me.getId(), other.getId());
            DirectMessage last = conv.isEmpty() ? null : conv.get(conv.size() - 1);

            friendItems.add(FriendItemDto.builder()
                    .friendshipId(f.getId())
                    .friendUserId(other.getId())
                    .friendPseudo(resolvePseudo(other))
                    .friendRole(other.getRole() != null ? other.getRole().name() : "USER")
                    .status("ACCEPTED")
                    .since(f.getRespondedAt() != null ? f.getRespondedAt() : f.getCreatedAt())
                    .unreadCount(unread)
                    .lastMessagePreview(formatPreview(last))
                    .lastMessageType(last != null ? last.getMessageType() : null)
                    .lastMessageAt(last != null ? last.getCreatedAt() : null)
                    .build());
        }

        // Trier les amis : d'abord ceux avec des messages récents / non lus
        friendItems.sort((a, b) -> {
            LocalDateTime ta = a.getLastMessageAt() != null ? a.getLastMessageAt() : a.getSince();
            LocalDateTime tb = b.getLastMessageAt() != null ? b.getLastMessageAt() : b.getSince();
            if (ta == null && tb == null) return 0;
            if (ta == null) return 1;
            if (tb == null) return -1;
            return tb.compareTo(ta);
        });

        List<FriendRequestDto> incoming = friendshipRepository
                .findByAddresseeIdAndStatusOrderByCreatedAtDesc(me.getId(), "PENDING")
                .stream()
                .map(f -> toFriendRequestDto(f, f.getRequester(), "INCOMING"))
                .toList();

        List<FriendRequestDto> outgoing = friendshipRepository
                .findByRequesterIdAndStatusOrderByCreatedAtDesc(me.getId(), "PENDING")
                .stream()
                .map(f -> toFriendRequestDto(f, f.getAddressee(), "OUTGOING"))
                .toList();

        long totalUnread = messageRepository.countByRecipientIdAndReadFalse(me.getId());

        return FriendsOverviewDto.builder()
                .friends(friendItems)
                .incomingRequests(incoming)
                .outgoingRequests(outgoing)
                .totalUnreadMessages(totalUnread)
                .build();
    }

    @Transactional
    public List<DirectMessageDto> getConversation(User me, Long friendUserId) {
        User other = userRepository.findById(friendUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Utilisateur introuvable : " + friendUserId));
        ensureCanMessage(me, other);

        // Marquer comme lus tous les messages reçus de cet ami
        messageRepository.markConversationAsRead(friendUserId, me.getId());

        return messageRepository.findConversation(me.getId(), friendUserId).stream()
                .map(this::toMessageDto)
                .toList();
    }

    @Transactional
    public void markConversationRead(User me, Long friendUserId) {
        messageRepository.markConversationAsRead(friendUserId, me.getId());
    }

    @Transactional
    public DirectMessageDto sendMessage(User me, SendMessagePayload payload) {
        if (payload == null || payload.getRecipientId() == null) {
            throw new IllegalArgumentException("Destinataire obligatoire.");
        }
        User recipient = userRepository.findById(payload.getRecipientId())
                .orElseThrow(() -> new ResourceNotFoundException("Destinataire introuvable."));

        if (recipient.getId().equals(me.getId())) {
            throw new IllegalArgumentException("Vous ne pouvez pas vous envoyer de message à vous-même.");
        }

        ensureCanMessage(me, recipient);

        String type = payload.getMessageType() != null && !payload.getMessageType().isBlank()
                ? payload.getMessageType().trim().toUpperCase(Locale.ROOT)
                : "TEXT";

        String content = payload.getContent() != null ? payload.getContent().trim() : null;
        String audioData = payload.getAudioData();
        String audioMime = payload.getAudioMime();
        Integer audioDuration = payload.getAudioDurationSec();

        if ("VOICE".equals(type)) {
            if (audioData == null || audioData.isBlank()) {
                throw new IllegalArgumentException("Données audio manquantes pour le message vocal.");
            }
            if (audioData.length() > MAX_AUDIO_BASE64_LENGTH) {
                throw new IllegalArgumentException("Le message vocal est trop long (maximum ~60 secondes).");
            }
            if (content == null || content.isBlank()) {
                content = "Message vocal";
            }
            if (audioMime == null || audioMime.isBlank()) {
                audioMime = "audio/webm";
            }
        } else {
            if (content == null || content.isBlank()) {
                throw new IllegalArgumentException("Le message ne peut pas être vide.");
            }
            if (content.length() > MAX_TEXT_LENGTH) {
                throw new IllegalArgumentException("Le message dépasse la limite de 4 000 caractères.");
            }
            audioData = null;
            audioMime = null;
            audioDuration = null;
        }

        DirectMessage saved = messageRepository.save(DirectMessage.builder()
                .sender(me)
                .recipient(recipient)
                .messageType(type)
                .content(content)
                .audioData(audioData)
                .audioMime(audioMime)
                .audioDurationSec(audioDuration)
                .read(false)
                .build());

        DirectMessageDto dto = toMessageDto(saved);

        // Diffusion temps réel au destinataire (déclenche la bulle de notification instantanée !)
        if (messagingTemplate != null) {
            try {
                messagingTemplate.convertAndSend("/topic/user." + recipient.getId() + ".messages", dto);
                messagingTemplate.convertAndSend("/topic/user." + me.getId() + ".messages", dto);
            } catch (Exception ex) {
                log.debug("Diffusion WebSocket ignorée: {}", ex.getMessage());
            }
        }

        return dto;
    }

    @Transactional
    public void sendDuelInviteIfFriends(User challenger, User opponent, String scenarioTitle, String inviteUrl) {
        if (challenger == null || opponent == null || challenger.getId().equals(opponent.getId())) {
            return;
        }
        try {
            Optional<Friendship> rel = friendshipRepository.findBetweenUsers(challenger.getId(), opponent.getId());
            if (rel.isEmpty() || !"ACCEPTED".equals(rel.get().getStatus())) {
                return;
            }
            String text = "⚔️ Je te défie en Duel 1v1 sur « " + scenarioTitle + " » ! Clique ici pour rejoindre : " + inviteUrl;
            DirectMessage saved = messageRepository.save(DirectMessage.builder()
                    .sender(challenger)
                    .recipient(opponent)
                    .messageType("DUEL_INVITE")
                    .content(text)
                    .read(false)
                    .build());
            DirectMessageDto dto = toMessageDto(saved);
            if (messagingTemplate != null) {
                messagingTemplate.convertAndSend("/topic/user." + opponent.getId() + ".messages", dto);
            }
        } catch (Exception ex) {
            log.debug("Notification duel ami ignorée: {}", ex.getMessage());
        }
    }

    @Transactional(readOnly = true)
    public SocialNotificationSummaryDto getNotificationSummary(User me) {
        List<DirectMessage> unreadList = messageRepository.findByRecipientIdAndReadFalseOrderByCreatedAtDesc(me.getId());
        Map<Long, UnreadSenderPreviewDto> bySender = new LinkedHashMap<>();

        for (DirectMessage m : unreadList) {
            Long sid = m.getSender().getId();
            UnreadSenderPreviewDto existing = bySender.get(sid);
            if (existing == null) {
                bySender.put(sid, UnreadSenderPreviewDto.builder()
                        .senderId(sid)
                        .senderPseudo(resolvePseudo(m.getSender()))
                        .unreadCount(1)
                        .latestMessageId(m.getId())
                        .latestMessageType(m.getMessageType())
                        .latestPreview(formatPreview(m))
                        .latestAt(m.getCreatedAt())
                        .build());
            } else {
                existing.setUnreadCount(existing.getUnreadCount() + 1);
            }
        }

        List<FriendRequestDto> incoming = friendshipRepository
                .findByAddresseeIdAndStatusOrderByCreatedAtDesc(me.getId(), "PENDING")
                .stream()
                .map(f -> toFriendRequestDto(f, f.getRequester(), "INCOMING"))
                .toList();

        return SocialNotificationSummaryDto.builder()
                .totalUnreadMessages(unreadList.size())
                .pendingFriendRequests(incoming.size())
                .unreadSenders(new ArrayList<>(bySender.values()))
                .incomingFriendRequests(incoming)
                .build();
    }

    private void ensureCanMessage(User sender, User recipient) {
        if (sender.getRole() == Role.ADMIN || recipient.getRole() == Role.ADMIN) {
            return;
        }
        Optional<Friendship> rel = friendshipRepository.findBetweenUsers(sender.getId(), recipient.getId());
        if (rel.isEmpty() || !"ACCEPTED".equals(rel.get().getStatus())) {
            throw new IllegalArgumentException(
                    "Vous devez d'abord être ami avec @" + resolvePseudo(recipient) + " pour lui envoyer un message.");
        }
    }

    private void pushNotification(Long targetUserId, Map<String, Object> event) {
        if (messagingTemplate != null) {
            try {
                messagingTemplate.convertAndSend("/topic/user." + targetUserId + ".notifications", event);
            } catch (Exception ex) {
                log.debug("Notification WS ignorée: {}", ex.getMessage());
            }
        }
    }

    private FriendRequestDto toFriendRequestDto(Friendship f, User other, String direction) {
        return FriendRequestDto.builder()
                .friendshipId(f.getId())
                .userId(other.getId())
                .pseudo(resolvePseudo(other))
                .role(other.getRole() != null ? other.getRole().name() : "USER")
                .direction(direction)
                .status(f.getStatus())
                .createdAt(f.getCreatedAt())
                .build();
    }

    private DirectMessageDto toMessageDto(DirectMessage m) {
        return DirectMessageDto.builder()
                .id(m.getId())
                .senderId(m.getSender().getId())
                .senderPseudo(resolvePseudo(m.getSender()))
                .recipientId(m.getRecipient().getId())
                .recipientPseudo(resolvePseudo(m.getRecipient()))
                .messageType(m.getMessageType())
                .content(m.getContent())
                .audioData(m.getAudioData())
                .audioMime(m.getAudioMime())
                .audioDurationSec(m.getAudioDurationSec())
                .read(Boolean.TRUE.equals(m.getRead()))
                .createdAt(m.getCreatedAt())
                .build();
    }

    private static String formatPreview(DirectMessage m) {
        if (m == null) return null;
        if ("VOICE".equals(m.getMessageType())) {
            int sec = m.getAudioDurationSec() != null ? m.getAudioDurationSec() : 0;
            return sec > 0 ? ("🎤 Message vocal (" + sec + "s)") : "🎤 Message vocal";
        }
        String text = m.getContent() != null ? m.getContent() : "";
        return text.length() > 70 ? text.substring(0, 70) + "…" : text;
    }

    public static String resolvePseudo(User u) {
        if (u == null) return "trader";
        if (u.getPseudo() != null && !u.getPseudo().isBlank()) return u.getPseudo();
        if (u.getEmail() != null && u.getEmail().contains("@")) {
            return u.getEmail().substring(0, u.getEmail().indexOf('@'));
        }
        return "trader_" + u.getId();
    }
}

package com.marketsimulator.dto.social;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.List;

/**
 * DTOs for MarketSim Friends system, Internal Messaging (Text, Emoji, Voice),
 * and live login / reply bubble notifications.
 */
public final class SocialDtos {

    private SocialDtos() {}

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class UserSearchDto {
        private Long userId;
        private String pseudo;
        private String role;
        private String relationStatus; // NONE, PENDING_OUTGOING, PENDING_INCOMING, ACCEPTED
        private Long friendshipId;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class FriendItemDto {
        private Long friendshipId;
        private Long friendUserId;
        private String friendPseudo;
        private String friendRole;
        private String status;
        private LocalDateTime since;
        private long unreadCount;
        private String lastMessagePreview;
        private String lastMessageType;
        private LocalDateTime lastMessageAt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class FriendRequestDto {
        private Long friendshipId;
        private Long userId;
        private String pseudo;
        private String role;
        private String direction; // INCOMING or OUTGOING
        private String status;
        private LocalDateTime createdAt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class FriendsOverviewDto {
        private List<FriendItemDto> friends;
        private List<FriendRequestDto> incomingRequests;
        private List<FriendRequestDto> outgoingRequests;
        private long totalUnreadMessages;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class DirectMessageDto {
        private Long id;
        private Long senderId;
        private String senderPseudo;
        private Long recipientId;
        private String recipientPseudo;
        private String messageType; // TEXT, VOICE, DUEL_INVITE
        private String content;
        private String audioData;
        private String audioMime;
        private Integer audioDurationSec;
        private boolean read;
        private LocalDateTime createdAt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SendFriendRequestPayload {
        private String pseudo;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RespondFriendRequestPayload {
        private boolean accept;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SendMessagePayload {
        private Long recipientId;
        private String messageType; // TEXT, VOICE, DUEL_INVITE
        private String content;
        private String audioData;
        private String audioMime;
        private Integer audioDurationSec;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class UnreadSenderPreviewDto {
        private Long senderId;
        private String senderPseudo;
        private long unreadCount;
        private Long latestMessageId;
        private String latestMessageType;
        private String latestPreview;
        private LocalDateTime latestAt;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SocialNotificationSummaryDto {
        private long totalUnreadMessages;
        private long pendingFriendRequests;
        private List<UnreadSenderPreviewDto> unreadSenders;
        private List<FriendRequestDto> incomingFriendRequests;
    }
}

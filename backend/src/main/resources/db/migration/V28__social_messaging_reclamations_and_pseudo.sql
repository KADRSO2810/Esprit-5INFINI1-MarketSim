-- =============================================================================
-- V28 : Unique immutable user pseudo + Friendships + Internal Messaging (Text/Voice)
--       + Trader Reclamations / Complaints module
-- =============================================================================

-- 1. Add unique immutable pseudo column to users and backfill existing accounts safely
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS pseudo VARCHAR(40) NULL AFTER email;

-- Primary admin keeps 'admin'; additional admins (if any) get 'admin_<id>'
UPDATE users u
JOIN (
    SELECT MIN(id) AS first_admin_id FROM users WHERE role = 'ADMIN'
) a ON u.id = a.first_admin_id
SET u.pseudo = 'admin'
WHERE u.pseudo IS NULL OR TRIM(u.pseudo) = '';

UPDATE users
SET pseudo = CONCAT('admin_', id)
WHERE role = 'ADMIN' AND (pseudo IS NULL OR TRIM(pseudo) = '');

-- Backfill regular users with sanitized unique pseudo derived from email prefix + id
UPDATE users
SET pseudo = CONCAT(
    LEFT(
        LOWER(
            REGEXP_REPLACE(
                SUBSTRING_INDEX(email, '@', 1),
                '[^a-zA-Z0-9_]',
                '_'
            )
        ),
        24
    ),
    '_',
    id
)
WHERE pseudo IS NULL OR TRIM(pseudo) = '';

ALTER TABLE users
    MODIFY COLUMN pseudo VARCHAR(40) NOT NULL;

ALTER TABLE users
    ADD CONSTRAINT uk_users_pseudo UNIQUE (pseudo);

-- 2. Friendships table (friend requests by unique pseudo)
CREATE TABLE IF NOT EXISTS friendships (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    requester_id BIGINT NOT NULL,
    addressee_id BIGINT NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    responded_at TIMESTAMP NULL,
    CONSTRAINT fk_friendship_requester FOREIGN KEY (requester_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_friendship_addressee FOREIGN KEY (addressee_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT uk_friendship_pair UNIQUE (requester_id, addressee_id),
    INDEX idx_friendship_addressee_status (addressee_id, status),
    INDEX idx_friendship_requester_status (requester_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Internal Direct Messages (Text, Emojis, Voice Notes, Duel Invites)
CREATE TABLE IF NOT EXISTS direct_messages (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    sender_id BIGINT NOT NULL,
    recipient_id BIGINT NOT NULL,
    message_type VARCHAR(24) NOT NULL DEFAULT 'TEXT',
    content TEXT NULL,
    audio_data LONGTEXT NULL,
    audio_mime VARCHAR(64) NULL,
    audio_duration_sec INT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_dm_sender FOREIGN KEY (sender_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_dm_recipient FOREIGN KEY (recipient_id) REFERENCES users (id) ON DELETE CASCADE,
    INDEX idx_dm_conversation (sender_id, recipient_id, created_at),
    INDEX idx_dm_recipient_unread (recipient_id, is_read, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Trader Reclamations / Complaints to Admin
CREATE TABLE IF NOT EXISTS reclamations (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    category VARCHAR(48) NOT NULL DEFAULT 'AUTRE',
    subject VARCHAR(180) NOT NULL,
    description TEXT NOT NULL,
    priority VARCHAR(24) NOT NULL DEFAULT 'MEDIUM',
    status VARCHAR(24) NOT NULL DEFAULT 'OPEN',
    admin_response TEXT NULL,
    handled_by_email VARCHAR(180) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    resolved_at TIMESTAMP NULL,
    CONSTRAINT fk_reclamation_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    INDEX idx_reclamation_user (user_id, created_at),
    INDEX idx_reclamation_status (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

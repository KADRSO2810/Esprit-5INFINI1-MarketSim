-- =============================================================================
-- V29 : MarketSim Mailer (Outbox + Verification), Password Reset Tokens,
--       Google OAuth Auth Provider + Immutable Pseudo,
--       and Live Bidirectional Reclamation Conversation & Bubbles
-- =============================================================================

-- 1. Extend users table for email verification & Google OAuth login
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS auth_provider VARCHAR(24) NOT NULL DEFAULT 'LOCAL',
    ADD COLUMN IF NOT EXISTS google_sub VARCHAR(128) NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users (google_sub);

-- 2. Extend reclamations table for live unread notification bubbles (Admin & Trader)
ALTER TABLE reclamations
    ADD COLUMN IF NOT EXISTS admin_unread BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS trader_unread_reply BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS last_message_at TIMESTAMP NULL;

UPDATE reclamations
SET admin_unread = FALSE
WHERE status IN ('RESOLVED', 'REJECTED');

UPDATE reclamations
SET last_message_at = COALESCE(updated_at, created_at)
WHERE last_message_at IS NULL;

-- 3. Reclamation conversation thread messages (Trader <-> Admin inside bubble & page)
CREATE TABLE IF NOT EXISTS reclamation_messages (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    reclamation_id BIGINT NOT NULL,
    sender_id BIGINT NOT NULL,
    sender_role VARCHAR(24) NOT NULL DEFAULT 'USER',
    content TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_rec_msg_reclamation FOREIGN KEY (reclamation_id) REFERENCES reclamations (id) ON DELETE CASCADE,
    CONSTRAINT fk_rec_msg_sender FOREIGN KEY (sender_id) REFERENCES users (id) ON DELETE CASCADE,
    INDEX idx_rec_msg_rec_created (reclamation_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Password reset tokens (6-digit code + URL token, 30 min expiry)
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    token VARCHAR(128) NOT NULL UNIQUE,
    reset_code VARCHAR(12) NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    used BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_pwd_reset_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    INDEX idx_pwd_reset_user_code (user_id, reset_code, used)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Email verification tokens (MarketSim registration confirmation)
CREATE TABLE IF NOT EXISTS email_verification_tokens (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    token VARCHAR(128) NOT NULL UNIQUE,
    expires_at TIMESTAMP NOT NULL,
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_email_verif_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    INDEX idx_email_verif_user (user_id, verified)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. MarketSim Mail Outbox (tracks real SMTP sends + local verifiable inbox)
CREATE TABLE IF NOT EXISTS mail_outbox (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    recipient_email VARCHAR(255) NOT NULL,
    recipient_user_id BIGINT NULL,
    mail_type VARCHAR(48) NOT NULL,
    subject VARCHAR(240) NOT NULL,
    html_body LONGTEXT NOT NULL,
    plain_preview TEXT NULL,
    delivery_status VARCHAR(24) NOT NULL DEFAULT 'LOCAL_INBOX',
    error_message TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_mail_outbox_user FOREIGN KEY (recipient_user_id) REFERENCES users (id) ON DELETE SET NULL,
    INDEX idx_mail_outbox_recipient (recipient_email, created_at),
    INDEX idx_mail_outbox_user (recipient_user_id, created_at),
    INDEX idx_mail_outbox_type (mail_type, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

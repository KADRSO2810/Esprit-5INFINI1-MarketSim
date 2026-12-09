-- =============================================================================
-- V30 : Modération utilisateurs Admin (Kick / Ban / Unban) & Révocation JWT
-- Compatible MariaDB 10.4+ et TiDB Cloud Serverless 8.5+
-- =============================================================================

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS banned BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS banned_at TIMESTAMP NULL,
    ADD COLUMN IF NOT EXISTS banned_until TIMESTAMP NULL,
    ADD COLUMN IF NOT EXISTS ban_reason VARCHAR(500) NULL,
    ADD COLUMN IF NOT EXISTS banned_by_email VARCHAR(255) NULL,
    ADD COLUMN IF NOT EXISTS token_version INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS last_kicked_at TIMESTAMP NULL,
    ADD COLUMN IF NOT EXISTS last_kick_reason VARCHAR(500) NULL;

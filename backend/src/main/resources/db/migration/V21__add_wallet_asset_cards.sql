-- Migration V21: Cartes par classe d'actifs du portefeuille et plafonds de gestion du risque par type d'actif

ALTER TABLE risk_limits
    ADD COLUMN IF NOT EXISTS max_equity_pct DECIMAL(5,2) NULL DEFAULT 50.00,
    ADD COLUMN IF NOT EXISTS max_crypto_pct DECIMAL(5,2) NULL DEFAULT 20.00,
    ADD COLUMN IF NOT EXISTS max_forex_pct DECIMAL(5,2) NULL DEFAULT 25.00,
    ADD COLUMN IF NOT EXISTS max_commodity_pct DECIMAL(5,2) NULL DEFAULT 25.00,
    ADD COLUMN IF NOT EXISTS max_bond_pct DECIMAL(5,2) NULL DEFAULT 30.00;

CREATE TABLE IF NOT EXISTS wallet_asset_cards (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    session_id BIGINT NOT NULL DEFAULT 0,
    asset_class VARCHAR(32) NOT NULL,
    card_label VARCHAR(80) NOT NULL,
    card_theme VARCHAR(32) NOT NULL DEFAULT 'obsidian',
    last4 VARCHAR(4) NOT NULL,
    allocated_cash DECIMAL(19,2) NOT NULL DEFAULT 0.00,
    structurer_target_pct DECIMAL(6,2) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uq_wallet_card_user_session_class UNIQUE (user_id, session_id, asset_class),
    CONSTRAINT fk_wallet_cards_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS wallet_card_profiles (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    session_id BIGINT NOT NULL DEFAULT 0,
    cards_initialized BOOLEAN NOT NULL DEFAULT TRUE,
    last_cash_shield_pct DECIMAL(6,2) NULL,
    last_structurer_sync_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uq_wallet_profile_user_session UNIQUE (user_id, session_id),
    CONSTRAINT fk_wallet_profile_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

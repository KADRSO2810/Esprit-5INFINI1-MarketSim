-- Migration V27: Récompenses Admin pour Certifications de l'Académie Financière
CREATE TABLE IF NOT EXISTS certification_rewards (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    badge_code VARCHAR(64) NOT NULL,
    certificate_title VARCHAR(160) NOT NULL,
    reward_type VARCHAR(48) NOT NULL,
    reward_title VARCHAR(160) NOT NULL,
    cash_bonus_amount DECIMAL(18,2) NOT NULL DEFAULT 0.00,
    xp_bonus_points INT NOT NULL DEFAULT 0,
    honors_title VARCHAR(160),
    vip_privilege_label VARCHAR(200),
    admin_note TEXT,
    granted_by_email VARCHAR(180) NOT NULL,
    granted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_cert_reward_user_badge UNIQUE (user_id, badge_code),
    CONSTRAINT fk_cert_reward_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

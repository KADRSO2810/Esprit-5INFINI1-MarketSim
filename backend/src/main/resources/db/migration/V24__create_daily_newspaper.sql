-- V24: Tables for Daily Financial Newspaper Editions & Articles
CREATE TABLE IF NOT EXISTS daily_newspaper_editions (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    edition_date DATE NOT NULL UNIQUE,
    edition_number INT NOT NULL,
    masthead_title VARCHAR(120) NOT NULL DEFAULT 'LA GAZETTE DES MARCHÉS',
    banner_kicker VARCHAR(255) NOT NULL,
    front_headline VARCHAR(255) NOT NULL,
    front_subheadline VARCHAR(512) NOT NULL,
    front_lead_story TEXT NOT NULL,
    market_climate VARCHAR(32) NOT NULL DEFAULT 'MIXED',
    price_drivers_json MEDIUMTEXT NULL,
    generated_at DATETIME NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_newspaper_edition_date (edition_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS newspaper_articles (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    edition_id BIGINT NOT NULL,
    page_number INT NOT NULL,
    column_slot VARCHAR(32) NOT NULL,
    category VARCHAR(32) NOT NULL,
    headline VARCHAR(255) NOT NULL,
    kicker VARCHAR(160) NULL,
    summary TEXT NOT NULL,
    body MEDIUMTEXT NOT NULL,
    why_price_moved TEXT NULL,
    political_impact VARCHAR(24) NOT NULL DEFAULT 'NEUTRAL',
    political_actor VARCHAR(128) NULL,
    sentiment_label VARCHAR(16) NOT NULL DEFAULT 'NEUTRAL',
    sentiment_score DECIMAL(8,4) NOT NULL DEFAULT 0.5000,
    source_name VARCHAR(128) NOT NULL,
    source_type VARCHAR(32) NOT NULL DEFAULT 'NEWS',
    twitter_handle VARCHAR(64) NULL,
    original_tweet_excerpt VARCHAR(512) NULL,
    related_symbols VARCHAR(255) NULL,
    affected_asset_classes VARCHAR(255) NULL,
    price_move_pct DECIMAL(8,2) NULL,
    image_url VARCHAR(512) NULL,
    external_url VARCHAR(1024) NULL,
    published_at DATETIME NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    CONSTRAINT fk_newspaper_article_edition
        FOREIGN KEY (edition_id) REFERENCES daily_newspaper_editions(id) ON DELETE CASCADE,
    INDEX idx_newspaper_article_edition_page (edition_id, page_number, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

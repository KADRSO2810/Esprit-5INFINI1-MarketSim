-- Rebuild Flash Crash Arena: Real Historical Data (1970-2023), Multi-Asset Rooms,
-- Multi-Timeframe Candlesticks (1m to 1M), Futures Trading & Game Master (Meneur de Jeu)

CREATE TABLE IF NOT EXISTS arena_historical_candles (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    symbol VARCHAR(32) NOT NULL,
    resolution VARCHAR(8) NOT NULL,
    epoch_sec BIGINT NOT NULL,
    open_price DECIMAL(18,6) NOT NULL,
    high_price DECIMAL(18,6) NOT NULL,
    low_price DECIMAL(18,6) NOT NULL,
    close_price DECIMAL(18,6) NOT NULL,
    volume DECIMAL(22,4) NOT NULL,
    source VARCHAR(32) NOT NULL DEFAULT 'YAHOO_REAL',
    UNIQUE KEY uq_arena_hist_candle (symbol, resolution, epoch_sec)
);

CREATE INDEX idx_arena_hist_lookup ON arena_historical_candles(symbol, resolution, epoch_sec);

CREATE TABLE IF NOT EXISTS arena_game_rooms (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    room_code VARCHAR(16) NOT NULL UNIQUE,
    title VARCHAR(128) NOT NULL,
    preset_id VARCHAR(64) NULL,
    session_index INT NOT NULL DEFAULT 1,
    host_user_id BIGINT NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'LOBBY',
    start_date VARCHAR(16) NOT NULL,
    end_date VARCHAR(16) NOT NULL,
    active_timeframe VARCHAR(8) NOT NULL DEFAULT '1D',
    current_step INT NOT NULL DEFAULT 30,
    total_steps INT NOT NULL DEFAULT 120,
    current_epoch_sec BIGINT NOT NULL DEFAULT 0,
    initial_capital DECIMAL(15,2) NOT NULL DEFAULT 100000.00,
    max_leverage INT NOT NULL DEFAULT 5,
    playback_speed INT NOT NULL DEFAULT 1,
    auto_play BOOLEAN NOT NULL DEFAULT FALSE,
    last_tick_at BIGINT NULL,
    futures_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    orders_frozen BOOLEAN NOT NULL DEFAULT FALSE,
    include_ai_bots BOOLEAN NOT NULL DEFAULT TRUE,
    assets_json LONGTEXT NOT NULL,
    events_log_json LONGTEXT NOT NULL,
    futures_calls_json LONGTEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NULL,
    CONSTRAINT fk_arena_room_host FOREIGN KEY (host_user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX idx_arena_rooms_status ON arena_game_rooms(status);
CREATE INDEX idx_arena_rooms_host ON arena_game_rooms(host_user_id);

CREATE TABLE IF NOT EXISTS arena_room_participants (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    room_id BIGINT NOT NULL,
    participant_key VARCHAR(64) NOT NULL,
    user_id BIGINT NULL,
    display_name VARCHAR(96) NOT NULL,
    is_ai_bot BOOLEAN NOT NULL DEFAULT FALSE,
    bot_style VARCHAR(32) NULL,
    is_game_master BOOLEAN NOT NULL DEFAULT FALSE,
    cash_balance DECIMAL(15,2) NOT NULL DEFAULT 100000.00,
    equity DECIMAL(15,2) NOT NULL DEFAULT 100000.00,
    peak_equity DECIMAL(15,2) NOT NULL DEFAULT 100000.00,
    realized_pnl DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    max_drawdown_pct DECIMAL(8,4) NOT NULL DEFAULT 0.0000,
    actions_count INT NOT NULL DEFAULT 0,
    futures_count INT NOT NULL DEFAULT 0,
    score INT NOT NULL DEFAULT 0,
    positions_json LONGTEXT NOT NULL,
    futures_json LONGTEXT NOT NULL,
    trades_json LONGTEXT NOT NULL,
    equity_curve_json LONGTEXT NOT NULL,
    joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_arena_room_part (room_id, participant_key),
    CONSTRAINT fk_arena_part_room FOREIGN KEY (room_id) REFERENCES arena_game_rooms(id) ON DELETE CASCADE,
    CONSTRAINT fk_arena_part_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX idx_arena_part_room ON arena_room_participants(room_id);
CREATE INDEX idx_arena_part_score ON arena_room_participants(room_id, score DESC);

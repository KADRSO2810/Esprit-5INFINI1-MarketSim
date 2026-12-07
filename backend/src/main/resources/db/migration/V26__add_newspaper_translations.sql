-- V26: Store pre-translated trilingual bundles (FR / EN / AR) on daily newspaper editions
ALTER TABLE daily_newspaper_editions
    ADD COLUMN IF NOT EXISTS translations_json MEDIUMTEXT NULL AFTER price_drivers_json;

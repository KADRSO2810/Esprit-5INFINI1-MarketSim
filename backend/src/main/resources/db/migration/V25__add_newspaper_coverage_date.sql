-- V25: Track exact yesterday 24h coverage date (J-1) for each morning newspaper edition (Jour J).
-- Existing rows retain coverage_date = NULL briefly so DailyNewspaperService auto-upgrades them to yesterday's 24h coverage on read.
ALTER TABLE daily_newspaper_editions
    ADD COLUMN IF NOT EXISTS coverage_date DATE NULL AFTER edition_date;

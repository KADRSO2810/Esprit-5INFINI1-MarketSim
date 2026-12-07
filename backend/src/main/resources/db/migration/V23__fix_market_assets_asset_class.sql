-- V23: Fix market_assets rows dynamically created by live ingestion with default EQUITY class
UPDATE market_assets
SET asset_class = 'CRYPTO',
    exchange = 'BINANCE',
    quote_currency = CASE
        WHEN UPPER(symbol) LIKE '%USDT' THEN 'USDT'
        WHEN UPPER(symbol) LIKE '%BUSD' THEN 'BUSD'
        WHEN UPPER(symbol) LIKE '%USDC' THEN 'USDC'
        ELSE COALESCE(quote_currency, 'USD')
    END,
    price_precision = 4,
    data_source = 'BINANCE',
    name = CASE
        WHEN name LIKE '% Stock' THEN CONCAT(REPLACE(name, ' Stock', ''), ' Crypto')
        ELSE name
    END
WHERE (
    UPPER(symbol) LIKE 'BINANCE:%'
    OR UPPER(symbol) LIKE 'COINBASE:%'
    OR UPPER(symbol) LIKE 'CRYPTO:%'
    OR UPPER(symbol) LIKE '%USDT'
    OR UPPER(symbol) LIKE '%BUSD'
    OR UPPER(symbol) LIKE '%USDC'
    OR UPPER(symbol) IN ('BTC', 'ETH', 'SOL', 'AVAX', 'ADA', 'DOGE', 'DOT', 'MATIC', 'LINK', 'LTC', 'XRP', 'BNB', 'SHIB', 'UNI', 'AAVE', 'ATOM', 'NEAR', 'APT', 'ARB', 'OP', 'SUI')
)
AND (asset_class IS NULL OR asset_class = 'EQUITY');

UPDATE market_assets
SET asset_class = 'FOREX',
    exchange = 'FX',
    price_precision = 4,
    data_source = 'ECB_FRANKFURTER'
WHERE (
    UPPER(symbol) LIKE '%/%'
    OR UPPER(symbol) LIKE '%=X'
    OR UPPER(symbol) LIKE 'OANDA:%'
    OR UPPER(symbol) IN ('EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'AUDUSD', 'USDCAD', 'EURGBP', 'EURJPY')
)
AND (asset_class IS NULL OR asset_class = 'EQUITY');

UPDATE market_assets
SET asset_class = 'BOND'
WHERE (
    UPPER(symbol) IN ('IEF', 'TLT', 'SHY', 'BND', 'LQD', 'HYG', 'TIP')
    OR UPPER(symbol) LIKE 'USB%'
    OR UPPER(symbol) LIKE '%BOND%'
    OR UPPER(symbol) LIKE '%10Y%'
)
AND (asset_class IS NULL OR asset_class = 'EQUITY');

UPDATE market_assets
SET asset_class = 'COMMODITY'
WHERE UPPER(symbol) IN ('GLD', 'SLV', 'USO', 'BNO', 'UNG', 'CPER', 'DBA', 'XAU', 'XAG', 'WTI', 'BRENT')
AND (asset_class IS NULL OR asset_class = 'EQUITY');

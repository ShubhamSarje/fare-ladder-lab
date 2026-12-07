-- 01_schema.sql | Load the cleaned fare sample into DuckDB
-- Grain: one row = the lowest fare Expedia showed for one nonstop flight on one search day.
CREATE OR REPLACE TABLE fares AS
SELECT *,
       (seats_remaining BETWEEN 1 AND 5)                AS seats_scarce,   -- 7/9 are display caps = "not scarce"
       CASE WHEN dtd >= 21 THEN '21+ days'
            WHEN dtd >= 14 THEN '14-20 days'
            WHEN dtd >= 7  THEN '7-13 days'
            ELSE '0-6 days' END                           AS dtd_bucket
FROM read_parquet('data/processed/fares_clean.parquet');

-- Data checks
SELECT count(*) AS rows, count(DISTINCT leg_id) AS flights, count(DISTINCT market) AS markets,
       count(DISTINCT airline) AS airlines, min(search_date) AS first_search, max(search_date) AS last_search
FROM fares;

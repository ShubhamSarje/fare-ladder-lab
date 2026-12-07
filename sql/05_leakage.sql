-- 05_leakage.sql | Revenue leakage flags. Dollar values are INDICATIVE per-seat gaps (search data, not bookings).
-- L1 Undercut deeper than needed: priced >10% below the cheapest competitor (network/hybrid carriers vs non-ULCC rivals)
CREATE OR REPLACE TABLE leak_undercut AS
WITH x AS (
  SELECT a.*,
         (SELECT min(b.min_fare) FROM airline_daily b
           WHERE b.market = a.market AND b.flight_date = a.flight_date AND b.search_date = a.search_date
             AND b.airline <> a.airline AND b.carrier_type <> 'Ultra-low-cost') AS rival_min
  FROM airline_daily a WHERE a.carrier_type <> 'Ultra-low-cost'
)
SELECT route, market, flight_date, search_date, dtd, airline, min_fare, rival_min,
       round(rival_min - 1 - min_fare, 2) AS gap_usd, 'Undercut deeper than needed' AS flag
FROM x WHERE rival_min IS NOT NULL AND min_fare < 0.90 * rival_min;

-- L2 Late markdown: the same flight sold for less inside 7 days than its cheapest fare 21+ days out
--    (early bookers paid more than late bookers: a sign of over-forecast demand or dumped inventory)
CREATE OR REPLACE TABLE leak_late AS
WITH leg AS (
  SELECT leg_id, route, market, flight_date, airline,
         min(total_fare) FILTER (WHERE dtd >= 21) AS adv_min,
         min(total_fare) FILTER (WHERE dtd <= 6)  AS close_min
  FROM fares WHERE fare_family <> 'Premium' GROUP BY ALL
)
SELECT leg_id, route, market, flight_date, airline, close_min AS min_fare, adv_min AS benchmark,
       round(adv_min - close_min, 2) AS gap_usd, 'Late markdown' AS flag
FROM leg WHERE adv_min IS NOT NULL AND close_min IS NOT NULL AND close_min < adv_min;

-- L3 Basic/Main inversion: on the same day and route, the airline's cheapest Main fare is at or below its cheapest Basic fare
CREATE OR REPLACE TABLE leak_family AS
WITH fam AS (
  SELECT route, market, flight_date, search_date, dtd, airline,
         min(total_fare) FILTER (WHERE fare_family = 'Basic') AS basic_min,
         min(total_fare) FILTER (WHERE fare_family = 'Main')  AS main_min
  FROM fares GROUP BY ALL
)
SELECT route, market, flight_date, search_date, dtd, airline, main_min AS min_fare, basic_min AS benchmark,
       round(basic_min - main_min, 2) AS gap_usd, 'Basic/Main inversion' AS flag
FROM fam WHERE basic_min IS NOT NULL AND main_min IS NOT NULL AND main_min <= basic_min;

-- L4 Ladder gap: a step of more than 40% between adjacent fare rungs (customers between the rungs buy down or leave)
CREATE OR REPLACE TABLE leak_ladder AS
SELECT route, airline, booking_class, median_fare AS min_fare, median_fare - step_usd AS benchmark,
       step_usd AS gap_usd, step_pct, 'Ladder gap' AS flag
FROM fare_ladder WHERE step_pct > 40 AND share_pct >= 1;

-- One row per affected unit: airline-flight-date for daily flags, flight for late markdowns
CREATE OR REPLACE TABLE leakage AS
SELECT route, airline, flag, market, flight_date, count(*) AS days_flagged, median(gap_usd) AS gap_usd
FROM (SELECT * FROM leak_undercut UNION ALL BY NAME SELECT * FROM leak_family)
GROUP BY ALL
UNION ALL BY NAME
SELECT route, airline, flag, market, flight_date, 1 AS days_flagged, gap_usd FROM leak_late;

-- Summary: units affected x median per-seat gap = indicative $ (one seat per unit, search data, not bookings)
CREATE OR REPLACE TABLE leakage_summary AS
SELECT route, airline, flag, count(*) AS units, round(median(gap_usd), 0) AS median_gap_usd,
       round(count(*) * median(gap_usd), 0) AS indicative_usd
FROM leakage GROUP BY ALL;

SELECT flag, sum(units) AS units, round(median(median_gap_usd), 0) AS typical_gap_usd, sum(indicative_usd) AS indicative_usd
FROM leakage_summary GROUP BY ALL ORDER BY indicative_usd DESC;

SELECT route, airline, booking_class, min_fare, step_pct FROM leak_ladder ORDER BY step_pct DESC LIMIT 10;

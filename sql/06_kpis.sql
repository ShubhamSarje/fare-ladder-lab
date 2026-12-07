-- 06_kpis.sql | KPI scorecard by route and airline
CREATE OR REPLACE TABLE kpi_scorecard AS
WITH base AS (
  SELECT route, airline, carrier_type, count(*) AS observations, median(total_fare) AS median_fare
  FROM fares WHERE fare_family <> 'Premium' GROUP BY ALL
),
route_med AS (SELECT route, median(total_fare) AS route_median FROM fares WHERE fare_family <> 'Premium' GROUP BY ALL),
cheapest AS (
  SELECT route, airline,
         round(100.0 * avg(CASE WHEN comp_min_fare IS NULL OR min_fare <= comp_min_fare THEN 1 ELSE 0 END), 1) AS pct_days_cheapest,
         round(100.0 * avg(CASE WHEN dod_change_pct <> 0 THEN 1 ELSE 0 END) FILTER (WHERE dod_change_pct IS NOT NULL), 1) AS pct_days_price_changed
  FROM competitor_position GROUP BY ALL
),
leaks AS (SELECT route, airline, sum(units) AS leak_flags, sum(indicative_usd) AS leak_usd FROM leakage_summary GROUP BY ALL)
SELECT b.route, b.airline, b.carrier_type, b.observations,
       round(b.median_fare, 0) AS median_fare,
       round(100.0 * (b.median_fare / r.route_median - 1), 1) AS premium_vs_route_pct,
       c.pct_days_cheapest, c.pct_days_price_changed,
       coalesce(l.leak_flags, 0) AS leak_flags,
       
       round(coalesce(l.leak_usd, 0), 0) AS indicative_leak_usd
FROM base b JOIN route_med r USING (route)
LEFT JOIN cheapest c USING (route, airline)
LEFT JOIN leaks l USING (route, airline);

SELECT * FROM kpi_scorecard ORDER BY route, observations DESC;

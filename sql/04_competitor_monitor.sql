-- 04_competitor_monitor.sql | Daily competitor fare monitor: price position, moves, and who leads vs follows
-- Grain of airline_daily: airline x market x flight date x search date (that airline's lowest nonstop fare)
CREATE OR REPLACE TABLE airline_daily AS
SELECT route, market, flight_date, search_date, dtd, airline, carrier_type,
       min(total_fare) AS min_fare
FROM fares
WHERE fare_family <> 'Premium'
GROUP BY ALL;

CREATE OR REPLACE TABLE competitor_position AS
WITH m AS (
  SELECT a.*,
         -- cheapest competitor on the same market, flight date and search date
         (SELECT min(b.min_fare) FROM airline_daily b
           WHERE b.market = a.market AND b.flight_date = a.flight_date
             AND b.search_date = a.search_date AND b.airline <> a.airline) AS comp_min_fare,
         LAG(min_fare) OVER (PARTITION BY market, flight_date, airline ORDER BY search_date) AS prev_fare,
         LAG(search_date) OVER (PARTITION BY market, flight_date, airline ORDER BY search_date) AS prev_search
  FROM airline_daily a
)
SELECT *,
       round(100.0 * (min_fare / comp_min_fare - 1), 1)                       AS gap_vs_cheapest_comp_pct,
       CASE WHEN prev_search = search_date - INTERVAL 1 DAY
            THEN round(100.0 * (min_fare / prev_fare - 1), 1) END             AS dod_change_pct,
       CASE WHEN prev_search = search_date - INTERVAL 1 DAY AND abs(min_fare / prev_fare - 1) >= 0.05
            THEN sign(min_fare - prev_fare) END                                AS move_dir   -- +1 raise, -1 cut
FROM m;

-- Leader / follower: a move is "followed" if a competitor moves the same direction on the same flight within 2 days
CREATE OR REPLACE TABLE price_moves AS
SELECT a.route, a.market, a.flight_date, a.search_date, a.airline, a.move_dir,
       EXISTS (SELECT 1 FROM competitor_position b
                WHERE b.market = a.market AND b.flight_date = a.flight_date AND b.airline <> a.airline
                  AND b.move_dir = a.move_dir
                  AND b.search_date BETWEEN a.search_date - INTERVAL 2 DAY AND a.search_date - INTERVAL 1 DAY) AS was_following,
       EXISTS (SELECT 1 FROM competitor_position b
                WHERE b.market = a.market AND b.flight_date = a.flight_date AND b.airline <> a.airline
                  AND b.move_dir = a.move_dir
                  AND b.search_date BETWEEN a.search_date + INTERVAL 1 DAY AND a.search_date + INTERVAL 2 DAY) AS got_followed
FROM competitor_position a
WHERE a.move_dir IS NOT NULL;

SELECT route, airline, count(*) AS moves,
       round(100.0 * avg(CASE WHEN move_dir = 1 THEN 1 ELSE 0 END), 1) AS pct_raises,
       round(100.0 * avg(CASE WHEN NOT was_following THEN 1 ELSE 0 END), 1) AS pct_first_mover,
       round(100.0 * avg(CASE WHEN NOT was_following AND got_followed THEN 1 ELSE 0 END), 1) AS pct_led_and_followed
FROM price_moves GROUP BY ALL ORDER BY route, moves DESC;

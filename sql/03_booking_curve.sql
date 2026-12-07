-- 03_booking_curve.sql | How the lowest fare climbs as departure approaches, and the advance-purchase "cliffs"
-- Window functions: rolling window frame for smoothing, LAG across days-to-departure.
CREATE OR REPLACE TABLE booking_curve AS
WITH daily AS (
  SELECT route, airline, dtd, count(*) AS observations, median(total_fare) AS median_fare
  FROM fares
  WHERE fare_family <> 'Premium'
  GROUP BY ALL
)
SELECT *,
       round(avg(median_fare) OVER (PARTITION BY route, airline ORDER BY dtd
                                    ROWS BETWEEN 2 PRECEDING AND 2 FOLLOWING), 1) AS smoothed_fare
FROM daily;

-- Cliffs measured on the SAME flight from one search day to the next: when an advance-purchase rule expires,
-- the cheap fare disappears and the lowest open fare jumps.
CREATE OR REPLACE TABLE day_transitions AS
WITH p AS (
  SELECT leg_id, route, airline, dtd, total_fare,
         LAG(total_fare) OVER (PARTITION BY leg_id ORDER BY dtd DESC) AS prev_fare,
         LAG(dtd)        OVER (PARTITION BY leg_id ORDER BY dtd DESC) AS prev_dtd
  FROM fares WHERE fare_family <> 'Premium'
)
SELECT route, airline, prev_dtd AS from_days, dtd AS to_days, count(*) AS flights,
       round(avg(100.0 * (total_fare / prev_fare - 1)), 1)                    AS avg_change_pct,
       round(100.0 * avg(CASE WHEN total_fare > prev_fare * 1.001 THEN 1 ELSE 0 END), 1) AS pct_flights_up
FROM p WHERE prev_dtd = dtd + 1
GROUP BY ALL;

-- Network-wide view of the cliffs (all routes and airlines)
CREATE OR REPLACE TABLE ap_cliffs AS
SELECT from_days, to_days, sum(flights) AS flights,
       round(sum(avg_change_pct * flights) / sum(flights), 1) AS avg_change_pct,
       round(sum(pct_flights_up * flights) / sum(flights), 1) AS pct_flights_up
FROM day_transitions GROUP BY ALL;

SELECT * FROM ap_cliffs ORDER BY pct_flights_up DESC LIMIT 6;

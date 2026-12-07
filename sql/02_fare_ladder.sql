-- 02_fare_ladder.sql | Fare ladders: the price "rungs" each airline sells on each route
-- Window functions: DENSE_RANK to order rungs, LAG to measure the step between rungs.
CREATE OR REPLACE TABLE fare_ladder AS
WITH rungs AS (
  SELECT route, airline, fare_family, booking_class,
         count(*)                         AS observations,
         round(median(total_fare), 0)     AS median_fare,
         round(median(dtd), 0)            AS median_days_out,   -- when this class is typically the lowest open fare
         mode(ap_days)                    AS typical_ap_days
  FROM fares
  WHERE fare_family <> 'Premium'
  GROUP BY ALL
  HAVING count(*) >= 200                                       -- ignore rare classes
)
SELECT *,
       DENSE_RANK() OVER (PARTITION BY route, airline ORDER BY median_fare)                 AS rung,
       median_fare - LAG(median_fare) OVER (PARTITION BY route, airline ORDER BY median_fare) AS step_usd,
       round(100.0 * (median_fare / LAG(median_fare) OVER (PARTITION BY route, airline ORDER BY median_fare) - 1), 1) AS step_pct,
       round(100.0 * observations / sum(observations) OVER (PARTITION BY route, airline), 1) AS share_pct
FROM rungs;

SELECT route, airline, count(*) AS rungs, min(median_fare) AS bottom, max(median_fare) AS top,
       round(max(median_fare) / min(median_fare), 1) AS top_to_bottom_x
FROM fare_ladder GROUP BY ALL ORDER BY route, airline;

-- 07_late_markdown_matching.sql | Is a late markdown just a competitive match?
-- For each late-markdown flight, compare its close-in low with the cheapest rival fare
-- on the same market, flight date and search day.
CREATE OR REPLACE TABLE late_markdown_matching AS
WITH late AS (
  SELECT leg_id, market, route, flight_date, airline,
         min(total_fare) FILTER (WHERE dtd >= 21) AS adv_min,
         min(total_fare) FILTER (WHERE dtd <= 6)  AS close_min
  FROM fares WHERE fare_family <> 'Premium' GROUP BY ALL
  HAVING adv_min IS NOT NULL AND close_min IS NOT NULL AND close_min < adv_min
),
close_obs AS (   -- first search day the close-in low was shown
  SELECT l.*, f.search_date
  FROM late l JOIN fares f ON f.leg_id = l.leg_id AND f.total_fare = l.close_min AND f.dtd <= 6
  QUALIFY row_number() OVER (PARTITION BY l.leg_id ORDER BY f.search_date) = 1
),
rival AS (
  SELECT o.*,
         (SELECT min(a.min_fare) FROM airline_daily a
           WHERE a.market = o.market AND a.flight_date = o.flight_date
             AND a.search_date = o.search_date AND a.airline <> o.airline) AS rival_min
  FROM close_obs o
)
SELECT *,
       CASE WHEN close_min BETWEEN rival_min * 0.97 AND rival_min * 1.03 THEN 'Matching cheapest rival (±3%)'
            WHEN close_min < rival_min * 0.97 THEN 'Below cheapest rival'
            ELSE 'Still above cheapest rival' END AS markdown_type
FROM rival;

SELECT markdown_type, count(*) AS flights, round(100.0 * count(*) / sum(count(*)) OVER (), 1) AS pct
FROM late_markdown_matching GROUP BY ALL ORDER BY flights DESC;

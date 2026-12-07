"""Fare Ladder Lab | Phase 1: clean, type and decode the Expedia fare sample.

Input : data/raw/fareladder_nonstop_4routes.parquet  (one row = lowest fare shown for one flight on one search day)
Output: data/processed/fares_clean.parquet + .csv, data/processed/ap_decoding_check.csv
"""
import duckdb, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
RAW = ROOT / "data/raw/fareladder_nonstop_4routes.parquet"
OUT = ROOT / "data/processed"
OUT.mkdir(parents=True, exist_ok=True)

con = duckdb.connect()

# Advance-purchase (AP) token position differs by airline. Mapping inferred from the data and
# validated below: a fare with an N-day AP rule should never be seen fewer than ~N days before departure.
AP_SQL = r"""
CASE
  WHEN airline_code IN ('AA','B6') THEN CASE substr(fareBasisCode,2,1)
       WHEN '0' THEN 0 WHEN '3' THEN 3 WHEN '7' THEN 7 WHEN '8' THEN 10 WHEN 'U' THEN 14 WHEN 'V' THEN 21 END
  WHEN airline_code = 'DL' THEN CASE substr(fareBasisCode,3,1)
       WHEN '0' THEN 0 WHEN '3' THEN 3 WHEN '7' THEN 7 WHEN 'U' THEN 14 WHEN 'V' THEN 21 END
  WHEN airline_code = 'AS' THEN CASE substr(fareBasisCode,3,1)
       WHEN '0' THEN 0 WHEN '3' THEN 3 WHEN '7' THEN 7 WHEN '9' THEN 10 WHEN '4' THEN 14 WHEN '2' THEN 21 END
  WHEN airline_code = 'UA' THEN CASE substr(fareBasisCode,4,1)
       WHEN '0' THEN 0 WHEN '3' THEN 3 WHEN '7' THEN 7 WHEN '1' THEN 10 WHEN '4' THEN 14 WHEN '2' THEN 21 END
  WHEN airline_code = 'NK' THEN coalesce(try_cast(nullif(regexp_extract(fareBasisCode,'^[A-Z]A?(\d+)',1),'') AS INT), 0)
  WHEN airline_code = 'F9' THEN CASE substr(fareBasisCode,2,2)
       WHEN '00' THEN 0 WHEN '01' THEN 0 WHEN '03' THEN 3 WHEN '07' THEN 7 WHEN '14' THEN 14 WHEN '21' THEN 21 END
END
"""

con.execute(f"""
CREATE OR REPLACE TABLE fares AS
WITH t AS (
  SELECT *,
         segmentsAirlineCode AS airline_code,
         CAST(searchDate AS DATE) AS search_date,
         CAST(flightDate AS DATE) AS flight_date
  FROM read_parquet('{RAW}')
)
SELECT
  legId                                             AS leg_id,
  search_date, flight_date,
  date_diff('day', search_date, flight_date)        AS dtd,              -- days to departure
  startingAirport AS origin, destinationAirport AS dest,
  startingAirport || '-' || destinationAirport      AS market,           -- directional
  least(startingAirport, destinationAirport) || '–' || greatest(startingAirport, destinationAirport) AS route,
  CASE airline_code WHEN 'AA' THEN 'American' WHEN 'UA' THEN 'United' WHEN 'DL' THEN 'Delta'
       WHEN 'AS' THEN 'Alaska' WHEN 'B6' THEN 'JetBlue' WHEN 'NK' THEN 'Spirit' WHEN 'F9' THEN 'Frontier' END AS airline,
  airline_code,
  CASE WHEN airline_code IN ('NK','F9') THEN 'Ultra-low-cost' WHEN airline_code='B6' THEN 'Hybrid' ELSE 'Network' END AS carrier_type,
  fareBasisCode                                     AS fare_basis,
  substr(fareBasisCode,1,1)                         AS booking_class,
  {AP_SQL}                                          AS ap_days,
  CASE WHEN segmentsCabinCode <> 'coach' THEN 'Premium'
       WHEN isBasicEconomy = 'True' THEN 'Basic'
       ELSE 'Main' END                              AS fare_family,
  segmentsCabinCode                                 AS cabin,
  CAST(baseFare AS DOUBLE)                          AS base_fare,
  CAST(totalFare AS DOUBLE)                         AS total_fare,
  CAST(totalFare AS DOUBLE) - CAST(baseFare AS DOUBLE) AS taxes_fees,
  -- Expedia shows seats only when scarce; Spirit always reports 0 (missing)
  CASE WHEN airline_code = 'NK' THEN NULL ELSE CAST(seatsRemaining AS INT) END AS seats_remaining,
  CAST(substr(segmentsDepartureTimeRaw, 12, 2) AS INT) AS dep_hour,
  dayname(flight_date)                              AS dep_dow,
  monthname(flight_date)                            AS flight_month,
  segmentsEquipmentDescription                      AS equipment,
  CAST(totalTravelDistance AS INT)                  AS distance_mi
FROM t
WHERE CAST(totalFare AS DOUBLE) > 0
""")

# ---------- Checks ----------
print(con.sql("SELECT count(*) rows, count(DISTINCT leg_id) flights, min(search_date), max(search_date), min(dtd), max(dtd) FROM fares"))
print(con.sql("SELECT route, airline, count(*) n, round(median(total_fare)) med_fare FROM fares GROUP BY ALL ORDER BY route, n DESC"))

# AP decoding validation: share of fares seen at least (AP - 1) days out (1-day tolerance for search time zone)
chk = con.sql("""
SELECT airline, ap_days, count(*) n, min(dtd) min_dtd,
       round(100.0 * avg(CASE WHEN dtd >= ap_days - 1 THEN 1 ELSE 0 END), 2) AS pct_consistent
FROM fares WHERE ap_days IS NOT NULL GROUP BY ALL ORDER BY airline, ap_days""")
print(chk)
chk.write_csv(str(OUT / "ap_decoding_check.csv"))
print(con.sql("""SELECT round(100.0*avg(CASE WHEN ap_days IS NOT NULL THEN 1 ELSE 0 END),2) pct_decoded,
                        round(100.0*avg(CASE WHEN dtd >= ap_days-1 THEN 1 ELSE 0 END) FILTER (WHERE ap_days IS NOT NULL),3) pct_consistent
                 FROM fares"""))
print(con.sql("SELECT airline, seats_remaining, count(*) n FROM fares GROUP BY ALL ORDER BY airline, seats_remaining"))

con.execute(f"COPY fares TO '{OUT/'fares_clean.parquet'}' (FORMAT parquet, COMPRESSION zstd)")
con.execute(f"COPY fares TO '{OUT/'fares_clean.csv'}' (HEADER)")
print("saved", OUT)

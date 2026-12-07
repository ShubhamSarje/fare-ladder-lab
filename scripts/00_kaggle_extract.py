# Fare Ladder Lab: Phase 0 data extraction
# Run this INSIDE a Kaggle notebook with the "Flight Prices" dataset (dilwong/flightprices) attached.
# It filters the ~31 GB itineraries.csv down to nonstop flights on 4 competitive routes (both directions)
# and saves a small Parquet file you can download and upload back to Claude.

import glob, os, time
import polars as pl

t0 = time.time()

# 1. Find the CSV wherever Kaggle mounted it
paths = glob.glob("/kaggle/input/**/itineraries.csv", recursive=True)
assert paths, "itineraries.csv not found: click 'Add Input' and attach the dilwong/flightprices dataset"
CSV = paths[0]
print("Reading:", CSV)

# 2. Routes (both directions). Edit here if we change routes.
ROUTES = [("EWR", "ORD"), ("LAX", "SFO"), ("BOS", "MIA"), ("DFW", "LGA")]
pairs = ROUTES + [(b, a) for a, b in ROUTES]

KEEP = [
    "legId", "searchDate", "flightDate", "startingAirport", "destinationAirport",
    "fareBasisCode", "travelDuration", "isBasicEconomy", "isRefundable", "isNonStop",
    "baseFare", "totalFare", "seatsRemaining", "totalTravelDistance",
    "segmentsDepartureTimeRaw", "segmentsAirlineName", "segmentsAirlineCode",
    "segmentsEquipmentDescription", "segmentsCabinCode",
]

route_filter = pl.lit(False)
for o, d in pairs:
    route_filter = route_filter | ((pl.col("startingAirport") == o) & (pl.col("destinationAirport") == d))

lf = (
    pl.scan_csv(CSV, infer_schema_length=0)          # read everything as text: safest for a huge messy file
      .filter(route_filter & (pl.col("isNonStop") == "True"))
      .select(KEEP)
)

OUT = "/kaggle/working/fareladder_nonstop_4routes.parquet"
try:
    lf.sink_parquet(OUT, compression="zstd")          # streaming: low memory
except Exception as e:
    print("sink_parquet failed, falling back to collect():", e)
    lf.collect(streaming=True).write_parquet(OUT, compression="zstd")

# 3. Quick checks to paste back to Claude
df = pl.read_parquet(OUT)
print(f"\nRows: {df.height:,}  |  File size: {os.path.getsize(OUT)/1e6:.1f} MB  |  Time: {(time.time()-t0)/60:.1f} min")
print(df.group_by(["startingAirport", "destinationAirport"]).len().sort("len", descending=True))
print(df.group_by("segmentsAirlineName").len().sort("len", descending=True).head(15))
print(df.select(pl.col("searchDate").min().alias("first_search"), pl.col("searchDate").max().alias("last_search")))
print(df.head(5))

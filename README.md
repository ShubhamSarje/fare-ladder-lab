# Fare Ladder Lab

**Airline Pricing & Revenue Leakage Monitor: where do fare structures and competitor price moves leave money on the table?**

A pricing analysis of 1.74 million real airline fares on four competitive US routes. It decodes the advance-purchase rule hidden in each fare basis code, rebuilds every airline's fare ladder, measures the price "cliffs" when advance-purchase fares expire, tracks who moves price first, and flags revenue leakage. The results ship as an interactive tool built for an airline pricing and revenue management team, including an ATPCO-style fare filing simulator.

> **About the data:** Kaggle "Flight Prices" dataset (one-way Expedia search results, April 16 to October 5, 2022), filtered to nonstop flights on EWR–ORD, LAX–SFO, BOS–MIA and DFW–LGA in both directions. This is real, public data. Search results, not bookings, so dollar figures are indicative. Independent analysis, not affiliated with any airline or Expedia. All dollar figures are US dollars.

**Tools:** Python (Polars, DuckDB) · SQL (DuckDB, Postgres dialect) · React + Vite + Recharts + Framer Motion (live tool on Vercel)
**Techniques:** fare basis code decoding with data validation, SQL window functions (`LAG`, `DENSE_RANK`, framed `AVG`), same-flight day-over-day tracking, competitor leader/follower detection, rule-based leakage flags, interactive fare filing validation

---

## [Live tool: Fare Ladder Lab](https://fare-ladder-lab.vercel.app) · [1-minute demo (with voice)](assets/fare-ladder-lab-demo.mp4) · [2-minute guided walkthrough](assets/fare-ladder-lab-walkthrough.mp4) · [Full findings](FINDINGS.md)

![Fare Ladder Lab, pricing terminal theme](assets/dashboard.png)

---

## The headline

| Metric | Value |
|---|---|
| Fares analysed | 1,738,719 (49,935 nonstop flights, 7 airlines, 8 markets) |
| Fare basis codes decoded | **97%**, 100% consistent with when each fare was on sale |
| Price rungs per route (network airlines) | **12–17**; United EWR–ORD runs $76 → $1,299 |
| Flights whose fare jumps when 7-day fares expire | **48.6%**, +11.5% on average (3-day: 62.5%, +17.8%) |
| Close-in premium, ultra-low-cost vs network | **Frontier +161%, Spirit +69%** vs network +10–16% |
| Flights sold cheaper in the last week than 21+ days out | **8,086 of 32,160 (25%)**, about $32 a seat |
| United's share of first moves on its EWR–ORD hub route | **75%** |
| Airline-flight-dates undercut more than 10% below the cheapest rival | 3,192, about $31 a seat |

**The conclusion in one sentence:** the ultra-low-cost carriers, not the network airlines, charge late bookers the most, while network airlines mark down a quarter of their flights in the final week, so the biggest pricing lever here is forecast discipline and undercut guardrails, not higher headline fares.

---

## Contents

- [Business context](#business-context)
- [Business questions](#business-questions)
- [The dataset](#the-dataset)
- [Analysis walkthrough](#analysis-walkthrough)
- [The tool](#the-tool)
- [Exceptions and limitations](#exceptions-and-limitations)
- [Recommendations](#recommendations)
- [Method](#method)
- [Repository structure](#repository-structure)
- [About](#about)

---

## Business context

An airline sells the same seat at many prices. Each price is a fare filed through ATPCO with rules (advance purchase, refundability, minimum stay), and revenue management decides which of those fares are open on each flight as departure approaches. Pricing teams watch competitors' fares daily and adjust. Small mistakes, like undercutting a rival more than needed or selling seats cheaper close-in than early, add up across thousands of flights.

The stakeholder framed here is a **Pricing Analyst on an airline's revenue management team**, reporting to the pricing manager, who needs to see the fare structure, spot leakage, and check a new fare before filing it.

## Business questions

1. **The structure:** what fare ladder does each airline sell, and how do advance-purchase rules shape the price as departure nears?
2. **The competition:** who moves price first, and how often do rivals follow?
3. **The leakage:** where is money left on the table, and what checks would catch it before a fare is filed?

## The dataset

**Source:** the Kaggle "Flight Prices" dataset of one-way Expedia search results (82M rows across 16 US airports). The full 31 GB file was filtered inside a Kaggle notebook to nonstop flights on four competitive routes ([`scripts/00_kaggle_extract.py`](scripts/00_kaggle_extract.py)).

**Why this dataset:** it is one of the few public sources with real **fare basis codes** and a daily series of fares for the same flight, which is what a pricing team actually works with.

| | |
|---|---|
| Rows | 1,738,719 (one per flight per search day) |
| Flights | 49,935 nonstop flights |
| Markets | EWR–ORD, LAX–SFO, BOS–MIA, DFW–LGA, both directions |
| Airlines | American, United, Delta, JetBlue, Alaska, Spirit, Frontier |
| Search window | April 16 to October 5, 2022 (171 search days, 1 to 60 days before departure) |

**Validation:** one row per flight per search day (no duplicates); fares positive; the decoded advance-purchase rule is consistent with when each fare was on sale for 100% of decoded rows ([`data/processed/ap_decoding_check.csv`](data/processed/ap_decoding_check.csv)).

## Analysis walkthrough

### Step 1 — Extract the routes (Python, Kaggle)

Streamed the 31 GB CSV with Polars inside a Kaggle notebook and kept nonstop flights on the four routes. See [`scripts/00_kaggle_extract.py`](scripts/00_kaggle_extract.py).

### Step 2 — Clean and decode (Python + DuckDB)

Typed every column, computed days to departure, and decoded each airline's advance-purchase token from the fare basis code (its position differs by airline), then checked the decoding against when each fare was actually on sale. See [`scripts/01_clean_and_decode.py`](scripts/01_clean_and_decode.py).

### Step 3 — Model in SQL (DuckDB)

Six numbered files: fare ladders with `DENSE_RANK` and `LAG` for the step between rungs; booking curves with a framed rolling average; same-flight day-over-day changes with `LAG` to measure the cliffs; a competitor monitor with leader/follower detection; leakage flags; and a KPI scorecard. See [`sql/`](sql/).

### Step 4 — Test the findings

Seven findings, each with its query, in [`FINDINGS.md`](FINDINGS.md).

### Step 5 — Ship it as a tool (React)

Exported the SQL tables to static JSON ([`scripts/03_export_app_data.py`](scripts/03_export_app_data.py)) and built a one-page React tool deployed on Vercel.

---

## The tool

**Use it live:** **[fare-ladder-lab.vercel.app](https://fare-ladder-lab.vercel.app)**

- **Route and airline selectors** drive every section; a terminal panel types out the key findings.
- **01 Fare ladder comparison:** every airline's rungs on the route; hover for the class, family and how often it is open.
- **02 Booking curve and cliffs:** the lowest fare by days to departure with the 21/14/7/3-day rules marked, and the same-flight jump at each rule.
- **03 Close-in premium:** who charges late bookers most.
- **04 Competitor monitor:** a daily fare tape for flights about two weeks out, and who leads versus follows.
- **05 Revenue leakage:** the four flags with plain-English meaning and indicative dollars by airline.
- **06 Fare filing simulator:** propose a fare (class, price, advance purchase, family, refundability) and it is checked against the real ladder, the advance-purchase rules of neighbouring rungs, a 10% undercut guardrail and Basic/Main separation before it "files".

---

## Exceptions and limitations

- **Search results, not bookings:** leakage dollars are indicative per-seat gaps, not realised revenue.
- **Lowest fare only:** each observation is the lowest fare shown for a flight, so higher rungs appear only after cheaper ones close.
- **Late markdowns vs matching:** 72% of late-markdown flights stayed above the cheapest rival that day; 28% matched or undercut it (`sql/07`). Search data can't show whether cuts created trips or shifted share.
- **Seats remaining** on Expedia counts seats at that price, not on the plane, so it is not used as a load factor (an earlier "scarce seats sold cheap" flag was dropped for this reason).
- **Time-zone offset:** the 7-day and 3-day cliffs appear one day later than the rule.
- **Typical AP per class** is the most common rule seen for that class, so neighbouring rungs are not always in strict order.
- **US routes, 2022:** the methods transfer to any network; the numbers don't.
- **Spirit** reports no seat counts, and premium cabins are excluded from ladders and curves.

## Recommendations

| # | Action | Basis |
|---|---|---|
| 1 | Review the forecast on flights that get marked down late | 25% of flights sold cheaper in the final week than 21+ days out |
| 2 | Add an undercut guardrail to the pricing workflow | 3,192 flight-dates priced more than 10% below the cheapest network rival |
| 3 | Use the 7-day and 3-day rules deliberately | They move half or more of flights; the 21-day rule barely moves price |
| 4 | Run Basic/Main checks before filing | 326 inversions, 307 on one carrier |
| 5 | Watch first movers on hub routes | United moved first 75% of the time on EWR–ORD |

Detail and evidence are in [FINDINGS.md](FINDINGS.md).

## Method

**Approach:** frame the pricing question → decode the fare codes and prove the decoding against the data → follow the same flight day by day instead of averaging → model in SQL with window functions → turn the findings into checks a pricing analyst could run before filing.

| Technique | Applied in |
|---|---|
| Streaming filter of a 31 GB CSV (Polars) | `scripts/00_kaggle_extract.py` |
| Fare basis decoding and validation | `scripts/01_clean_and_decode.py` |
| Fare ladders with `DENSE_RANK` and `LAG` | `sql/02_fare_ladder.sql` |
| Booking curves (framed `AVG`) and same-flight cliffs (`LAG`) | `sql/03_booking_curve.sql` |
| Competitor position, price moves, leader/follower detection | `sql/04_competitor_monitor.sql` |
| Rule-based revenue leakage flags | `sql/05_leakage.sql` |
| KPI scorecard | `sql/06_kpis.sql` |
| Competitive-matching test for late markdowns | `sql/07_late_markdown_matching.sql` |
| Interactive tool (React, Vite, Recharts, Framer Motion) | `web/` |

## Repository structure

```
fare-ladder-lab/
├── README.md                     # This file
├── FINDINGS.md                   # Seven findings, recommendations, limitations
├── scripts/
│   ├── 00_kaggle_extract.py      # Run in a Kaggle notebook: 31 GB CSV → 4-route nonstop Parquet
│   ├── 01_clean_and_decode.py    # Types, days to departure, fare basis decoding and validation
│   ├── 02_run_sql.py             # Runs sql/01–06 against a local DuckDB file
│   └── 03_export_app_data.py     # SQL tables → web/public/data/*.json
├── sql/
│   ├── 01_schema.sql             # Load and checks
│   ├── 02_fare_ladder.sql        # Fare ladders
│   ├── 03_booking_curve.sql      # Booking curves and advance-purchase cliffs
│   ├── 04_competitor_monitor.sql # Competitor position, moves, leaders and followers
│   ├── 05_leakage.sql            # Revenue leakage flags
│   ├── 06_kpis.sql               # KPI scorecard
│   └── 07_late_markdown_matching.sql # Are late markdowns just competitive matches?
├── data/
│   ├── raw/                      # fareladder_nonstop_4routes.parquet (Kaggle extract)
│   └── processed/                # fares_clean.parquet, ap_decoding_check.csv
├── web/                          # The live tool (React + Vite, deployed on Vercel)
│   ├── src/
│   ├── public/data/              # Snapshot of the SQL tables as JSON
│   └── package.json
└── assets/                       # Screenshots, fare-ladder-lab-demo.mp4 (1-minute demo) and fare-ladder-lab-walkthrough.mp4 (2-minute guided tour)
```

**Run the tool locally:** `cd web && npm install && npm run dev`

**Reproduce the analysis (from the repo root):** `python scripts/01_clean_and_decode.py && python scripts/02_run_sql.py && python scripts/03_export_app_data.py`

---

## About

**Shubham Sarje** — Data & Business Analyst, Toronto

**Approach:** Start from the question a pricing team is actually asking, prove the data means what you think it means, and turn the findings into checks someone can run before a decision goes live.

**Background:** Accounting-trained (B.Com) with dual post-graduate analytics credentials (4.0 GPA, Durham College) — which is why margin, cost structure, and profitability analysis are natural territory. Currently a Technical & Customer Experience Analyst at Transcom.

**Toolkit:** SQL (PostgreSQL) · Power BI · Tableau · Excel *(certified)* · Python

[LinkedIn](https://linkedin.com/in/shubhamsarje) · shubham.s.sarje@gmail.com · Toronto, ON

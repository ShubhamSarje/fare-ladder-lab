# Fare Ladder Lab: Findings

**Question:** On competitive routes, where do airline fare structures and competitor price moves leak revenue, and what pricing actions would close the gap?

**Data:** 1,738,719 lowest-fare observations for 49,935 nonstop flights on 4 US routes (both directions), 7 airlines, Expedia search results from April 16 to October 5, 2022 (Kaggle "Flight Prices"). One row is the lowest fare Expedia showed for one flight on one search day. Every number below comes from the SQL files in [`sql/`](sql/).

---

## 1. The fare basis code can be decoded, and the decoding holds up

The advance-purchase (AP) rule sits at a different position in each airline's fare basis code (for example `UAA0OFEN` for United, `N7AJZNN3` for American, `GA14NR` for Spirit). Mapping each airline's AP token to days gave a rule for **97.0%** of fares, and **100%** of the decoded fares were only on sale at least that many days before departure, allowing one day for time zones.
*Query:* `scripts/01_clean_and_decode.py` (`data/processed/ap_decoding_check.csv`)

**Why it matters:** it turns a column of codes into a fare structure a pricing team can analyse, the same structure ATPCO filings use.

## 2. Network airlines sell long fare ladders

Network airlines sell **12 to 17 price rungs** on each route; ultra-low-cost carriers sell fewer. United's EWR–ORD ladder runs from **$76 to $1,299**, a 17x spread; its LAX–SFO ladder has 17 rungs.
*Query:* `sql/02_fare_ladder.sql`

## 3. The advance-purchase cliffs are real, and the 7-day and 3-day ones are steep

Following the **same flight** from one search day to the next, the lowest fare jumps when an AP rule expires:

| Rule expiring | Flights whose lowest fare rose | Average change |
|---|---|---|
| 21-day | 21.3% | +2.1% |
| 14-day | 34.0% | +4.8% |
| 7-day* | **48.6%** | **+11.5%** |
| 3-day* | **62.5%** | **+17.8%** |
| Typical day with no rule change | about 10–20% | +0.5% to +3% |

\*Seen one day later than the rule (6→5 and 2→1 days out) because of the offset between search time and departure date.
*Query:* `sql/03_booking_curve.sql` (`ap_cliffs`, `day_transitions`)

## 4. Counter-intuitive: the ultra-low-cost carriers raise fares hardest close to departure

Median lowest fare inside 7 days versus 21+ days out:

| Airline | Close-in premium (network-wide) |
|---|---|
| Frontier | **+161%** |
| Spirit | **+69%** |
| United | +16% |
| JetBlue | +14% |
| Delta | +12% |
| Alaska | +12% |
| American | +10% |

The cheap headline fares of the ultra-low-cost carriers depend on charging late bookers far more; network airlines' booking curves are nearly flat by comparison. On LAX–SFO, American's close-in fares are actually **24% lower** than its advance fares.
*Query:* `scripts/03_export_app_data.py` (`close_in_premium`)

## 5. Early bookers often paid more than late bookers

Of 32,160 flights observed both 21+ days out and inside 7 days, **8,086 (25%)** sold cheaper inside the last week than their cheapest fare 21+ days out, typically by **$32 a seat**.

| Airline | Flights cheaper close-in |
|---|---|
| Delta | **33.7%** |
| Alaska | 27.9% |
| American | 27.8% |
| United | 26.4% |
| JetBlue | 18.4% |
| Spirit | 7.1% |
| Frontier | 3.2% |

In revenue-management terms this is a markdown signal: demand was forecast too high, or unsold seats were released cheaply late. It also trains customers to wait.
*Query:* `sql/05_leakage.sql` (`leak_late`)

**Is it just competitive matching?** (a fair challenge raised by an airline distribution practitioner) Comparing each close-in low with the cheapest rival fare on the same market, flight date and search day:

| Late markdown type | Flights | Share |
|---|---|---|
| Still priced **above** the cheapest rival | 5,846 | **72.3%** |
| Matching the cheapest rival (within ±3%) | 1,280 | 15.8% |
| Below the cheapest rival | 960 | 11.9% |

About 28% are consistent with matching or undercutting a competitor. The other 72% stayed above the cheapest rival, so they look like the airline opening lower buckets on its own rather than a forced match. Caveats: this compares against the route's cheapest rival, not the specific rival flight at a similar time, and search data can't show whether close-in cuts created new trips or only shifted share.
*Query:* `sql/07_late_markdown_matching.sql`

## 6. United leads on its hub route; most moves are not matched

A "move" is a change of 5% or more in an airline's lowest fare for the same flight from one search day to the next. **United made the first move 75% of the time on EWR–ORD** (American 65%), against roughly 31–49% for airlines on the other routes. Across all routes, only **about 1 in 5** first moves was matched by a competitor within 2 days, and **51–61% of moves were increases**.
*Query:* `sql/04_competitor_monitor.sql` (`price_moves`)

## 7. Undercutting deeper than needed, and a few Basic/Main inversions

- **3,192 airline-flight-dates** were priced more than 10% below the cheapest rival that isn't an ultra-low-cost carrier, a typical **$31 a seat** left on the table (JetBlue 847, Delta 825, United 736, American 570, Alaska 214).
- **326** airline-flight-dates had a Main fare at or below the same airline's Basic fare, so Basic economy offered nothing; **307 of them were United**. Product separation works almost everywhere else.
- The ladder has **14 steps of more than 40%** between adjacent rungs, mostly at the top of the ladder and on Frontier and Spirit.

*Query:* `sql/05_leakage.sql`

---

## What this means for a pricing and revenue management team

| # | Action | Basis |
|---|---|---|
| 1 | **Review the inventory forecast for flights that get marked down late** | 25% of flights sold cheaper in the last week than 21+ days out; Delta 34% |
| 2 | **Set an undercut guardrail** (for example, no more than 10% below the cheapest network rival without approval) | 3,192 flight-dates priced deeper than needed, about $31 a seat |
| 3 | **Use the 7-day and 3-day cliffs deliberately** | These rules move half or more of flights; the 21-day rule barely moves price |
| 4 | **Fix Basic/Main inversions before they file** | 326 cases, almost all on one carrier; a filing check catches them (see the simulator) |
| 5 | **Monitor first movers on hub routes** | On a rival's hub (United EWR–ORD) the hub carrier sets the price three times out of four |

## Limitations

- **Search results, not bookings.** Dollar values are indicative per-seat gaps, not realised revenue.
- **US routes, 2022.** The methods transfer to any network, including Porter's, but these figures don't.
- **Lowest fare only.** Each observation is the lowest fare Expedia showed for a flight, so higher rungs appear only once cheaper ones close.
- **Seats remaining** counts seats left at that price, not on the plane, so it is not used as a load factor.
- **Typical AP per booking class** is the most common rule seen for that class, so neighbouring rungs are not always in strict order.

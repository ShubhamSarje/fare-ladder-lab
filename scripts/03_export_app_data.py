"""Export the analysis tables to static JSON for the React tool (no database needed at runtime)."""
import duckdb, json, pathlib, datetime, decimal
ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "web/public/data"; OUT.mkdir(parents=True, exist_ok=True)
con = duckdb.connect(str(ROOT / "fareladder.duckdb"), read_only=True)
def dump(name, sql):
    rel = con.sql(sql); cols = rel.columns
    rows = [dict(zip(cols, r)) for r in rel.fetchall()]
    def conv(v):
        if isinstance(v, (datetime.date, datetime.datetime)): return v.isoformat()
        if isinstance(v, decimal.Decimal): return float(v)
        if isinstance(v, float): return round(v, 2)
        return v
    rows = [{k: conv(v) for k, v in r.items()} for r in rows]
    (OUT / f"{name}.json").write_text(json.dumps(rows, separators=(",", ":")))
    print(f"{name}: {len(rows)} rows, {(OUT/f'{name}.json').stat().st_size/1024:.0f} KB")
dump("kpi_scorecard", "SELECT * FROM kpi_scorecard ORDER BY route, observations DESC")
dump("fare_ladder", "SELECT * FROM fare_ladder ORDER BY route, airline, rung")
dump("booking_curve", "SELECT route, airline, dtd, observations, round(median_fare,0) median_fare, smoothed_fare FROM booking_curve ORDER BY route, airline, dtd")
dump("day_transitions", "SELECT * FROM day_transitions WHERE flights >= 50 ORDER BY route, airline, from_days DESC")
dump("ap_cliffs", "SELECT * FROM ap_cliffs ORDER BY from_days DESC")
dump("leakage_summary", "SELECT * FROM leakage_summary ORDER BY indicative_usd DESC")
dump("ladder_gaps", "SELECT route, airline, booking_class, min_fare, benchmark, gap_usd, step_pct FROM leak_ladder ORDER BY step_pct DESC")
dump("price_moves_summary", """SELECT route, airline, count(*) moves,
   round(100.0*avg(CASE WHEN move_dir=1 THEN 1 ELSE 0 END),1) pct_raises,
   round(100.0*avg(CASE WHEN NOT was_following THEN 1 ELSE 0 END),1) pct_first_mover,
   round(100.0*avg(CASE WHEN NOT was_following AND got_followed THEN 1 ELSE 0 END),1) pct_led_and_followed
   FROM price_moves GROUP BY ALL ORDER BY route, moves DESC""")
# Daily competitor monitor: lowest fare per airline per market per search date for flights departing in 14 days (a "watch list" view)
dump("monitor_daily", """SELECT market, route, search_date, airline, round(median(min_fare),0) fare_14d
   FROM competitor_position WHERE dtd BETWEEN 12 AND 16 GROUP BY ALL ORDER BY market, search_date, airline""")
dump("close_in_premium", """SELECT route, airline, carrier_type,
   round(median(total_fare) FILTER (WHERE dtd>=21),0) adv_fare, round(median(total_fare) FILTER (WHERE dtd<=6),0) close_fare,
   round(100*(median(total_fare) FILTER (WHERE dtd<=6)/median(total_fare) FILTER (WHERE dtd>=21)-1),1) close_in_premium_pct
   FROM fares WHERE fare_family<>'Premium' GROUP BY ALL ORDER BY route, close_in_premium_pct DESC""")
dump("late_matching", """SELECT route, markdown_type, count(*) flights FROM late_markdown_matching GROUP BY ALL ORDER BY route, flights DESC""")
dump("meta", """SELECT count(*) fares, count(DISTINCT leg_id) flights, count(DISTINCT market) markets, count(DISTINCT airline) airlines,
   min(search_date) first_search, max(search_date) last_search,
   (SELECT round(100.0*avg(CASE WHEN ap_days IS NOT NULL THEN 1 ELSE 0 END),1) FROM fares) pct_ap_decoded FROM fares""")

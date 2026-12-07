"""Run the numbered SQL files in order against a local DuckDB database (fareladder.duckdb)."""
import duckdb, pathlib, sys, time
ROOT = pathlib.Path(__file__).resolve().parents[1]
con = duckdb.connect(str(ROOT / "fareladder.duckdb"))
files = sorted((ROOT / "sql").glob("[0-9][0-9]_*.sql"))
only = sys.argv[1:]  # optional: run only files containing these prefixes
for f in files:
    if only and not any(f.name.startswith(o) for o in only):
        continue
    t = time.time()
    print(f"\n===== {f.name}")
    for stmt in [s.strip() for s in f.read_text().split(";") if s.strip()]:
        body = "\n".join(l for l in stmt.splitlines() if not l.strip().startswith("--")).strip()
        if not body:
            continue
        rel = con.sql(body)
        if rel is not None:
            rel.show(max_rows=40, max_width=250)
    print(f"({time.time()-t:.1f}s)")

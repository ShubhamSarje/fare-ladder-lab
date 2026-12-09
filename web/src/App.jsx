import React, { useEffect, useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine,
  BarChart, Bar, Cell, ScatterChart, Scatter, ZAxis, LabelList,
} from 'recharts'

const FILES = ['meta', 'kpi_scorecard', 'fare_ladder', 'booking_curve', 'day_transitions', 'ap_cliffs',
  'leakage_summary', 'ladder_gaps', 'price_moves_summary', 'monitor_daily', 'close_in_premium', 'late_matching']
const ROUTES = ['EWR–ORD', 'LAX–SFO', 'BOS–MIA', 'DFW–LGA']
const COLORS = { United: '#5ad1ff', American: '#ff8a5c', Delta: '#b18cff', JetBlue: '#7aa2ff', Alaska: '#38e08b', Spirit: '#ffe14d', Frontier: '#ff6fb5' }
const FLAG_INFO = {
  'Late markdown': ['LATE MARKDOWN', 'Same flight sold cheaper inside 7 days than its cheapest fare 21+ days out: early bookers paid more'],
  'Undercut deeper than needed': ['DEEP UNDERCUT', 'Priced more than 10% below the cheapest non-ULCC rival on the same day'],
  'Basic/Main inversion': ['BASIC ≥ MAIN', 'Cheapest Main fare at or below cheapest Basic fare: no reason to buy Basic'],
}
const CLIFFS = [
  { from: 21, label: '21-day rule' }, { from: 14, label: '14-day rule' },
  { from: 6, label: '7-day rule*' }, { from: 2, label: '3-day rule*' },
]
const fmt$ = (v) => (v == null ? '–' : '$' + Math.round(v).toLocaleString())
const fmtPct = (v, sign = true) => (v == null ? '–' : (sign && v > 0 ? '+' : '') + Number(v).toFixed(1) + '%')
const reveal = { initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, amount: 0.15 }, transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] } }

function Tip({ active, payload, label, unit = '$', labelFmt }) {
  if (!active || !payload?.length) return null
  return (
    <div className="tt">
      <div className="mut" style={{ marginBottom: 4 }}>{labelFmt ? labelFmt(label) : label}</div>
      {payload.filter(p => p.value != null).map(p => (
        <div key={p.dataKey || p.name} style={{ color: p.color || p.fill }}>
          {p.name}: {unit === '$' ? fmt$(p.value) : unit === '%' ? fmtPct(p.value) : p.value}
        </div>
      ))}
    </div>
  )
}

function Terminal({ lines }) {
  const full = lines.join('\n')
  const [n, setN] = useState(0)
  useEffect(() => { setN(0) }, [full])
  useEffect(() => {
    if (n >= full.length) return
    const t = setTimeout(() => setN(n + 2), 14)
    return () => clearTimeout(t)
  }, [n, full])
  const shown = full.slice(0, n).split('\n')
  return (
    <div className="term">
      {shown.map((l, i) => {
        const [cmd, ...rest] = l.split(' ')
        return <div key={i}><span className="p">{cmd}</span> {rest.join(' ')}{i === shown.length - 1 && <span className="caret" />}</div>
      })}
    </div>
  )
}

export default function App() {
  const [d, setD] = useState(null)
  const [route, setRoute] = useState('EWR–ORD')
  const [airline, setAirline] = useState('United')
  const [dir, setDir] = useState(0)

  useEffect(() => {
    Promise.all(FILES.map(f => fetch(`/data/${f}.json`).then(r => r.json())))
      .then(arr => setD(Object.fromEntries(FILES.map((f, i) => [f, arr[i]]))))
  }, [])

  const airlinesOnRoute = useMemo(() => d ? d.kpi_scorecard.filter(r => r.route === route).map(r => r.airline) : [], [d, route])
  useEffect(() => { if (d && !airlinesOnRoute.includes(airline)) setAirline(airlinesOnRoute[0]) }, [airlinesOnRoute])

  if (!d) return <div className="wrap"><div className="term">&gt; LOADING fare data<span className="caret" /></div></div>

  const meta = d.meta[0]
  const kpi = d.kpi_scorecard.find(r => r.route === route && r.airline === airline) || {}
  const moves = d.price_moves_summary.find(r => r.route === route && r.airline === airline) || {}
  const ladder = d.fare_ladder.filter(r => r.route === route && r.airline === airline).sort((a, b) => b.median_fare - a.median_fare)
  const maxFare = Math.max(...ladder.map(r => r.median_fare), 1)
  const totalLeak = d.leakage_summary.reduce((s, r) => s + r.units, 0)
  const cliffNet = Object.fromEntries(d.ap_cliffs.map(r => [r.from_days, r]))
  const [o, dst] = route.split('–')
  const markets = [`${o}-${dst}`, `${dst}-${o}`]

  const termLines = [
    `> DECODE ${ladder.find(r => r.fare_family === 'Main')?.booking_class || 'Q'}-class ${airline} ${route}  // ${ladder.length} fare rungs, ${fmt$(ladder.at(-1)?.median_fare)} → ${fmt$(ladder[0]?.median_fare)}`,
    `> CLIFF 7-day fares expire → ${cliffNet[6]?.pct_flights_up}% of flights jump, avg ${fmtPct(cliffNet[6]?.avg_change_pct)}`,
    `> MONITOR ${airline} moved first on ${moves.pct_first_mover ?? '–'}% of its ${moves.moves?.toLocaleString() ?? '–'} price moves`,
    `> LEAK ${totalLeak.toLocaleString()} flagged units across 4 routes  // early bookers often paid more`,
  ]

  // Ladder comparison scatter: every rung of every airline on the route
  const scatter = airlinesOnRoute.map(a => ({
    airline: a, data: d.fare_ladder.filter(r => r.route === route && r.airline === a)
      .map(r => ({ x: r.median_fare, y: a, cls: r.booking_class, fam: r.fare_family, share: r.share_pct })),
  }))

  // Booking curve pivot
  const curveMap = {}
  d.booking_curve.filter(r => r.route === route).forEach(r => { (curveMap[r.dtd] ||= { dtd: r.dtd })[r.airline] = r.smoothed_fare })
  const curve = Object.values(curveMap).sort((a, b) => a.dtd - b.dtd)
  const cliffs = CLIFFS.map(c => ({ ...c, ...(d.day_transitions.find(t => t.route === route && t.airline === airline && t.from_days === c.from) || {}) }))

  const closeIn = d.close_in_premium.filter(r => r.route === route).sort((a, b) => b.close_in_premium_pct - a.close_in_premium_pct)

  // Monitor pivot
  const monMap = {}
  d.monitor_daily.filter(r => r.market === markets[dir]).forEach(r => { (monMap[r.search_date] ||= { date: r.search_date })[r.airline] = r.fare_14d })
  const monitor = Object.values(monMap).sort((a, b) => a.date.localeCompare(b.date))
  const moveRows = d.price_moves_summary.filter(r => r.route === route)
    .map(r => ({ ...r, cheapest: d.kpi_scorecard.find(k => k.route === route && k.airline === r.airline)?.pct_days_cheapest }))

  // Leakage for route
  const leakRoute = d.leakage_summary.filter(r => r.route === route)
  const byFlag = Object.keys(FLAG_INFO).map(f => {
    const rows = leakRoute.filter(r => r.flag === f)
    const units = rows.reduce((s, r) => s + r.units, 0)
    const usd = rows.reduce((s, r) => s + r.indicative_usd, 0)
    return { flag: f, units, usd, gap: units ? usd / units : null }
  })
  const leakByAirline = airlinesOnRoute.map(a => ({ airline: a, usd: leakRoute.filter(r => r.airline === a).reduce((s, r) => s + r.indicative_usd, 0) }))
    .sort((a, b) => b.usd - a.usd)
  const gaps = d.ladder_gaps.filter(r => r.route === route)

  return (
    <div className="wrap">
      <div className="top">
        <div className="logo">FARE_LADDER<b>.LAB</b><small>// airline pricing &amp; revenue leakage monitor</small></div>
        <div className="pills">
          {ROUTES.map(r => <button key={r} className={'pill' + (r === route ? ' on' : '')} onClick={() => setRoute(r)}>{r}</button>)}
        </div>
      </div>

      <div className="hero">
        <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: .6 }}>
          <h1>Where do airline fares <span>leak revenue</span>?</h1>
          <p className="sub">{meta.fares.toLocaleString()} real Expedia fares · {meta.flights.toLocaleString()} nonstop flights · {meta.airlines} airlines · Apr–Oct 2022</p>
          <Terminal lines={termLines} />
        </motion.div>
        <motion.div className="card" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: .6, delay: .1 }}>
          <div className="pills" style={{ marginBottom: 10 }}>
            {airlinesOnRoute.map(a => <button key={a} className={'pill' + (a === airline ? ' on' : '')} onClick={() => setAirline(a)}>{a}</button>)}
          </div>
          <AnimatePresence mode="wait">
            <motion.div key={route + airline} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              {ladder.slice(0, 11).map((r, i) => (
                <div className="rung" key={r.booking_class + r.fare_family} title={`${r.fare_family} · typical AP ${r.typical_ap_days ?? '–'} days · lowest open fare on ${r.share_pct}% of observations · usually ~${r.median_days_out} days out`}>
                  <span className="c">{r.booking_class}</span>
                  <motion.div className="bar" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: i * 0.05, duration: .5 }} style={{ width: `${(r.median_fare / maxFare) * 100}%`, opacity: r.fare_family === 'Basic' ? .55 : 1 }} />
                  <span>{fmt$(r.median_fare)}</span>
                  <span className="st">{r.fare_family}</span>
                </div>
              ))}
            </motion.div>
          </AnimatePresence>
          <div className="insight">{airline} {route}: {ladder.length} rungs, top fare {ladder.length ? (ladder[0].median_fare / ladder.at(-1).median_fare).toFixed(0) : '–'}x the bottom. Hover a rung for its rule.</div>
        </motion.div>
      </div>

      <motion.div className="kpis" {...reveal}>
        <div className="k"><div className="l">Median fare</div><div className="v">{fmt$(kpi.median_fare)}</div><div className="n">{airline} · {route}</div></div>
        <div className="k"><div className="l">vs route median</div><div className="v">{fmtPct(kpi.premium_vs_route_pct)}</div><div className="n">price position</div></div>
        <div className="k"><div className="l">Cheapest or tied</div><div className="v">{kpi.pct_days_cheapest ?? '–'}%</div><div className="n">of flight-days</div></div>
        <div className="k"><div className="l">First mover</div><div className="v">{moves.pct_first_mover ?? '–'}%</div><div className="n">of {moves.moves?.toLocaleString()} price moves</div></div>
        <div className="k"><div className="l">Leak flags</div><div className="v">{kpi.leak_flags?.toLocaleString()}</div><div className="n">≈ {fmt$(kpi.indicative_leak_usd)} indicative</div></div>
      </motion.div>

      <motion.section className="card sec" {...reveal}>
        <h2>01 · Fare ladder comparison</h2>
        <p className="q">Every airline's price rungs on {route}. Each dot is a booking class; bigger dots are open more often.</p>
        <ResponsiveContainer width="100%" height={Math.max(180, airlinesOnRoute.length * 46)}>
          <ScatterChart margin={{ top: 8, right: 20, bottom: 8, left: 10 }}>
            <CartesianGrid stroke="rgba(255,255,255,.05)" />
            <XAxis type="number" dataKey="x" scale="log" domain={['auto', 'auto']} tickFormatter={fmt$} stroke="#8f949a" fontSize={11} fontFamily="JetBrains Mono" />
            <YAxis type="category" dataKey="y" allowDuplicatedCategory={false} stroke="#8f949a" fontSize={11} width={74} fontFamily="JetBrains Mono" />
            <ZAxis type="number" dataKey="share" range={[30, 380]} />
            <Tooltip cursor={false} content={({ active, payload }) => active && payload?.length ? (
              <div className="tt"><div style={{ color: COLORS[payload[0].payload.y] }}>{payload[0].payload.y} · class {payload[0].payload.cls}</div>
                <div>{fmt$(payload[0].payload.x)} median · {payload[0].payload.fam}</div><div className="mut">open on {payload[0].payload.share}% of observations</div></div>) : null} />
            {scatter.map(s => <Scatter key={s.airline} name={s.airline} data={s.data} fill={COLORS[s.airline]} fillOpacity={s.airline === airline ? .95 : .45} />)}
          </ScatterChart>
        </ResponsiveContainer>
        <div className="insight">Network airlines sell 12–17 rungs per route; ultra-low-cost carriers run shorter ladders and lean on fees and steep close-in pricing instead.</div>
      </motion.section>

      <div className="grid2">
        <motion.section className="card sec" {...reveal}>
          <h2>02 · Booking curve &amp; cliffs</h2>
          <p className="q">Median lowest fare by days to departure (smoothed). Dashed lines mark advance-purchase rules.</p>
          <ResponsiveContainer width="100%" height={250}>
            <LineChart data={curve} margin={{ top: 6, right: 10, bottom: 4, left: 0 }}>
              <CartesianGrid stroke="rgba(255,255,255,.05)" />
              <XAxis dataKey="dtd" type="number" reversed domain={[1, 60]} ticks={[60, 45, 30, 21, 14, 7, 3, 1]} stroke="#8f949a" fontSize={11} fontFamily="JetBrains Mono" />
              <YAxis tickFormatter={fmt$} stroke="#8f949a" fontSize={11} width={48} fontFamily="JetBrains Mono" domain={[dm => Math.max(0, Math.floor((dm - 20) / 10) * 10), dm => Math.ceil((dm + 15) / 10) * 10]} />
              <Tooltip content={<Tip labelFmt={l => `${l} days out`} />} />
              {[21, 14, 7, 3].map(x => <ReferenceLine key={x} x={x} stroke="rgba(255,191,71,.45)" strokeDasharray="4 4" />)}
              {airlinesOnRoute.map(a => <Line key={a} type="monotone" dataKey={a} name={a} stroke={COLORS[a]} dot={false} strokeWidth={a === airline ? 3 : 1.4} strokeOpacity={a === airline ? 1 : .55} animationDuration={900} />)}
            </LineChart>
          </ResponsiveContainer>
          <table style={{ marginTop: 6 }}>
            <thead><tr><th>{airline}: same flight, next day</th><th>Flights up</th><th>Avg change</th></tr></thead>
            <tbody>{cliffs.map(c => <tr key={c.from}><td>{c.label}</td><td>{c.pct_flights_up != null ? c.pct_flights_up + '%' : '–'}</td><td className={c.avg_change_pct > 0 ? 'up' : 'dn'}>{fmtPct(c.avg_change_pct)}</td></tr>)}</tbody>
          </table>
          <div className="insight">Network-wide, when 7-day fares expire {cliffNet[6]?.pct_flights_up}% of flights jump ({fmtPct(cliffNet[6]?.avg_change_pct)}); when 3-day fares expire it's {cliffNet[2]?.pct_flights_up}% ({fmtPct(cliffNet[2]?.avg_change_pct)}).</div>
        </motion.section>

        <motion.section className="card sec" {...reveal}>
          <h2>03 · Close-in premium</h2>
          <p className="q">How much higher the median lowest fare is inside 7 days than 21+ days out.</p>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={closeIn} layout="vertical" margin={{ top: 4, right: 46, bottom: 4, left: 10 }}>
              <XAxis type="number" tickFormatter={v => v + '%'} stroke="#8f949a" fontSize={11} fontFamily="JetBrains Mono" />
              <YAxis type="category" dataKey="airline" stroke="#8f949a" fontSize={11} width={74} fontFamily="JetBrains Mono" />
              <Tooltip cursor={{ fill: 'rgba(255,191,71,.06)' }} content={({ active, payload }) => active && payload?.length ? (
                <div className="tt"><div style={{ color: COLORS[payload[0].payload.airline] }}>{payload[0].payload.airline}</div>
                  <div>21+ days: {fmt$(payload[0].payload.adv_fare)} → inside 7: {fmt$(payload[0].payload.close_fare)}</div></div>) : null} />
              <Bar dataKey="close_in_premium_pct" radius={[0, 4, 4, 0]} animationDuration={900}>
                {closeIn.map(r => <Cell key={r.airline} fill={COLORS[r.airline]} fillOpacity={r.airline === airline ? 1 : .6} />)}
                <LabelList dataKey="close_in_premium_pct" position="right" formatter={v => fmtPct(v)} style={{ fill: '#e8e6df', fontSize: 11, fontFamily: 'JetBrains Mono' }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <div className="insight">Counter-intuitive: the ultra-low-cost carriers raise fares hardest close-in (Spirit +69%, Frontier +161% network-wide). Network airlines' curves are almost flat (+10–16%).</div>
        </motion.section>
      </div>

      <motion.section className="card sec" {...reveal}>
        <h2>04 · Competitor monitor</h2>
        <p className="q">Each airline's typical lowest fare for flights 12–16 days out, by search date. Who moves first, and who follows?</p>
        <div className="seg">{markets.map((m, i) => <button key={m} className={'pill' + (i === dir ? ' on' : '')} onClick={() => setDir(i)}>{m.replace('-', ' → ')}</button>)}</div>
        <div className="grid2">
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={monitor} margin={{ top: 6, right: 10, bottom: 4, left: 0 }}>
              <CartesianGrid stroke="rgba(255,255,255,.05)" />
              <XAxis dataKey="date" stroke="#8f949a" fontSize={10} fontFamily="JetBrains Mono" tickFormatter={v => v.slice(5)} minTickGap={30} />
              <YAxis tickFormatter={fmt$} stroke="#8f949a" fontSize={11} width={48} fontFamily="JetBrains Mono" />
              <Tooltip content={<Tip />} />
              {airlinesOnRoute.map(a => <Line key={a} type="monotone" dataKey={a} name={a} stroke={COLORS[a]} dot={false} strokeWidth={a === airline ? 2.4 : 1.1} strokeOpacity={a === airline ? 1 : .6} connectNulls animationDuration={900} />)}
            </LineChart>
          </ResponsiveContainer>
          <div>
            <table>
              <thead><tr><th>Airline</th><th>Moves ≥5%</th><th>First mover</th><th>Led &amp; followed</th><th>Cheapest days</th></tr></thead>
              <tbody>{moveRows.map(r => <tr key={r.airline} className={r.airline === airline ? 'hl' : ''}><td><span style={{ color: COLORS[r.airline] }}>■</span> {r.airline}</td><td>{r.moves.toLocaleString()}</td><td>{r.pct_first_mover}%</td><td>{r.pct_led_and_followed}%</td><td>{r.cheapest}%</td></tr>)}</tbody>
            </table>
            <div className="insight">A "move" is a ≥5% change in an airline's lowest fare for the same flight from one search day to the next. "Followed" = a rival moved the same way within 2 days.</div>
          </div>
        </div>
      </motion.section>

      <motion.section className="card sec" {...reveal}>
        <h2>05 · Revenue leakage</h2>
        <p className="q">Where money may be left on the table on {route}. Dollar values are indicative per-seat gaps (search data, not bookings).</p>
        <div className="grid2">
          <table>
            <thead><tr><th>Flag</th><th>Units</th><th>Typical gap</th><th>Meaning</th></tr></thead>
            <tbody>
              {byFlag.map(r => <tr key={r.flag}><td><span className="tag">{FLAG_INFO[r.flag][0]}</span></td><td>{r.units.toLocaleString()}</td><td className="up">{fmt$(r.gap)}</td><td className="mut" style={{ fontFamily: 'var(--sans)' }}>{FLAG_INFO[r.flag][1]}</td></tr>)}
              <tr><td><span className="tag">LADDER GAP</span></td><td>{gaps.length}</td><td className="up">{gaps.length ? '>' + Math.min(...gaps.map(g => g.step_pct)).toFixed(0) + '%' : '–'}</td><td className="mut" style={{ fontFamily: 'var(--sans)' }}>{gaps.length ? gaps.map(g => `${g.airline} ${g.booking_class} (+${g.step_pct}%)`).join(', ') : 'No rung steps above 40% on this route'}</td></tr>
            </tbody>
          </table>
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={leakByAirline} margin={{ top: 14, right: 10, bottom: 4, left: 0 }}>
              <XAxis dataKey="airline" stroke="#8f949a" fontSize={11} fontFamily="JetBrains Mono" />
              <YAxis tickFormatter={v => '$' + Math.round(v / 1000) + 'K'} stroke="#8f949a" fontSize={11} width={48} fontFamily="JetBrains Mono" />
              <Tooltip cursor={{ fill: 'rgba(255,191,71,.06)' }} content={<Tip />} />
              <Bar dataKey="usd" name="Indicative leakage" radius={[4, 4, 0, 0]} animationDuration={900}>
                {leakByAirline.map(r => <Cell key={r.airline} fill={COLORS[r.airline]} fillOpacity={r.airline === airline ? 1 : .6} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="insight">Network-wide, 8,086 flights sold cheaper inside a week than their cheapest fare 21+ days out (18–34% of each network airline's flights). That points to demand forecast too high or leftover seats dumped late.</div>
        {(() => {
          const lm = d.late_matching.filter(r => r.route === route); const tot = lm.reduce((s, r) => s + r.flights, 0)
          const pct = t => tot ? (100 * (lm.find(r => r.markdown_type.startsWith(t))?.flights || 0) / tot).toFixed(0) : '–'
          return <div className="insight" style={{ borderColor: 'var(--amber)', color: 'var(--amber)' }}>Just competitive matching? On {route}, of {tot.toLocaleString()} late-markdown flights, {pct('Matching')}% matched the cheapest rival that day (±3%), {pct('Below')}% went below it, and {pct('Still')}% stayed above it, so most were not forced matches (network-wide: 16% / 12% / 72%).</div>
        })()}
      </motion.section>

      <Simulator d={d} route={route} airline={airline} ladder={ladder} />

      <motion.footer className="foot" {...reveal}>
        <div><b style={{ color: 'var(--amber)' }}>Method.</b> Kaggle "Flight Prices" (Expedia one-way search results, Apr 16 – Oct 5 2022), filtered to nonstop flights on 4 routes in both directions. One row = the lowest fare shown for one flight on one search day. Advance-purchase rules decoded from fare basis codes ({meta.pct_ap_decoded}% decoded, 100% consistent with observed sale timing). Python → DuckDB SQL (window functions) → React.</div>
        <div><b style={{ color: 'var(--amber)' }}>Limits.</b> Search results, not bookings, so leakage dollars are indicative. US routes only, 2022. "Seats remaining" counts seats at that price, not on the plane, so it is not used as a load factor. *The 7- and 3-day cliffs show up one day later than the rule (6→5 and 2→1 days out) because of a time-zone offset between search time and departure date.</div>
        <div style={{ marginTop: 8 }}>Built by <a href="https://linkedin.com/in/shubhamsarje" target="_blank" rel="noreferrer">Shubham Sarje</a> · <a href="https://github.com/ShubhamSarje/fare-ladder-lab" target="_blank" rel="noreferrer">GitHub</a></div>
      </motion.footer>
    </div>
  )
}

function Simulator({ d, route, airline, ladder }) {
  const [fare, setFare] = useState(165)
  const [ap, setAp] = useState(7)
  const [fam, setFam] = useState('Main')
  const [cls, setCls] = useState('Q')
  const [refund, setRefund] = useState('No')

  const sorted = [...ladder].sort((a, b) => a.median_fare - b.median_fare)
  const below = [...sorted].reverse().find(r => r.median_fare <= fare)
  const above = sorted.find(r => r.median_fare > fare)
  const rivals = d.kpi_scorecard.filter(r => r.route === route && r.airline !== airline && r.carrier_type !== 'Ultra-low-cost')
  const rival = rivals.sort((a, b) => a.median_fare - b.median_fare)[0]
  const mainMin = Math.min(...ladder.filter(r => r.fare_family === 'Main').map(r => r.median_fare))
  const basicMin = Math.min(...ladder.filter(r => r.fare_family === 'Basic').map(r => r.median_fare))
  const mainMed = d.kpi_scorecard.find(r => r.route === route && r.airline === airline)?.median_fare

  const checks = []
  const f = Number(fare)
  if (!f || f <= 0) checks.push(['bad', 'Enter a fare above $0'])
  else {
    checks.push(below && above ? ['ok', `Fits between rung ${below.booking_class} (${fmt$(below.median_fare)}) and rung ${above.booking_class} (${fmt$(above.median_fare)})`]
      : below ? ['warn', `Above the top rung (${below.booking_class} ${fmt$(below.median_fare)}): a new top fare`] : ['warn', `Below the bottom rung (${above?.booking_class} ${fmt$(above?.median_fare)}): a new lowest fare`])
    const stepDown = below ? (f / below.median_fare - 1) * 100 : null
    const stepUp = above ? (above.median_fare / f - 1) * 100 : null
    const bigStep = Math.max(stepDown ?? 0, stepUp ?? 0)
    checks.push(bigStep > 40 ? ['warn', `Leaves a ${bigStep.toFixed(0)}% step to a neighbouring rung (ladder gap risk)`] : ['ok', `Steps to neighbouring rungs: ${stepDown != null ? stepDown.toFixed(0) + '% up' : '–'} / ${stepUp != null ? stepUp.toFixed(0) + '% down' : '–'} (≤40%)`])
    const apBelow = below?.typical_ap_days, apAbove = above?.typical_ap_days
    const apVals = [apBelow, apAbove].filter(v => v != null)
    const apOk = !apVals.length || (ap >= Math.min(...apVals) && ap <= Math.max(...apVals))
    checks.push(apOk ? ['ok', `Advance purchase ${ap} days sits within its neighbours' rules (${apBelow ?? '–'} / ${apAbove ?? '–'} days)`] : ['warn', `AP ${ap} days is outside its neighbours' rules (${apBelow ?? '–'} below, ${apAbove ?? '–'} above): customers may buy around it`])
    if (rival) {
      const vs = (f / rival.median_fare - 1) * 100
      checks.push(vs < -10 ? ['warn', `${Math.abs(vs).toFixed(0)}% below ${rival.airline}'s median (${fmt$(rival.median_fare)}): deeper than the 10% undercut guardrail`] : ['ok', `${vs >= 0 ? vs.toFixed(0) + '% above' : Math.abs(vs).toFixed(0) + '% below'} ${rival.airline}'s median (${fmt$(rival.median_fare)}): within guardrail`])
    }
    if (fam === 'Basic' && isFinite(mainMin)) checks.push(f >= mainMin ? ['bad', `Basic at ${fmt$(f)} is not below the cheapest Main rung (${fmt$(mainMin)}): Basic/Main inversion`] : ['ok', `Basic stays below the cheapest Main rung (${fmt$(mainMin)})`])
    if (fam === 'Main' && isFinite(basicMin)) checks.push(f <= basicMin ? ['bad', `Main at or below the cheapest Basic rung (${fmt$(basicMin)}): Basic/Main inversion`] : ['ok', `Main sits above the cheapest Basic rung (${fmt$(basicMin)})`])
    if (refund === 'Yes' && mainMed) checks.push(f < mainMed ? ['warn', `Refundable fare below the airline's median fare (${fmt$(mainMed)}): flexibility is under-priced`] : ['ok', 'Refundable fare priced above the median fare'])
  }
  const status = checks.some(c => c[0] === 'bad') ? ['BLOCKED', 'var(--red)'] : checks.some(c => c[0] === 'warn') ? ['REVIEW BEFORE FILING', 'var(--amber)'] : ['READY TO FILE', 'var(--green)']
  const code = `${(cls || 'Q').toUpperCase().slice(0, 1)}A${ap}${fam === 'Basic' ? 'B' : 'N'}${refund === 'Yes' ? 'RF' : 'NR'}`

  return (
    <motion.section className="card sec" {...reveal}>
      <h2>06 · Fare filing simulator</h2>
      <p className="q">Propose a new {airline} fare on {route}, ATPCO-style. Checks run against the real ladder before it "files".</p>
      <div className="form">
        <label className="f">Booking class<input value={cls} maxLength={1} onChange={e => setCls(e.target.value.replace(/[^a-z]/gi, ''))} /></label>
        <label className="f">Fare (USD)<input type="number" min="1" value={fare} onChange={e => setFare(e.target.value)} /></label>
        <label className="f">Adv purchase<select value={ap} onChange={e => setAp(Number(e.target.value))}>{[0, 3, 7, 10, 14, 21].map(v => <option key={v} value={v}>{v} days</option>)}</select></label>
        <label className="f">Family<select value={fam} onChange={e => setFam(e.target.value)}><option>Basic</option><option>Main</option></select></label>
        <label className="f">Refundable<select value={refund} onChange={e => setRefund(e.target.value)}><option>No</option><option>Yes</option></select></label>
        <label className="f">Fare basis (illustrative)<input value={code} readOnly /></label>
      </div>
      <div className="check">
        {checks.map((c, i) => <motion.div key={c[1]} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }}><span className={c[0]}>{c[0] === 'ok' ? '✔' : c[0] === 'warn' ? '⚠' : '✖'}</span> {c[1]}</motion.div>)}
      </div>
      <div className="status" style={{ color: status[1], borderColor: status[1] }}>&gt; {status[0]}</div>
    </motion.section>
  )
}

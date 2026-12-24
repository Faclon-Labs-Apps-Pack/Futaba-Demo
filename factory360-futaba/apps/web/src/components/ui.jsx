// Shared presentational components used across all screens.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chart, registerables } from 'chart.js';
Chart.register(...registerables);
Chart.defaults.color = '#8e9ab0'; Chart.defaults.borderColor = 'rgba(142,154,176,.12)'; Chart.defaults.font.family = "'IBM Plex Sans',system-ui,sans-serif"; Chart.defaults.font.size = 12;
Chart.defaults.maintainAspectRatio = false; Chart.defaults.animation = { duration: 250 }; Chart.defaults.plugins.legend.labels.boxWidth = 10; Chart.defaults.plugins.legend.labels.boxHeight = 10;
Chart.defaults.plugins.tooltip.backgroundColor = '#0b111c'; Chart.defaults.plugins.tooltip.borderColor = '#243049'; Chart.defaults.plugins.tooltip.borderWidth = 1;

/** Render text with **bold** segments safely (no HTML injection). */
export function Rich({ text }) { const parts = String(text ?? '').split(/\*\*(.+?)\*\*/g); return <>{parts.map((p, i) => i % 2 ? <b key={i}>{p}</b> : <React.Fragment key={i}>{p}</React.Fragment>)}</>; }
export const Pill = ({ t, tone = 'na' }) => <span className={`pill ${tone}`}>{t}</span>;
export const Delta = ({ d }) => d ? <span className={`dc ${d.tone}`}>{d.txt}</span> : null;
export function Spark({ s, cls = 'spk' }) {
  if (!s || !s.v) return null; const v = s.v.filter(x => x != null && isFinite(x)); if (v.length < 3) return null;
  const mn = Math.min(...v), mx = Math.max(...v), r = mx - mn || 1, n = s.v.length - 1; let last = mn;
  const pts = s.v.map((x, i) => { if (x != null && isFinite(x)) last = x; return `${(i / n * 100).toFixed(1)},${(25 - (last - mn) / r * 21).toFixed(1)}`; }).join(' ');
  return <svg className={cls} viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><polyline points={`0,28 ${pts} 100,28`} fill={s.c + '22'} stroke="none" /><polyline points={pts} fill="none" stroke={s.c} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" /></svg>;
}
export function Ring({ v, c, size = 120, stroke = 12 }) {
  const r = (size - stroke) / 2, circ = 2 * Math.PI * r, f = Math.max(0, Math.min(100, v)) / 100;
  return <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="ring" role="img" aria-label={`${v.toFixed(1)}%`}>
    <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#1f2b40" strokeWidth={stroke} />
    <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={c} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(circ * f).toFixed(1)} ${circ.toFixed(1)}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
    <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central" fill="#e7ecf4" fontSize={Math.round(size * .2)} fontWeight="700">{v.toFixed(1)}%</text></svg>;
}
export const Kpis = ({ items }) => <div className="kp">{items.map((k, i) => <div key={i} className={`k ${k.tone || ''}`}><div className="l">{k.l}</div><div className="v">{k.v}</div>{k.s ? <div className="s">{k.s}</div> : null}</div>)}</div>;
export const Tile = ({ t }) => <div className={`tile ${t.tone || ''} ${t.big ? 'big' : ''}`}><div className="l">{t.l}</div><div className="v">{t.v}</div><div className="s"><Delta d={t.delta} /> {t.s}</div><Spark s={t.spark} /></div>;
export function Insights({ items }) {
  const col = { bad: '#ef4444', good: '#22c55e', info: '#3d8bfd', warn: '#f59e0b' };
  if (!items?.length) return <div className="mu">Not enough data in the selected window to compute insights.</div>;
  return <div className="ins">{items.map((x, i) => <div key={i} className="i"><span className="dot" style={{ background: col[x.sev] || col.warn }} /><div><Rich text={x.txt} /><small>{x.tag}</small></div></div>)}</div>;
}
export function Card({ title, hint, actions, children, cls = '', style }) {
  return <section className={`card ${cls}`} style={style}><header><div><h3>{title}</h3>{hint ? <div className="hint">{hint}</div> : null}</div>{actions}</header>{children}</section>;
}
export const Banner = ({ tone = 'na', children }) => <div className={`banner ${tone}`}>{children}</div>;

export function Cell({ c }) {
  if (c == null) return null;
  if (typeof c !== 'object') return <span className={typeof c === 'string' && c.includes('\n') ? 'pre' : ''}>{c}</span>;
  if (c.pill && !c.text) return <Pill t={c.pill} tone={c.tone} />;
  if (c.tag) return <span className={`tag ${c.tone === 'gy' ? 'hd' : c.tone}`} style={c.tone === 'gy' ? { background: '#1a2232', color: '#b6c2d6', borderColor: '#2a3a58' } : undefined}>{c.tag}</span>;
  if (c.spark) return <Spark s={c.spark} />;
  if (c.bar != null) return <span className="cellbar"><i style={{ width: Math.round(c.bar * 1.4) }} />{c.text}</span>;
  return <span style={{ color: c.color || undefined, fontWeight: c.bold ? 600 : undefined }}>{c.pill ? <><Pill t={c.pill} tone={c.tone} /> </> : null}{c.text}{c.sub ? <span className="cellsub">{c.sub}</span> : null}</span>;
}
export function DataTable({ cols, rows, size = 12, stack = true, empty = 'No records for the selected filters.', total, onRow }) {
  const [pg, setPg] = useState(0); const pages = Math.max(1, Math.ceil(rows.length / size)); const p = Math.min(pg, pages - 1);
  useEffect(() => setPg(0), [rows]);
  const sl = rows.slice(p * size, p * size + size);
  return <>
    <div className="tw"><table className={`t ${stack ? 'stack' : ''}`}><thead><tr>{cols.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
      <tbody>{sl.length ? sl.map((r, i) => <tr key={i} className={`${r.cls || ''} ${r.link && onRow ? 'ck' : ''}`} onClick={r.link && onRow ? () => onRow(r.link) : undefined}>{r.cells.map((c, j) => <td key={j} data-l={cols[j]}><Cell c={c} /></td>)}</tr>) : <tr><td colSpan={cols.length} className="mu">{empty}</td></tr>}</tbody></table></div>
    <div className="pg"><span>{(total ?? rows.length).toLocaleString('en-IN')} records{pages > 1 ? ` · page ${p + 1} of ${pages}` : ''}</span>{pages > 1 ? <><button onClick={() => setPg(Math.max(0, p - 1))}>Prev</button><button onClick={() => setPg(Math.min(pages - 1, p + 1))}>Next</button></> : null}</div></>;
}
export function Heatmap({ cols, rows, legend }) {
  return <><div className="tw"><div className="heat" style={{ gridTemplateColumns: `150px repeat(${cols.length},minmax(34px,1fr))`, minWidth: 150 + cols.length * 38 }}>
    <div className="hl" />{cols.map((c, i) => <div key={i} className="hl" style={{ textAlign: 'center' }}>{c.split(' ').map((x, j) => <React.Fragment key={j}>{x}<br /></React.Fragment>)}</div>)}
    {rows.map((r, i) => <React.Fragment key={i}><div className="hl">{r.label}</div>{r.cells.map((c, j) => <div key={j} style={{ background: c.bg }} title={c.title}>{c.t}</div>)}</React.Fragment>)}</div></div>
    {legend?.length ? <div className="legend">{legend.map(([c, l], i) => <span key={i}><i style={{ background: c }} />{l}</span>)}</div> : null}</>;
}
export const Kv = ({ items }) => <div className="kv">{items.map((x, i) => <div key={i}><span>{x.l}</span>{typeof x.v === 'object' && x.v?.pill ? <Pill t={x.v.pill} tone={x.v.tone} /> : x.v}</div>)}</div>;

/** Hover tooltip for elements with data-tip (plant map). */
export function useTooltip() {
  useEffect(() => {
    const tp = document.getElementById('tip');
    const over = e => { const t = e.target.closest?.('[data-tip]'); if (!t) { tp.hidden = true; return; } tp.textContent = t.dataset.tip; tp.hidden = false; };
    const move = e => { if (tp.hidden) return; const w = tp.offsetWidth, h = tp.offsetHeight; tp.style.left = Math.min(innerWidth - w - 8, e.clientX + 14) + 'px'; tp.style.top = (e.clientY + h + 20 > innerHeight ? e.clientY - h - 12 : e.clientY + 16) + 'px'; };
    document.addEventListener('mouseover', over); document.addEventListener('mousemove', move);
    return () => { document.removeEventListener('mouseover', over); document.removeEventListener('mousemove', move); tp.hidden = true; };
  }, []);
}

/* ---------- Chart.js renderer for server chart specs ---------- */
function toConfig(spec, onClick) {
  const { kind, labels, datasets, o = {} } = spec;
  const ds = d => ({ label: d.label, data: d.data, borderColor: d.color, backgroundColor: d.colors || (d.fill ? (d.color || '#3d8bfd') + '1f' : d.color), fill: !!d.fill, type: d.type, yAxisID: d.yAxisID, borderDash: d.dash === 1 ? [5, 4] : d.dash === 2 ? [2, 3] : undefined, borderWidth: d.width || 2, borderRadius: 3, maxBarThickness: 46, tension: .25,
    pointRadius: d.flag ? d.flag.map(f => f ? 4 : 0) : d.noPts || labels.length > 40 ? 0 : 2, pointBackgroundColor: d.flag ? '#ef4444' : d.color, pointBorderColor: d.flag ? '#ef4444' : d.color });
  const click = o.click && onClick ? (e, el) => { if (el.length) onClick(o.click, el[0].index); } : undefined;
  const hover = o.click ? (e, el) => { e.native.target.style.cursor = el.length ? 'pointer' : 'default'; } : undefined;
  const pctT = { callback: v => v + '%' };
  if (kind === 'doughnut') return { type: 'doughnut', data: { labels, datasets: [{ data: datasets[0].data, backgroundColor: datasets[0].colors, borderColor: '#121a28', borderWidth: 2 }] }, options: { cutout: '62%', plugins: { legend: { position: 'bottom' } } } };
  if (kind === 'scatter') return { type: 'scatter', data: { datasets: [{ label: datasets[0].label, data: datasets[0].data, backgroundColor: datasets[0].color, pointRadius: 2.5 }] }, options: { plugins: { legend: { display: false }, title: { display: !!o.title, text: o.title, color: '#e7ecf4' } }, scales: { x: { title: { display: !!o.xt, text: o.xt } }, y: { title: { display: !!o.yt, text: o.yt } } } } };
  if (kind === 'pareto') { const vals = datasets[0].data, tot = vals.reduce((a, b) => a + b, 0) || 1; let c = 0; const cum = vals.map(v => (c += v) / tot * 100);
    return { type: 'bar', data: { labels, datasets: [{ type: 'line', label: 'Cumulative %', data: cum, yAxisID: 'y1', borderColor: '#f59e0b', backgroundColor: '#f59e0b', pointRadius: 2, tension: .2, order: 0 }, { label: datasets[0].label, data: vals, backgroundColor: datasets[0].color, borderRadius: 3, order: 1 }] },
      options: { onClick: click, onHover: hover, scales: { y: { beginAtZero: true, title: { display: true, text: o.unit || '' } }, y1: { position: 'right', min: 0, max: 100, grid: { display: false }, ticks: pctT }, x: { ticks: { autoSkip: false, maxRotation: 55, font: { size: 11 } } } }, plugins: { legend: { display: false } } } }; }
  const isBar = kind === 'bar';
  return { type: isBar ? 'bar' : 'line', data: { labels, datasets: datasets.map(ds) },
    options: { indexAxis: o.h ? 'y' : 'x', onClick: click, onHover: hover, interaction: isBar ? undefined : { mode: 'index', intersect: false },
      scales: { x: { stacked: !!o.stack, ticks: isBar ? { autoSkip: !o.h && labels.length > 14, maxRotation: 45, font: { size: 11 } } : { autoSkip: true, maxTicksLimit: 14, maxRotation: 0 } },
        y: { stacked: !!o.stack, beginAtZero: o.min == null && (isBar || !!o.zero), min: o.min, title: { display: !!o.yt, text: o.yt }, ticks: o.pct ? pctT : {} },
        ...(o.y1 ? { y1: { position: 'right', grid: { display: false }, beginAtZero: true, title: { display: true, text: o.y1 } } } : {}) },
      plugins: { legend: { display: datasets.length > 1 } } } };
}
export function ChartView({ spec, h = 260, onClick }) {
  const ref = useRef(null), chart = useRef(null);
  const cfg = useMemo(() => toConfig(spec, onClick), [spec, onClick]);
  useEffect(() => { if (!ref.current) return; try { chart.current = new Chart(ref.current, cfg); } catch (e) { console.error(e); } return () => { chart.current?.destroy(); chart.current = null; }; }, [cfg]);
  return <div className="cw" style={{ height: h }}><canvas ref={ref} /></div>;
}

// Shared calculation layer: filters, OEE aggregation, time bucketing, chart specs and
// insight engines. Services build their view models on top of createQuery().
import { sum, groupBy, pearson, pctCh, chWord, fN, f1 } from './util.js';
import { pad, SH, SHS, dateOf, fDT, fDur, fCT, shiftOf } from './calendar.js';
import { AREAS, AN, MACH, MI, WL0, PRD, OPS, OPA, RS, RIDX, DEF, SEV, LINEN } from './master.js';

export const F0 = { from: 0, to: 0, area: '', line: '', machine: '', product: '', cat: '', po: '', shift: '', operator: '', inspector: '', defect: '', reason: '' };

/** Parse filter query-string values into a filter object. */
export function parseFilters(q = {}, END) {
  const F = { ...F0, to: END };
  for (const k of Object.keys(F0)) if (q[k] != null && q[k] !== '') F[k] = String(q[k]);
  F.from = Math.max(0, Math.min(END, parseInt(q.from ?? 0, 10) || 0));
  F.to = Math.max(0, Math.min(END, q.to != null && q.to !== '' ? parseInt(q.to, 10) : END));
  if (F.from > F.to) F.from = Math.max(0, F.to - 29);
  if (F.machine && !MI[F.machine]) F.machine = '';
  if (F.machine && F.area && MI[F.machine].a !== F.area) F.machine = '';
  if (F.line && F.area && !F.line.startsWith(F.area)) F.line = '';
  return F;
}

export const LVL = { oee: [85, 65, 'World class', 'Typical', 'Needs action'], A: [90, 80], P: [95, 85], Q: [99, 97] };
export function lvl(k, v) { const t = LVL[k]; return v >= t[0] ? { c: '#22c55e', t: t[2] || 'Good' } : v >= t[1] ? { c: '#f59e0b', t: t[3] || 'Watch' } : { c: '#ef4444', t: t[4] || 'Action needed' }; }
export const oeeCol = v => v >= 80 ? '#22c55e' : v >= 65 ? '#f59e0b' : '#ef4444';
export const oeeTone = v => v >= 80 ? 'good' : v >= 65 ? 'warn' : 'bad';
export const heatC = (v, lo, hi, inv) => { let t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); if (inv) t = 1 - t; return `hsl(${Math.round(t * 130)} 60% ${30 + t * 4}%)`; };
export const COL = ['#3d8bfd', '#2dd4bf', '#f59e0b', '#a78bfa', '#22c55e', '#ef4444', '#f472b6', '#94a3b8'];
export const SEVC = { Critical: '#ef4444', Major: '#f59e0b', Minor: '#3d8bfd', Warning: '#94a3b8' };

/* ---------- chart spec builders (rendered by the React <ChartView/>) ---------- */
export const bar = (labels, datasets, o = {}) => ({ kind: 'bar', labels, datasets, o });
export const line = (labels, datasets, o = {}) => ({ kind: 'line', labels, datasets, o });
export const pareto = (labels, values, o = {}) => ({ kind: 'pareto', labels, datasets: [{ label: o.unit || 'Value', data: values, color: o.color || '#3d8bfd' }], o });
export const doughnut = (labels, values, colors) => ({ kind: 'doughnut', labels, datasets: [{ data: values, colors }], o: {} });
export const scatter = (points, o = {}) => ({ kind: 'scatter', labels: [], datasets: [{ label: o.label || 'Points', data: points, color: o.color || 'rgba(61,139,253,.45)' }], o });

/* ---------- block helpers ---------- */
export const B = {
  kpis: items => ({ type: 'kpis', items }),
  kpi: (l, v, s = '', tone = '') => ({ l, v, s, tone }),
  card: (title, body, o = {}) => ({ type: 'card', title, hint: o.hint || '', actions: o.actions || [], body: Array.isArray(body) ? body : [body], cls: o.cls || '' }),
  grid: (cols, items) => ({ type: 'grid', cols, items }),
  chart: (spec, h = 260) => ({ type: 'chart', spec, h }),
  table: (cols, rows, o = {}) => ({ type: 'table', cols, rows, size: o.size || 12, stack: o.stack !== false, empty: o.empty || 'No records for the selected filters.', total: o.total }),
  insights: items => ({ type: 'insights', items }),
  banner: (tone, text) => ({ type: 'banner', tone, text }),
  text: (text, muted = true) => ({ type: 'text', text, muted }),
  kv: items => ({ type: 'kv', items }),
};
export const pill = (t, tone) => ({ pill: t, tone });
export const resPill = r => r === 'PASS' ? pill('PASS', 'ok') : r === 'FAIL' ? pill('FAIL', 'no') : pill(r || '—', 'na');
const ST_TONE = { 'Accepted': 'ok', 'Scrapped': 'no', 'Re-rework': 'wa', 'Rework Required': 'wa', 'In Progress': 'bl', 'Awaiting Re-inspection': 'bl', 'Passed – closed': 'ok', 'Final PASS': 'ok', 'In progress': 'bl', 'Stage failed': 'no', 'Rework': 'wa', 'Awaiting reinspection': 'wa', 'On hold': 'wa', 'Awaiting assignment': 'wa', 'Assigned': 'bl', 'Completed': 'bl', 'Reinspected – PASS': 'ok', 'Reinspected – FAIL': 'no' };
export const stPill = s => pill(s, ST_TONE[s] || 'na');
export const dch = (c, p, o = {}) => { if (p == null || !isFinite(p) || !isFinite(c) || (!o.pp && !p)) return null; const d = o.pp ? c - p : pctCh(c, p); if (Math.abs(d) < (o.pp ? .01 : .1)) return { txt: 'no change', tone: 'nt' }; const good = o.neutral ? null : o.inv ? d < 0 : d > 0; return { txt: `${d > 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(o.pp ? 2 : 1)}${o.pp ? ' pp' : '%'}`, tone: good == null ? 'nt' : good ? 'up' : 'dn' }; };
export const tile = (l, v, s = '', delta = null, tone = '', spark = null, big = false) => ({ l, v, s, delta, tone, spark, big });

/** Build the per-request query context over in-memory service data. */
export function createQuery(S, F) {
  const { cal } = S, { END, DI, ML, fD } = cal;
  const PROD = S.PROD || [], EVT = S.EVT || [], ORD = S.ORD || [], INS = S.INS || [], RWK = S.RWK || [], WDY = S.WDY || [], ALM = S.ALM || [], LB = S.LB || [];
  const okOrd = (o, f) => { if (!o) return !(f.product || f.cat || f.po); const p = PRD[o.p]; if (f.product && p.c !== f.product) return false; if (f.cat && p.cat !== f.cat) return false; if (f.po && !o.id.includes(f.po.trim().toUpperCase()) && !o.batch.includes(f.po.trim().toUpperCase())) return false; return true; };
  const okM = (mi, f, a) => { if (f.area && a !== f.area) return false; if (mi >= 0) { const m = MACH[mi]; if (f.line && m.l !== f.line) return false; if (f.machine && m.id !== f.machine) return false; } else if (f.line || f.machine) return false; return true; };
  const fP = (x = {}) => { const f = { ...F, ...x }; return PROD.filter(r => r.d >= f.from && r.d <= f.to && okM(r.m, f, MACH[r.m].a) && (f.shift === '' || String(r.s) === f.shift) && (!f.operator || OPS[r.op] === f.operator) && okOrd(ORD[r.o], f)); };
  const fE = (x = {}) => { const f = { ...F, ...x }; const rs = x.reason !== undefined ? x.reason : F.reason; return EVT.filter(e => e.d >= f.from && e.d <= f.to && okM(e.m, f, MACH[e.m].a) && (f.shift === '' || String(e.s) === f.shift) && (!f.operator || OPS[e.op] === f.operator) && okOrd(ORD[e.o], f) && (!rs || RS[MACH[e.m].a][e.r][0] === rs)); };
  const fI = (x = {}) => { const f = { ...F, ...x }; return INS.filter(i => i.d >= f.from && i.d <= f.to && okM(i.m, f, i.a) && (f.shift === '' || String(i.s) === f.shift) && (!f.inspector || i.insp === f.inspector) && (!f.defect || i.def === f.defect) && okOrd(ORD[i.o], f)); };
  const fR = (x = {}) => { const f = { ...F, ...x }; return RWK.filter(r => { const d = r.st ? r.d : (ORD[r.o] ? ORD[r.o].d : r.d); return d >= f.from && d <= f.to && okM(r.m, f, r.a) && (f.shift === '' || !r.st || String(shiftOf(r.st)) === f.shift) && (!f.operator || r.emp === f.operator) && (!f.inspector || r.reInsp === f.inspector || (INS[r.insId - 1] && INS[r.insId - 1].insp === f.inspector)) && (!f.defect || r.def === f.defect) && okOrd(ORD[r.o], f); }); };
  const fWD = (x = {}) => { const f = { ...F, ...x }; return WDY.filter(w => w.d >= f.from && w.d <= f.to && (!f.machine || MACH[WL0 + w.c].id === f.machine)); };
  const fA = (x = {}) => { const f = { ...F, ...x }; return ALM.filter(a => a.d >= f.from && a.d <= f.to && okM(a.m, f, MACH[a.m].a) && (f.shift === '' || String(a.s) === f.shift)); };
  const fLB = (x = {}) => { const f = { ...F, ...x }; return LB.filter(z => z.d >= f.from && z.d <= f.to && okM(z.m, f, MACH[z.m].a) && (!f.product || z.pc === f.product) && (!f.cat || PRD.find(p => p.c === z.pc).cat === f.cat) && (f.shift === '' || String(z.s) === f.shift) && (!f.operator || z.op === f.operator)); };
  const agg = rs => { const o = { pt: 0, dt: 0, pdt: 0, opt: 0, plan: 0, act: 0, good: 0, rej: 0, rw: 0, ictw: 0, ms: 0, n: rs.length }; for (const r of rs) { o.pt += r.pt; o.dt += r.dt; o.pdt += r.pdt; o.opt += r.opt; o.plan += r.plan; o.act += r.act; o.good += r.good; o.rej += r.rej; o.rw += r.rw; o.ictw += r.ict * r.act; o.ms += r.ms; }
    o.A = o.pt ? o.opt / o.pt : 0; o.P = o.opt ? o.ictw / (o.opt * 60) : 0; o.Q = o.act ? o.good / o.act : 0; o.oee = o.A * o.P * o.Q * 100; o.ict = o.act ? o.ictw / o.act : 0; o.ct = o.act ? o.opt * 60 / o.act : 0; o.ach = o.plan ? o.act / o.plan * 100 : 0; o.rejp = o.act ? o.rej / o.act * 100 : 0; o.rwp = o.act ? o.rw / o.act * 100 : 0; return o; };
  const months = () => { const a = DI[F.from].mk, b = DI[F.to].mk, r = []; for (let i = a; i <= b; i++) r.push(i); return r; };
  const byMonth = (arr, dfn = x => x.d) => { const g = groupBy(arr, x => DI[Math.min(END, Math.max(0, dfn(x)))].mk); return months().map(mk => g.get(mk) || []); };
  const buckets = (arr, dfn, n = 18) => { const L = F.to - F.from + 1, k = Math.max(1, Math.ceil(L / n)), nb = Math.ceil(L / k), out = [...Array(nb)].map(() => []); for (const x of arr) { const b = Math.floor((dfn(x) - F.from) / k); if (b >= 0 && b < nb) out[b].push(x); } return out; };
  const cmpR = () => { const L = F.to - F.from + 1, pf = F.from - L; if (pf >= 0) return { c: [F.from, F.to], p: [pf, F.from - 1], lab: `selected ${L} days`, pl: `previous ${L} days`, same: 1 }; return { c: [Math.max(0, F.to - 29), F.to], p: [Math.max(0, F.to - 59), Math.max(0, F.to - 30)], lab: 'last 30 days', pl: 'previous 30 days', same: 0 }; };
  const windows = () => { const to = F.to; return { c: [Math.max(0, to - 29), to], p: [Math.max(0, to - 59), Math.max(0, to - 30)], ok: to >= 59 }; };
  const inW = (d, w) => d >= w[0] && d <= w[1];
  const mover = (cur, prv, metric, isPct) => { const byA = !F.area && !F.machine, kf = byA ? (r => MACH[r.m].a) : (r => MACH[r.m].id), nm = k => byA ? AN[k].n : MI[k].n; const gc = groupBy(cur, kf), gp = groupBy(prv, kf); let b = null; gc.forEach((v, k) => { const c = metric(agg(v)), pv = gp.get(k); if (!pv) return; const pp = metric(agg(pv)); const d = isPct ? pctCh(c, pp) : c - pp; if (isFinite(d) && (!b || Math.abs(d) > Math.abs(b.d))) b = { n: nm(k), d, c, p: pp }; }); return b; };
  const machinesInScope = () => MACH.filter(m => okM(m.i, F, m.a));
  return { F, cal, END, DI, ML, fD, okOrd, okM, fP, fE, fI, fR, fWD, fA, fLB, agg, months, byMonth, buckets, cmpR, windows, inW, mover, machinesInScope };
}

/* ---------- insight engines (every statement calculated from data) ---------- */
const HINT = { SP: 'Investigate forming roller condition and spindle load.', PR: 'Check die condition and feeding alignment.', WL: 'Check wire feeder, liner and contact tip condition.', MM: 'Check tooling wear and fixture condition.' };
export function oeeInsights(Q, S) {
  const { F, fD, agg, windows, inW, fP } = Q, W = windows(); if (!W.ok) return [];
  const PROD = S.PROD, EVT = S.EVT, out = [], tag = 'Calculated from demo data · last 30 days vs previous 30 days to ' + fD(F.to);
  const cur = PROD.filter(r => inW(r.d, W.c)), prv = PROD.filter(r => inW(r.d, W.p)), eC = EVT.filter(e => inW(e.d, W.c)), eP = EVT.filter(e => inW(e.d, W.p));
  const rmin = (ev, f) => { const m = {}; ev.forEach(e => { if (f(e)) { const n = RS[MACH[e.m].a][e.r][0]; m[n] = (m[n] || 0) + e.dur; } }); return m; };
  const ar = AREAS.map(a => { const c = agg(cur.filter(r => MACH[r.m].a === a.id)), p = agg(prv.filter(r => MACH[r.m].a === a.id)); return { a, c, p, dpp: c.oee - p.oee }; }).sort((x, y) => x.dpp - y.dpp);
  const w = ar[0]; { const rc = rmin(eC, e => MACH[e.m].a === w.a.id), rp = rmin(eP, e => MACH[e.m].a === w.a.id); let best = null; for (const n in rc) { if ((rp[n] || 0) >= 120) { const ch = pctCh(rc[n], rp[n]); if (!best || rc[n] - rp[n] > best.diff) best = { n, ch, diff: rc[n] - rp[n] }; } }
    out.push({ sev: w.dpp < -1 ? 'bad' : w.dpp < 0 ? 'warn' : 'good', tag, txt: `**${w.a.n}** OEE ${w.dpp < 0 ? 'declined' : 'improved'} by ${Math.abs(w.dpp).toFixed(1)} percentage points (${f1(w.p.oee)}% → ${f1(w.c.oee)}%) compared with the previous 30 days.${best && best.ch > 0 ? ` ${best.n} downtime ${chWord(best.ch)}.` : ''}` }); }
  { let b = null; MACH.forEach(m => { const c = agg(cur.filter(r => r.m === m.i)), p = agg(prv.filter(r => r.m === m.i)); const ch = pctCh(c.ct, p.ct); if (!b || ch > b.ch) b = { m, ch, c, p }; });
    if (b && b.ch > 2) out.push({ sev: b.ch > 8 ? 'bad' : 'warn', tag, txt: `**${b.m.n}** recorded a ${b.ch.toFixed(0)}% increase in actual cycle time over the last 30 days (${fCT(b.p.ct)} → ${fCT(b.c.ct)} against an ideal ${fCT(b.m.ict)}). ${HINT[b.m.a]}` }); }
  { let b = null; MACH.forEach(m => { const rc = rmin(eC, e => e.m === m.i), rp = rmin(eP, e => e.m === m.i); for (const n in rc) { if ((rp[n] || 0) >= 100 && n !== 'Planned maintenance') { const ch = pctCh(rc[n], rp[n]); if (!b || ch > b.ch) b = { m, n, ch, c: rc[n], p: rp[n] }; } } });
    if (b && b.ch > 5) out.push({ sev: 'bad', tag, txt: `**${b.m.n}** has experienced a ${b.ch.toFixed(0)}% increase in downtime due to ${b.n.toLowerCase()} (${f1(b.p / 60)} h → ${f1(b.c / 60)} h).` }); }
  { const rr = AREAS.map(a => { const c = agg(cur.filter(r => MACH[r.m].a === a.id)), p = agg(prv.filter(r => MACH[r.m].a === a.id)); return { a, c, p, ch: pctCh(c.rejp, p.rejp) }; }).sort((x, y) => y.ch - x.ch)[0];
    out.push({ sev: rr.ch > 5 ? 'bad' : 'info', tag, area: rr.a.id, txt: `**${rr.a.n}** rejection rate ${chWord(rr.ch)} compared with the previous 30 days (${rr.p.rejp.toFixed(2)}% → ${rr.c.rejp.toFixed(2)}%).` }); }
  { const tot = sum(eC, 'dur') || 1; const sh = AREAS.map(a => ({ a, v: sum(eC.filter(e => MACH[e.m].a === a.id), 'dur') })).sort((x, y) => y.v - x.v)[0]; const mm = MACH.filter(m => m.a === sh.a.id).map(m => ({ m, v: sum(eC.filter(e => e.m === m.i), 'dur') })).sort((x, y) => y.v - x.v)[0];
    out.push({ sev: 'warn', tag, txt: `**${sh.a.n}** contributes ${(sh.v / tot * 100).toFixed(0)}% of total plant downtime. ${mm.m.n} is the largest contributor (${f1(mm.v / 60)} h, ${(mm.v / (sh.v || 1) * 100).toFixed(0)}% of the area).` }); }
  { const rg = fP({ area: '', line: '', machine: '', product: '', cat: '', po: '', shift: '', operator: '' }); const s = [0, 1, 2].map(i => agg(rg.filter(r => r.s === i))); const bi = s.reduce((b, x, i) => x.oee > s[b].oee ? i : b, 0);
    out.push({ sev: 'info', tag: 'Calculated from demo data · selected date range', txt: `The highest production efficiency is recorded during **Shift ${SH[bi]}** (OEE ${f1(s[bi].oee)}%, vs ${s.map((x, i) => i === bi ? null : `Shift ${SH[i]} ${f1(x.oee)}%`).filter(Boolean).join(', ')}).` }); }
  return out;
}
export function weldInsights(Q, S) {
  const { F, fD, agg, windows, inW, fWD } = Q, W = windows(); if (!W.ok) return [];
  const WDY = S.WDY, EVT = S.EVT || [], PROD = S.PROD || [], out = [], tag = 'Calculated from demo data · last 30 days vs previous 30 days to ' + fD(F.to);
  const wc = WDY.filter(w => inW(w.d, W.c)), wp = WDY.filter(w => inW(w.d, W.p));
  const cells = [0, 1, 2, 3].map(c => { const a = wc.filter(w => w.c === c), b = wp.filter(w => w.c === c); const rc = sum(a, 'rej') / (sum(a, 'act') || 1) * 100, rp = sum(b, 'rej') / (sum(b, 'act') || 1) * 100; return { c, rc, rp, ch: pctCh(rc, rp), dc: sum(a, 'devI'), dp: sum(b, 'devI') }; });
  { const b = [...cells].sort((x, y) => y.ch - x.ch)[0]; out.push({ sev: b.ch > 5 ? 'bad' : 'info', tag, txt: `**${MACH[WL0 + b.c].n}** weld rejection ${chWord(b.ch)} in the last 30 days (${b.rp.toFixed(2)}% → ${b.rc.toFixed(2)}%). Current deviation events ${chWord(pctCh(b.dc, b.dp))}.` }); }
  if (EVT.length) { const ri = RIDX.WL['Wire feeding failure']; const st = [0, 1, 2, 3].map(c => { const a = EVT.filter(e => e.m === WL0 + c && e.r === ri && inW(e.d, W.c)), b = EVT.filter(e => e.m === WL0 + c && e.r === ri && inW(e.d, W.p)); const ac = a.length ? sum(a, 'dur') / a.length : 0, bc = b.length ? sum(b, 'dur') / b.length : 0; return { c, n: a.length, np: b.length, ch: pctCh(ac, bc), ac }; }).sort((x, y) => y.n - x.n)[0];
    out.push({ sev: 'warn', tag, txt: `**${MACH[WL0 + st.c].n}** is experiencing the most frequent wire feeding interruptions (${st.n} events vs ${st.np} in the previous 30 days). Average downtime per event ${chWord(st.ch)} to ${f1(st.ac)} min.` });
    const rt = RIDX.WL['Contact tip replacement']; const hrs = (w0, w1) => sum(WDY.filter(w => w.d >= w0 && w.d <= w1), 'opt'); const n = (w0, w1) => EVT.filter(e => e.r === rt && e.m >= WL0 && e.d >= w0 && e.d <= w1).length;
    const p0 = Math.max(0, F.to - 119), p1 = F.to - 30; const ip = hrs(p0, p1) / (n(p0, p1) || 1), ic = hrs(W.c[0], W.c[1]) / (n(W.c[0], W.c[1]) || 1);
    out.push({ sev: ic < ip * .85 ? 'warn' : 'info', tag: 'Calculated from demo data · last 30 days vs previous 90 days', txt: `Contact tip replacement frequency has changed from every ${f1(ip)} robot operating hours to every ${f1(ic)} operating hours (per cell, all welding cells).` }); }
  if (PROD.length) { const r = PROD.filter(x => x.m >= WL0 && x.d >= F.from && x.d <= F.to); const s = [0, 1, 2].map(i => agg(r.filter(x => x.s === i)).rejp);
    out.push({ sev: s[2] > s[0] * 1.1 ? 'warn' : 'info', tag: 'Calculated from demo data · selected date range', txt: `Weld rejection is ${s[2] > s[0] ? 'higher' : 'lower'} during **Shift C** (${s[2].toFixed(2)}%) compared with Shift A (${s[0].toFixed(2)}%); Shift B is ${s[1].toFixed(2)}%.` }); }
  { const r = fWD({ machine: '' }); const per = [0, 1, 2, 3].map(c => { const a = r.filter(w => w.c === c); return { c, v: sum(a, 'kg') / (sum(a, 'act') || 1) }; }).sort((x, y) => y.v - x.v);
    out.push({ sev: 'info', tag: 'Calculated from demo data · selected date range', txt: `**${MACH[WL0 + per[0].c].n}** has the highest wire consumption per component (${per[0].v.toFixed(2)} kg vs ${per[3].v.toFixed(2)} kg at ${MACH[WL0 + per[3].c].n}).` }); }
  { const r = fWD({ machine: '' }).filter(w => w.act > 2); const rr = pearson(r.map(w => w.Vsd), r.map(w => w.rej / w.act * 100));
    out.push({ sev: 'info', tag: 'Correlation only, not a proven cause · daily values, selected date range', txt: `A ${Math.abs(rr) > .5 ? 'strong' : Math.abs(rr) > .3 ? 'moderate' : 'weak'} positive correlation (r = ${rr.toFixed(2)}) is observed between daily welding voltage variability and weld rejection rate across ${r.length} cell-days.` }); }
  return out;
}
export const fAck = s => s >= 60 ? (s / 60).toFixed(1) + ' min' : Math.round(s) + ' s';
export function alarmInsights(Q, S) {
  const { F, fD, windows, inW, fA, machinesInScope } = Q, W = windows(); if (!W.ok) return { list: [], rank: [] };
  const sc = fA({ from: 0, to: Q.END }); const cur = sc.filter(a => inW(a.d, W.c)), prv = sc.filter(a => inW(a.d, W.p)); const out = [], tag = 'Calculated from demo alarm log · last 30 days vs previous 30 days to ' + fD(F.to);
  const ms = machinesInScope(); const live = F.to === Q.END;
  const rank = ms.map(m => { const c = cur.filter(a => a.m === m.i), p = prv.filter(a => a.m === m.i); const g = groupBy(c, a => a.txt); let top = ['—', 0]; g.forEach((v, k) => { if (v.length > top[1]) top = [k, v.length]; }); const crit = c.filter(a => a.sev === 'Critical').length, act = live ? sc.filter(a => a.m === m.i && a.act).length : 0, ch = pctCh(c.length, p.length);
    return { m, n: c.length, p: p.length, ch, crit, act, top, score: crit * 3 + Math.max(0, ch) / 4 + act * 15 + c.length / 25 }; }).sort((x, y) => y.score - x.score);
  if (live) { const ac = sc.filter(a => a.act).sort((x, y) => SEV.indexOf(x.sev) - SEV.indexOf(y.sev)); if (ac.length) out.push({ sev: ac.some(a => a.sev === 'Critical') ? 'bad' : 'warn', tag: 'Active at snapshot · ' + fDT(S.meta.snapT), txt: `**${ac.length} active alarm${ac.length > 1 ? 's' : ''}** need attention now: ` + ac.map(a => `${MACH[a.m].n} – ${a.txt} (${a.sev.toLowerCase()}, open ${fDur(a.dur)}${a.ack ? '' : ', unacknowledged'})`).join('; ') + '.' }); }
  const up = rank.filter(r => r.p >= 20).sort((x, y) => y.ch - x.ch)[0];
  if (up) out.push({ sev: up.ch > 15 ? 'bad' : 'warn', tag, txt: `**${up.m.n}** alarms ${chWord(up.ch)} (${up.p} → ${up.n}) in the last 30 days. Most frequent: ${up.top[0]} (${up.top[1]} times).` });
  { const w7 = sc.filter(a => a.d > F.to - 7 && a.d <= F.to && a.c >= 0); const g = groupBy(w7, a => a.m + '|' + a.txt); let b = null; g.forEach((v, k) => { if (!b || v.length > b[1]) b = [k, v.length]; });
    if (b) { const [mi, t] = b[0].split('|'); out.push({ sev: 'warn', tag: 'Calculated from demo alarm log · last 7 days', txt: `Recurring alarm: “${t}” was raised ${b[1]} times on **${MACH[+mi].n}** in the last 7 days. Review the alarm threshold or the underlying cause.` }); } }
  { const r = fA().filter(a => a.sev === 'Critical' || a.sev === 'Major'); const plant = r.length ? sum(r, 'ack') / r.length : 0; const pm = ms.map(m => { const x = r.filter(a => a.m === m.i); return { m, v: x.length >= 10 ? sum(x, 'ack') / x.length : 0 }; }).sort((x, y) => y.v - x.v)[0];
    if (pm && pm.v) out.push({ sev: pm.v > plant * 1.15 ? 'warn' : 'info', tag: 'Calculated from demo alarm log · selected date range', txt: `Slowest response: critical and major alarms on **${pm.m.n}** take ${fAck(pm.v)} on average to acknowledge, against ${fAck(plant)} across the selection.` }); }
  { const g = groupBy(fA(), a => a.m * 1e6 + a.d * 24 + a.h); let b = null; g.forEach((v, k) => { if (!b || v.length > b[1].length) b = [k, v]; });
    if (b && b[1].length >= 8) { const a = b[1][0]; const top = [...groupBy(b[1], x => x.txt).entries()].sort((x, y) => y[1].length - x[1].length)[0][0]; out.push({ sev: 'warn', tag: 'Calculated from demo alarm log · selected date range', txt: `Alarm flood: ${b[1].length} alarms within one hour on **${MACH[a.m].n}** on ${fD(a.d)}, ${pad(a.h)}:00–${pad((a.h + 1) % 24)}:00. Mostly “${top}”.` }); } }
  { const r = fA(); const pm = ms.map(m => { const x = r.filter(a => a.m === m.i); return { m, v: x.length ? x.filter(a => a.stop).length / x.length * 100 : 0 }; }).sort((x, y) => y.v - x.v)[0];
    if (pm) out.push({ sev: 'info', tag: 'Calculated from demo alarm log · selected date range', txt: `**${pm.m.n}** has the highest share of alarms that ended in a machine stop (${pm.v.toFixed(1)}%).` }); }
  return { list: out, rank };
}

export { sum, groupBy, pearson, pctCh, chWord, fN, f1, pad, SH, SHS, dateOf, fDT, fDur, fCT, shiftOf, AREAS, AN, MACH, MI, WL0, PRD, OPS, OPA, RS, RIDX, DEF, SEV, LINEN };

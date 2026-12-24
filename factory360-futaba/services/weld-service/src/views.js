// weld-service view models: robotic welding parameters, consumables, downtime, quality and the executive weld box.
import { createQuery, B, tile, dch, pill, bar, line, pareto, scatter, COL, sum, groupBy, pearson, pctCh, chWord, fN, f1, pad, SH, fDT, fDur, MACH, MI, WL0, OPS, RS, weldInsights } from '@f360/shared/calc';
import { WNOM, WLIM, WLEN, WCAT } from '@f360/shared';

const spark = (v, c) => ({ v: v.map(x => isFinite(x) ? +(+x).toFixed(3) : null), c });
export function makeViews(S) {
  const cellsSel = F => F.machine && MI[F.machine]?.a === 'WL' ? [MI[F.machine].i - WL0] : [0, 1, 2, 3];
  const wm = w => { const arc = sum(w, 'arc'), opt = sum(w, 'opt'), act = sum(w, 'act'), dev = sum(w, x => x.devI + x.devV + x.devW); return { eff: opt ? arc / opt * 100 : 0, wt: act ? arc * 60 / act : 0, dev, dev100: act ? dev / act * 100 : 0 }; };

  function execBox(F) {
    const Q = createQuery(S, F), C = Q.cmpR(), wOK = !F.area || F.area === 'WL';
    if (!wOK) return { title: 'Welding analytics', color: '#a78bfa', note: '', tiles: [], insight: 'No welding cells in the current filter selection.' };
    const wf = { area: 'WL' }; if (F.machine && MI[F.machine]?.a !== 'WL') wf.machine = '__none__'; if (F.line && !F.line.startsWith('WL')) wf.line = '__none__';
    const wcell = F.machine && MI[F.machine]?.a === 'WL' ? F.machine : '';
    const wdA = Q.fWD({ machine: wcell }), wdC = Q.fWD({ machine: wcell, from: C.c[0], to: C.c[1] }), wdP = Q.fWD({ machine: wcell, from: C.p[0], to: C.p[1] });
    const wrA = Q.agg(Q.fP(wf)), wrC = Q.agg(Q.fP({ ...wf, from: C.c[0], to: C.c[1] })), wrP = Q.agg(Q.fP({ ...wf, from: C.p[0], to: C.p[1] }));
    const WA = wm(wdA), WC = wm(wdC), WP = wm(wdP), WB = Q.buckets(wdA, w => w.d).map(wm), WRB = Q.buckets(Q.fP(wf), r => r.d).map(Q.agg);
    let wcm = null; if (!wcell) [0, 1, 2, 3].forEach(c => { const id = MACH[WL0 + c].id, cr = Q.agg(Q.fP({ area: 'WL', machine: id, from: C.c[0], to: C.c[1] })), pr = Q.agg(Q.fP({ area: 'WL', machine: id, from: C.p[0], to: C.p[1] })), d = cr.rejp - pr.rejp; if (!wcm || d > wcm.d) wcm = { n: MACH[WL0 + c].n, d }; });
    return { title: 'Welding analytics', color: '#a78bfa', note: wcell ? MI[wcell].n : '4 robotic cells', tiles: [
      tile('Welding efficiency', f1(WA.eff) + '%', 'arc-on ÷ robot operating', dch(WC.eff, WP.eff, { pp: 1 }), '', spark(WB.map(x => x.eff), '#a78bfa'), true),
      tile('Avg welding time', f1(WA.wt) + ' min', 'arc time per unit', dch(WC.wt, WP.wt, { neutral: 1 }), '', spark(WB.map(x => x.wt), '#8e9ab0')),
      tile('Welding defect rate', wrA.rejp.toFixed(2) + '%', '', dch(wrC.rejp, wrP.rejp, { pp: 1, inv: 1 }), '', spark(WRB.map(x => x.n ? x.rejp : NaN), '#ef4444')),
      tile('Process parameter deviation', fN(WA.dev), WA.dev100.toFixed(2) + ' per 100 welds', dch(WC.dev, WP.dev, { inv: 1 }), '', spark(WB.map(x => x.dev), '#f59e0b'))],
      insight: `Welding efficiency **${f1(WC.eff)}%** (${WC.eff - WP.eff >= 0 ? '+' : ''}${(WC.eff - WP.eff).toFixed(1)} pp); defect rate ${wrC.rejp.toFixed(2)}% (${wrC.rejp - wrP.rejp >= 0 ? '+' : ''}${(wrC.rejp - wrP.rejp).toFixed(2)} pp); parameter deviations ${chWord(pctCh(WC.dev, WP.dev))} in the ${C.lab}.${wcm && wcm.d > 0 ? ` Watch **${wcm.n}**: defect rate +${wcm.d.toFixed(2)} pp.` : ''}` };
  }

  function overview(F) {
    const Q = createQuery(S, F), wd = Q.fWD(), cs = cellsSel(F), arc = sum(wd, 'arc'), opt = sum(wd, 'opt'), act = sum(wd, 'act'), rej = sum(wd, 'rej'), kg = sum(wd, 'kg'), avg = k => sum(wd, w => w[k] * w.act) / (act || 1);
    const sl = { run: ['Running', 'ok'], idle: ['Idle', 'wa'], warn: ['Running with warning', 'wa'], down: ['Breakdown', 'no'], off: ['Offline', 'na'] };
    const cards = cs.map(c => { const m = MACH[WL0 + c], x = wd.filter(w => w.c === c), xa = sum(x, 'act') || 1, st = S.status[m.i] || 'off';
      const le = S.EVT.filter(e => e.m === m.i && RS.WL[e.r][4] === 'Breakdown').pop(), tc = Q.fE ? S.EVT.filter(e => e.m === m.i && e.d >= F.from && e.d <= F.to && RS.WL[e.r][0] === 'Torch collision').length : 0;
      return B.card(m.n, B.kv([['Robot operating status', pill(sl[st][0], sl[st][1])], ['Robot cycle count', fN(xa)], ['Robot utilisation', f1(sum(x, 'opt') / (sum(x, 'pt') || 1) * 100) + '%'], ['Robot travel speed', f1(sum(x, w => w.ts * w.act) / xa) + ' mm/s'], ['Robot servo load', f1(sum(x, w => w.servo * w.act) / xa) + '%'], ['Robot alarm status', le ? `${RS.WL[le.r][0]} · ${S.cal.fD(le.d)}` : 'None'], ['Torch collision events', tc], ['Welding program', 'WP-' + pad(110 + c * 7, 3)], ['Wire feed speed', (sum(x, w => w.W * w.act) / xa).toFixed(2) + ' m/min'], ['Gas flow', f1(sum(x, w => w.gas * w.act) / xa) + ' L/min'], ['Torch temperature', f1(sum(x, w => w.tt * w.act) / xa) + ' °C']].map(([l, v]) => ({ l, v })))); });
    const mo = Q.months(), L = mo.map(m => Q.ML[m]), ds = k => cs.map((c, i) => ({ label: MACH[WL0 + c].id, data: Q.byMonth(wd.filter(w => w.c === c)).map(x => +sum(x, k).toFixed(0)), color: COL[i] }));
    return { blocks: [
      B.kpis([B.kpi('Arc-ON time', fN(arc) + ' h'), B.kpi('Arc-OFF time', fN(opt - arc) + ' h', 'robot operating, no arc'), B.kpi('Avg welding current', f1(avg('I')) + ' A'), B.kpi('Avg welding voltage', f1(avg('V')) + ' V'), B.kpi('Avg welding power', (avg('I') * avg('V') / 1000).toFixed(2) + ' kW'), B.kpi('Energy consumption', fN(sum(wd, 'kwh')) + ' kWh'), B.kpi('Wire consumed', fN(kg) + ' kg'), B.kpi('Wire per unit', (kg / (act || 1)).toFixed(2) + ' kg'), B.kpi('Weld rejection', (rej / (act || 1) * 100).toFixed(2) + '%', '', rej / (act || 1) > .02 ? 'bad' : ''), B.kpi('Parameter deviation events', fN(sum(wd, w => w.devI + w.devV + w.devW)), 'current, voltage, wire feed', 'warn'), B.kpi('Robot utilisation', f1(opt / (sum(wd, 'pt') || 1) * 100) + '%'), B.kpi('Robot cycle count', fN(act))]),
      B.grid('2', cards),
      B.grid('2', [B.card('AI welding insights', B.insights(weldInsights(Q, S)), { hint: 'Correlations are labelled as correlations, not causes' }), B.card('Arc-ON vs arc-OFF by cell', B.chart(bar(cs.map(c => MACH[WL0 + c].id), [{ label: 'Arc-ON h', data: cs.map(c => +sum(wd.filter(w => w.c === c), 'arc').toFixed(0)), color: '#3d8bfd' }, { label: 'Arc-OFF h', data: cs.map(c => +(sum(wd.filter(w => w.c === c), 'opt') - sum(wd.filter(w => w.c === c), 'arc')).toFixed(0)), color: '#64748b' }], { stack: 1 }), 300))]),
      B.grid('2', [B.card('Energy consumption by month', B.chart(bar(L, ds('kwh'), { stack: 1, yt: 'kWh' }))), B.card('Weld cycles by month', B.chart(bar(L, ds('act'), { stack: 1 })))]),
    ] };
  }
  function params(F, cellId) {
    const Q = createQuery(S, F), cs = cellsSel(F); let id = cellId && cs.includes(MI[cellId]?.i - WL0) ? cellId : MACH[WL0 + (cs.includes(1) ? 1 : cs[0])].id; const c = MI[id].i - WL0, wd = Q.fWD({ machine: id });
    const lim = k => [WNOM[k][c] * (1 - WLIM[k]), WNOM[k][c] * (1 + WLIM[k])], out = k => w => w[k] < lim(k)[0] || w[k] > lim(k)[1];
    const devs = wd.filter(w => out('I')(w) || out('V')(w) || out('W')(w)).sort((x, y) => y.d - x.d), L = wd.map(w => Q.fD(w.d).slice(0, 6));
    const tr = (k, col) => { const [lo, hi] = lim(k); return line(L, [{ label: 'Daily mean', data: wd.map(w => +w[k].toFixed(2)), color: col, width: 1.5, flag: wd.map(w => out(k)(w) ? 1 : 0) }, { label: 'Upper limit', data: wd.map(() => +hi.toFixed(2)), color: '#ef4444', dash: 1, noPts: 1, width: 1 }, { label: 'Nominal', data: wd.map(() => WNOM[k][c]), color: '#8e9ab0', dash: 2, noPts: 1, width: 1 }, { label: 'Lower limit', data: wd.map(() => +lo.toFixed(2)), color: '#ef4444', dash: 1, noPts: 1, width: 1 }]); };
    const all = Q.fWD(), pts = all.filter(w => cs.includes(w.c) && w.act > 2);
    const st = (k, u, dec = 1) => { const v = all.filter(w => cs.includes(w.c)).map(w => w[k]); if (!v.length) return ['—', '—', '—', '—']; const m = sum(v, x => x) / v.length, sd = Math.sqrt(sum(v, x => (x - m) ** 2) / v.length); return [m.toFixed(dec) + ' ' + u, sd.toFixed(dec + 1), Math.min(...v).toFixed(dec), Math.max(...v).toFixed(dec)]; };
    const prm = [['Welding current', 'I', 'A'], ['Welding voltage', 'V', 'V'], ['Wire feed speed', 'W', 'm/min', 2], ['Robot travel speed', 'ts', 'mm/s'], ['Gas flow rate', 'gas', 'L/min'], ['Shielding gas pressure', 'gp', 'bar', 2], ['Torch temperature', 'tt', '°C'], ['Weld cycle time', 'ctm', 'min'], ['Robot servo load', 'servo', '%']];
    return { cells: cs.map(x => ({ v: MACH[WL0 + x].id, l: MACH[WL0 + x].n })), cell: id, blocks: [
      B.text(`Configured operating limits for ${MI[id].n}: current ${lim('I').map(v => v.toFixed(0)).join('–')} A · voltage ${lim('V').map(v => v.toFixed(1)).join('–')} V · wire feed ${lim('W').map(v => v.toFixed(2)).join('–')} m/min. Red points are days outside limits.`),
      B.grid('2', [B.card('Welding current trend', B.chart(tr('I', '#3d8bfd')), { hint: 'Daily mean, A' }), B.card('Welding voltage trend', B.chart(tr('V', '#2dd4bf')), { hint: 'Daily mean, V' })]),
      B.grid('2', [B.card('Wire feed speed trend', B.chart(tr('W', '#f59e0b')), { hint: 'Daily mean, m/min' }), B.card('Voltage variability vs weld rejection', B.chart(scatter(pts.map(w => ({ x: +w.Vsd.toFixed(3), y: +(w.rej / w.act * 100).toFixed(2) })), { title: 'Pearson r = ' + pearson(pts.map(w => w.Vsd), pts.map(w => w.rej / w.act)).toFixed(2), xt: 'Voltage std dev (V)', yt: 'Weld rejection %' })), { hint: 'Each point is one cell-day · correlation only' })]),
      B.grid('2', [B.card('Process parameter summary', B.table(['Parameter', 'Mean', 'Std dev', 'Min', 'Max'], [...prm.map(p => ({ cells: [p[0], ...st(p[1], p[2], p[3] || 1)] })), { cells: ['Weld length per unit', cs.map(x => (WLEN[x] / 1000).toFixed(0) + ' m').join(' / '), '—', '—', '—'] }, { cells: ['Welding (arc) duration per unit', cs.map(x => (WLEN[x] / 10.5 / 60).toFixed(0) + ' min').join(' / '), '—', '—', '—'] }], { size: 12 }), { hint: 'Daily values across selected cells' }),
        B.card('Deviation periods', B.table(['Date', 'Current', 'Voltage', 'Wire feed', 'Deviation events', 'Rejection'], devs.map(w => ({ cells: [Q.fD(w.d), out('I')(w) ? { text: w.I.toFixed(1) + ' A', color: '#f87171', bold: 1 } : w.I.toFixed(1) + ' A', out('V')(w) ? { text: w.V.toFixed(2) + ' V', color: '#f87171', bold: 1 } : w.V.toFixed(2) + ' V', out('W')(w) ? { text: w.W.toFixed(2), color: '#f87171', bold: 1 } : w.W.toFixed(2), w.devI + w.devV + w.devW, (w.rej / (w.act || 1) * 100).toFixed(2) + '%'] })), { size: 10, empty: 'No days outside configured limits in this range.' }), { hint: `${devs.length} days outside limits · ${MI[id].n}` })]),
    ] };
  }
  function consumables(F) {
    const Q = createQuery(S, F), cs = cellsSel(F), wd = Q.fWD(), wc = S.WCH.filter(w => w.d >= F.from && w.d <= F.to && cs.includes(w.c) && (!F.operator || OPS[w.op] === F.operator) && Q.okOrd(S.ORD[w.o], F) && (F.shift === '' || String(w.s) === F.shift)).sort((x, y) => y.ts - x.ts);
    const kg = sum(wd, 'kg'), act = sum(wd, 'act'), opt = sum(wd, 'opt'), dtw = sum(wc, w => w.dt || 0), mo = Q.months(), L = mo.map(m => Q.ML[m]);
    const ow = new Map(); S.PROD.forEach(r => { if (r.d >= F.from && r.d <= F.to) { const o = ow.get(r.o) || { kg: 0, act: 0 }; o.act += r.act; o.kg += r.act * [5.2, 4.6, 4.8, 4.4][r.m - WL0]; ow.set(r.o, o); } });
    const orders = [...ow.entries()].filter(([oi]) => Q.okOrd(S.ORD[oi], F)).sort((a, b) => b[0] - a[0]).slice(0, 200);
    return { blocks: [
      B.kpis([B.kpi('Wire changes', fN(wc.length)), B.kpi('Avg time between changes', f1(opt / (wc.length || 1) / cs.length) + ' h', 'robot operating hours per cell'), B.kpi('Wire consumption', fN(kg) + ' kg'), B.kpi('Wire per product', (kg / (act || 1)).toFixed(2) + ' kg'), B.kpi('Downtime from wire replacement', f1(dtw / 60) + ' h', f1(wc.length ? dtw / wc.length : 0) + ' min per change'), B.kpi('Wire type', 'ER70S-6', 'Ø 1.2 mm solid MIG wire')]),
      B.grid('2', [B.card('Wire consumption trend by month', B.chart(bar(L, cs.map((c, i) => ({ label: MACH[WL0 + c].id, data: Q.byMonth(wd.filter(w => w.c === c)).map(x => +sum(x, 'kg').toFixed(0)), color: COL[i] })), { stack: 1, yt: 'kg' })), { hint: 'kg by cell' }),
        B.card('Wire consumption per product', B.chart(bar(cs.map(c => MACH[WL0 + c].id), [{ label: 'kg / unit', data: cs.map(c => { const x = wd.filter(w => w.c === c); return +(sum(x, 'kg') / (sum(x, 'act') || 1)).toFixed(2); }), colors: cs.map((_, i) => COL[i]) }], { min: 4 })), { hint: 'kg per unit, by cell' })]),
      B.grid('2', [B.card('Wire change frequency by month', B.chart(bar(L, cs.map((c, i) => ({ label: MACH[WL0 + c].id, data: Q.byMonth(wc.filter(w => w.c === c)).map(x => x.length), color: COL[i] })), { stack: 1 }))),
        B.card('Wire consumption per production order', B.table(['Order', 'Product', 'Date', 'Wire (kg)', 'Parts welded'], orders.map(([oi, v]) => { const o = S.ORD[oi]; return { link: { modal: 'order', id: oi }, cells: [o?.id || oi, o ? S.products[o.p].c : '—', o ? Q.fD(o.d) : '—', v.kg.toFixed(1), fN(v.act)] }; }), { size: 8 }), { hint: 'Latest 200 orders in range' })]),
      B.card('Welding wire change history', B.table(['Change time', 'Welding cell', 'Wire type', 'Diameter', 'Brand / grade', 'Previous batch', 'New batch', 'Operator', 'Consumption (kg)', 'Change reason', 'Downtime', 'Production order'], wc.map(w => ({ link: { modal: 'order', id: w.o }, cells: [fDT(w.ts), MACH[WL0 + w.c].id, 'Solid MIG wire', '1.2 mm', 'AWS A5.18 ER70S-6 · Supplier A', w.prev, w.next, OPS[w.op], w.kg.toFixed(1), w.reason, (w.dt || 0) + ' min', S.ORD[w.o]?.id || '—'] })), { size: 12, stack: false })),
    ] };
  }
  function downtime(F) {
    const cs = cellsSel(F), Q = createQuery(S, F), ev = S.EVT.filter(e => cs.includes(e.m - WL0) && e.d >= F.from && e.d <= F.to && (F.shift === '' || String(e.s) === F.shift) && (!F.operator || OPS[e.op] === F.operator) && Q.okOrd(S.ORD[e.o], F));
    const g = groupBy(ev, e => WCAT[RS.WL[e.r][0]]), tot = sum(ev, 'dur') || 1, rows = [...g.entries()].map(([k, v]) => ({ k, d: sum(v, 'dur'), n: v.length })).sort((x, y) => y.d - x.d);
    return { blocks: [
      B.kpis([B.kpi('Welding downtime', fN(tot / 60) + ' h'), B.kpi('Events', fN(ev.length)), B.kpi('Top category', rows[0]?.k || '—', rows[0] ? (rows[0].d / tot * 100).toFixed(0) + '% of welding downtime' : '')]),
      B.grid('2', [B.card('Welding downtime Pareto', B.chart(pareto(rows.map(r => r.k), rows.map(r => +(r.d / 60).toFixed(1)), { unit: 'Hours', color: '#a78bfa' }), 320), { hint: 'Hours by welding downtime category' }),
        B.card('Duration, frequency and contribution', B.table(['Category', 'Duration', 'Frequency', 'Avg per event', 'Contribution'], rows.map(r => ({ cells: [r.k, f1(r.d / 60) + ' h', fN(r.n), f1(r.d / r.n) + ' min', { bar: r.d / tot * 100, text: (r.d / tot * 100).toFixed(1) + '%' }] })), { size: 20 }))]),
      B.card('Welding downtime by cell and category', B.chart(bar(cs.map(c => MACH[WL0 + c].id), rows.slice(0, 8).map((r, i) => ({ label: r.k, data: cs.map(c => +(sum(ev.filter(e => e.m === WL0 + c && WCAT[RS.WL[e.r][0]] === r.k), 'dur') / 60).toFixed(1)), color: COL[i] })), { stack: 1, h: 1 }), 300)),
    ] };
  }
  function quality(F, lbRepairs) {
    const cs = cellsSel(F), Q = createQuery(S, F), wd = Q.fWD(), mo = Q.months(), L = mo.map(m => Q.ML[m]), act = sum(wd, 'act'), bm = Q.byMonth(wd);
    const pr = S.PROD.filter(r => cs.includes(r.m - WL0) && r.d >= F.from && r.d <= F.to), rep = lbRepairs || {};
    return { blocks: [
      B.kpis([B.kpi('Current deviation events', fN(sum(wd, 'devI'))), B.kpi('Voltage deviation events', fN(sum(wd, 'devV'))), B.kpi('Wire feed deviation events', fN(sum(wd, 'devW'))), B.kpi('Abnormal arc interruptions', fN(sum(wd, 'arcInt'))), B.kpi('Excessive spatter events', fN(sum(wd, 'spat'))), B.kpi('Weld rejection rate', (sum(wd, 'rej') / (act || 1) * 100).toFixed(2) + '%'), B.kpi('Weld repair frequency', ((rep.total || 0) / (act || 1) * 100).toFixed(2), 'traced repairs per 100 welded units'), B.kpi('Cycle-time deviation', f1(pctCh(sum(wd, w => w.ct * w.act) / (act || 1), sum(cs, c => MACH[WL0 + c].ict) / cs.length)) + '%', 'vs ideal')]),
      B.grid('2', [B.card('Parameter deviation events by month', B.chart(line(L, [{ label: 'Current', data: bm.map(x => sum(x, 'devI')), color: '#3d8bfd' }, { label: 'Voltage', data: bm.map(x => sum(x, 'devV')), color: '#2dd4bf' }, { label: 'Wire feed', data: bm.map(x => sum(x, 'devW')), color: '#f59e0b' }], { zero: 1 }))),
        B.card('Arc interruptions and spatter by month', B.chart(bar(L, [{ label: 'Arc interruptions', data: bm.map(x => sum(x, 'arcInt')), color: '#a78bfa' }, { label: 'Spatter events', data: bm.map(x => sum(x, 'spat')), color: '#ef4444' }])))]),
      B.grid('3', [B.card('Weld rejection rate by cell', B.chart(line(L, cs.map((c, i) => ({ label: MACH[WL0 + c].id, data: Q.byMonth(wd.filter(w => w.c === c)).map(x => +(sum(x, 'rej') / (sum(x, 'act') || 1) * 100).toFixed(2)), color: COL[i] })), { zero: 1, pct: 1 }), 260)),
        B.card('Weld repair frequency by cell', B.chart(bar(cs.map(c => MACH[WL0 + c].id), [{ label: 'Per 100 units', data: cs.map(c => +((rep[MACH[WL0 + c].i] || 0) / (sum(wd.filter(w => w.c === c), 'act') || 1) * 100).toFixed(2)), colors: cs.map((_, i) => COL[i]) }]), 260), { hint: 'Repairs per 100 welded units' }),
        B.card('Shift-wise weld rejection', B.chart(bar(['Shift A', 'Shift B', 'Shift C'], [{ label: 'Rejection %', data: [0, 1, 2].map(s => +Q.agg(pr.filter(r => r.s === s)).rejp.toFixed(2)), colors: ['#3d8bfd', '#2dd4bf', '#ef4444'] }], { pct: 1 }), 260))]),
    ] };
  }
  return { execBox, overview, params, consumables, downtime, quality, insights: F => weldInsights(createQuery(S, F), S) };
}

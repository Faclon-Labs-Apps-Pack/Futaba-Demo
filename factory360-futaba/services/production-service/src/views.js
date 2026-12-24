// View models for production screens (Executive, OEE overview/downtime/performance/alarms).
// Returned as typed "blocks" that the React app renders with shared components.
import { createQuery, B, tile, dch, pill, lvl, oeeCol, oeeTone, heatC, bar, line, pareto, doughnut, COL, SEVC, oeeInsights, alarmInsights, fAck,
  sum, groupBy, pctCh, chWord, fN, f1, pad, SH, SHS, dateOf, fDT, fDur, fCT, AREAS, AN, MACH, MI, WL0, OPS, RS, SEV, LINEN } from '@f360/shared/calc';
import { REM, rCode } from '@f360/shared';

const STL = { run: ['Running', '#22c55e'], idle: ['Idle', '#facc15'], warn: ['Warning', '#f59e0b'], down: ['Breakdown', '#ef4444'], off: ['Offline', '#64748b'] };
const LSER = { 'MM-L1': 1, 'MM-L2': 1, 'PR-L1': 1 }, LORD = { 'PR-L1': ['PR-BP01', 'PR-MP01', 'PR-MP02'] };
const spark = (v, c = '#3d8bfd') => ({ v: v.map(x => isFinite(x) ? +(+x).toFixed(3) : null), c });

export function makeViews(S) {
  const tsOf = e => dateOf(e.d).getTime() + (SHS[e.s] * 60 + e.st) * 6e4;
  const remOf = e => { const c = RS[MACH[e.m].a][e.r][4]; return e.rem || REM[c][e.i % REM[c].length]; };

  function tipOf(m) { const s = S.SNAP[m.i] || { st: 'off', min: 0, why: '' }, at = 'as of ' + fDT(S.meta.snapT), since = fDT(S.meta.snapT - s.min * 6e4);
    if (s.st === 'down') return `${m.n} (${m.id})\nBreakdown · down for ${fDur(s.min)}\nCause: ${s.why}\nSince ${since} · ${at}`;
    if (s.st === 'idle') return `${m.n} (${m.id})\nIdle for ${fDur(s.min)}\nReason: ${s.why}\nSince ${since} · ${at}`;
    if (s.st === 'warn') return `${m.n} (${m.id})\nRunning with warning · active for ${fDur(s.min)}\nAlarm: ${s.why}\nSince ${since} · ${at}`;
    if (s.st === 'off') return `${m.n} (${m.id})\nOffline for ${fDur(s.min)}\nReason: ${s.why}\n${at}`;
    return `${m.n} (${m.id})\nRunning for ${fDur(s.min)} since last stop\n${at}`; }
  function plantMap() {
    const cnt = k => S.SNAP.filter(x => x.st === k).length;
    return { type: 'plantmap', snap: fDT(S.meta.snapT), summary: Object.entries(STL).map(([k, v]) => ({ k, label: v[0], color: v[1], n: cnt(k) })),
      areas: AREAS.map(a => { const ms = MACH.filter(m => m.a === a.id); return { id: a.id, name: a.n, sub: `${ms.filter(m => ['run', 'warn'].includes((S.SNAP[m.i] || {}).st)).length} of ${ms.length} producing`,
        lines: a.lines.map(l => ({ id: l, name: LINEN[l], serial: !!LSER[l], machines: (LORD[l] || MACH.filter(m => m.l === l).map(m => m.id)).map(id => { const m = MI[id], s = S.SNAP[m.i] || { st: 'off', min: 0 }; return { id: m.id, name: m.n, icon: m.id.slice(3, 5), st: s.st, label: STL[s.st][0], color: STL[s.st][1], dur: s.st !== 'run' ? fDur(s.min) : '', tip: tipOf(m) }; }) })) }; }) };
  }

  /* ---------------- Executive ---------------- */
  async function exec(F, fpyByArea) {
    const Q = createQuery(S, F), { fP, fE, agg, cmpR, buckets, byMonth, months, mover, fD } = Q;
    const recs = fP(), a = agg(recs), C = cmpR(), rc = fP({ from: C.c[0], to: C.c[1] }), rp = fP({ from: C.p[0], to: C.p[1] }), ac = agg(rc), ap = agg(rp);
    const X = a, Y = C.same ? a : ac, dl = C.same ? `Δ vs ${C.pl}` : `Δ ${C.lab} vs ${C.pl}`;
    const rwH = g => g.rw * g.ict / 3600, capL = g => (g.pt - g.good * g.ict / 60) / 60;
    const EB = buckets(recs, r => r.d).map(agg), ES = k => EB.map(x => x.n ? k(x) : NaN);
    const mp = mover(rc, rp, g => g.act, 1), mo = mover(rc, rp, g => g.oee), md = mover(rc, rp, g => g.dt / 60, 1);
    const dA = ac.A * 100 - ap.A * 100, dP = ac.P * 100 - ap.P * 100, dQ = ac.Q * 100 - ap.Q * 100, drv = [['availability', dA], ['performance', dP], ['quality', dQ]].sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))[0];
    const sg = v => (v >= 0 ? '+' : '') + v.toFixed(2);
    const boxes = [
      { title: 'Production', color: '#3d8bfd', note: 'units', tiles: [
        tile('Planned', fN(X.plan), '', dch(Y.plan, ap.plan, { neutral: 1 }), '', spark(ES(x => x.plan), '#8e9ab0')),
        tile('Total produced', fN(X.act), '', dch(Y.act, ap.act), '', spark(ES(x => x.act))),
        tile('Actual good', fN(X.good), f1(X.ach) + '% of plan', dch(Y.good, ap.good), '', spark(ES(x => x.good), '#22c55e')),
        tile('Rejection', fN(X.rej), X.rejp.toFixed(2) + '%', dch(Y.rejp, ap.rejp, { pp: 1, inv: 1 }), 'bad', spark(ES(x => x.rejp), '#ef4444')),
        tile('Rework', fN(X.rw), X.rwp.toFixed(2) + '%', dch(Y.rwp, ap.rwp, { pp: 1, inv: 1 }), 'warn', spark(ES(x => x.rwp), '#f59e0b'))],
        insight: `**${fN(ac.act)}** units in the ${C.lab}, ${chWord(pctCh(ac.act, ap.act))} vs the ${C.pl}; achievement ${f1(ac.ach)}%. Rejection ${ac.rejp.toFixed(2)}% (${sg(ac.rejp - ap.rejp)} pp) and rework ${ac.rwp.toFixed(2)}% (${sg(ac.rwp - ap.rwp)} pp).${mp ? ` Biggest swing: **${mp.n}** output ${chWord(mp.d)}.` : ''}` },
      { title: 'Productivity', color: '#22c55e', note: 'OEE = A × P × Q', cols: 2, tiles: [
        tile('Overall OEE', f1(X.oee) + '%', '', dch(Y.oee, ap.oee, { pp: 1 }), oeeTone(X.oee), spark(ES(x => x.oee), lvl('oee', X.oee).c), true),
        tile('Availability', f1(X.A * 100) + '%', '', dch(Y.A * 100, ap.A * 100, { pp: 1 }), '', spark(ES(x => x.A * 100), lvl('A', X.A * 100).c)),
        tile('Performance', f1(X.P * 100) + '%', '', dch(Y.P * 100, ap.P * 100, { pp: 1 }), '', spark(ES(x => x.P * 100), lvl('P', X.P * 100).c)),
        tile('Quality', f1(X.Q * 100) + '%', '', dch(Y.Q * 100, ap.Q * 100, { pp: 1 }), '', spark(ES(x => x.Q * 100), lvl('Q', X.Q * 100).c))],
        insight: `OEE **${f1(ac.oee)}%** in the ${C.lab}, ${ac.oee - ap.oee >= 0 ? 'up' : 'down'} ${Math.abs(ac.oee - ap.oee).toFixed(1)} pp vs the ${C.pl}. Main driver: ${drv[0]} (${drv[1] >= 0 ? '+' : ''}${drv[1].toFixed(1)} pp).${mo ? ` **${mo.n}** moved most (${mo.d >= 0 ? '+' : ''}${mo.d.toFixed(1)} pp).` : ''}` },
      { title: 'Capacity loss', color: '#f59e0b', note: 'hours', tiles: [
        tile('Total downtime', fN(X.dt / 60) + ' h', fN(X.pdt / 60) + ' h planned', dch(Y.dt, ap.dt, { inv: 1 }), '', spark(ES(x => x.dt / 60), '#ef4444'), true),
        tile('Rework downtime', f1(rwH(X)) + ' h', 'machine time on rework', dch(rwH(Y), rwH(ap), { inv: 1 }), '', spark(ES(rwH), '#f59e0b')),
        tile('Rework %', X.rwp.toFixed(2) + '%', '', dch(Y.rwp, ap.rwp, { pp: 1, inv: 1 }), '', spark(ES(x => x.rwp), '#f59e0b')),
        tile('Total capacity lost', fN(capL(X)) + ' h', 'planned time not making good parts', dch(capL(Y), capL(ap), { inv: 1 }), '', spark(ES(capL), '#a78bfa'))],
        insight: `Downtime **${fN(ac.dt / 60)} h** in the ${C.lab}, ${chWord(pctCh(ac.dt, ap.dt))}; rework time ${f1(rwH(ac))} h (${chWord(pctCh(rwH(ac), rwH(ap)))}).${md ? ` **${md.n}** downtime ${chWord(md.d)}.` : ''}` }];
    const at = AREAS.map(ar => ({ ar, g: agg(recs.filter(r => MACH[r.m].a === ar.id)) }));
    const mo2 = months(), bm = byMonth(recs).map(agg), L = mo2.map(m => Q.ML[m]), ev = fE({ reason: '' });
    const pm = {}; ev.forEach(e => { const n = RS[MACH[e.m].a][e.r][0]; pm[n] = (pm[n] || 0) + e.dur; }); const top = Object.entries(pm).sort((x, y) => y[1] - x[1]).slice(0, 10);
    const mm = Q.machinesInScope().map(m => ({ m, g: agg(recs.filter(r => r.m === m.i)) }));
    const fpy = AREAS.map(ar => fpyByArea?.[ar.id] ?? null);
    return {
      range: { from: F.from, to: F.to, label: `${fD(F.from)} – ${fD(F.to)} · ${dl}` },
      boxes, plantmap: plantMap(),
      blocks: [
        B.card('Area-wise performance', B.table(['Area', 'Production', 'Good', 'OEE', 'Rejection', 'Rework', 'Downtime'], at.map(x => ({ link: { set: { area: x.ar.id, line: '', machine: '' }, nav: '/oee/overview' }, cells: [{ text: x.ar.n, bold: 1 }, fN(x.g.act), fN(x.g.good), { text: f1(x.g.oee) + '%', color: oeeCol(x.g.oee) }, `${fN(x.g.rej)} · ${x.g.rejp.toFixed(2)}%`, `${fN(x.g.rw)} · ${x.g.rwp.toFixed(2)}%`, fN(x.g.dt / 60) + ' h'] })), { stack: false }), { hint: 'Click an area to open its OEE dashboard' }),
        B.grid('2', [B.card('Monthly production trend', B.chart(bar(L, [{ label: 'Actual', data: bm.map(x => x.act), color: '#3d8bfd' }, { type: 'line', label: 'Planned', data: bm.map(x => x.plan), color: '#8e9ab0', dash: 1 }])), { hint: `${mo2.length} months · actual vs planned` }),
          B.card('OEE trend', B.chart(line(L, [{ label: 'OEE', data: bm.map(x => x.oee), color: '#3d8bfd', width: 3 }, { label: 'Availability', data: bm.map(x => x.A * 100), color: '#2dd4bf' }, { label: 'Performance', data: bm.map(x => x.P * 100), color: '#f59e0b' }, { label: 'Quality', data: bm.map(x => x.Q * 100), color: '#22c55e' }], { pct: 1 })), { hint: 'Monthly OEE with availability, performance and quality' })]),
        B.grid('2', [B.card('Area-wise OEE comparison', B.chart(bar(at.map(x => x.ar.n), [{ label: 'OEE %', data: at.map(x => +x.g.oee.toFixed(2)), colors: at.map(x => oeeCol(x.g.oee)) }], { pct: 1, click: { set: 'area', values: at.map(x => x.ar.id), nav: '/oee/overview' } })), { hint: 'Click a bar to drill into the area' }),
          B.card('Rejection trend by month', B.chart(line(L, [{ label: 'Rejection %', data: bm.map(x => x.rejp), color: '#ef4444', fill: 1 }], { zero: 1, pct: 1 })))]),
        B.grid('2', [B.card('Downtime Pareto · top 10 reasons', B.chart(pareto(top.map(x => x[0]), top.map(x => +(x[1] / 60).toFixed(1)), { unit: 'Hours', click: { set: 'reason', values: top.map(x => x[0]), nav: '/oee/downtime' } }), 300), { hint: 'Hours, with cumulative share' }),
          B.card('Machine-wise performance comparison', B.chart(bar(mm.map(x => x.m.id), [{ label: 'OEE %', data: mm.map(x => +x.g.oee.toFixed(2)), colors: mm.map(x => oeeCol(x.g.oee)) }], { pct: 1, click: { set: 'machine', values: mm.map(x => x.m.id), nav: '/oee/downtime' } }), 300), { hint: 'OEE by machine · click to drill down' })]),
        B.grid('2', [B.card('Area-wise quality performance', B.chart(bar(at.map(x => x.ar.n), [{ label: 'Quality % (production)', data: at.map(x => +(x.g.Q * 100).toFixed(2)), color: '#22c55e' }, ...(fpyByArea ? [{ label: 'First-pass yield % (inspection)', data: fpy, color: '#2dd4bf' }] : [])], { min: 90 }))),
          B.card('Rework trend', B.chart(bar(L, [{ label: 'Rework qty', data: bm.map(x => x.rw), color: '#f59e0b' }, { type: 'line', label: 'Rework %', data: bm.map(x => +x.rwp.toFixed(3)), color: '#e7ecf4', yAxisID: 'y1' }], { y1: 'Rework %' })))]),
      ],
    };
  }

  /* ---------------- KPIs (used by quality / rework pages) ---------------- */
  function kpis(F) { const Q = createQuery(S, F), a = Q.agg(Q.fP()); const bm = Q.byMonth(Q.fP()).map(Q.agg); return { ...a, monthly: { labels: Q.months().map(m => Q.ML[m]), rejp: bm.map(x => x.rejp), rwp: bm.map(x => x.rwp), rw: bm.map(x => x.rw) } }; }

  /* ---------------- OEE overview ---------------- */
  function oeeOverview(F, openArea) {
    const Q = createQuery(S, F), { fP, agg, cmpR, buckets, byMonth, months } = Q;
    const recs = fP(), a = agg(recs), C = cmpR(), ap = agg(fP({ from: C.p[0], to: C.p[1] })), ac = agg(fP({ from: C.c[0], to: C.c[1] }));
    const Bk = buckets(recs, r => r.d).map(agg), Sx = k => Bk.map(x => x.n ? k(x) : NaN), dl = C.same ? `vs ${C.pl}` : `${C.lab} vs ${C.pl}`;
    const cmp = (c, p, o) => dch(C.same ? c : o.cur, p, o), L0 = lvl('oee', a.oee);
    const hero = { type: 'oeehero', dl, oee: +a.oee.toFixed(2), level: L0, delta: cmp(a.oee, ap.oee, { pp: 1, cur: ac.oee }), spark: spark(Sx(x => x.oee), L0.c),
      apq: [['A', 'Availability', a.A * 100, ap.A * 100, ac.A * 100, 'Operating ÷ planned time', x => x.A * 100], ['P', 'Performance', a.P * 100, ap.P * 100, ac.P * 100, 'Ideal ÷ actual cycle time', x => x.P * 100], ['Q', 'Quality', a.Q * 100, ap.Q * 100, ac.Q * 100, 'Good ÷ total produced', x => x.Q * 100]]
        .map(([k, n, v, p, c, sub, fn]) => { const Lv = lvl(k, v); return { k, n, v: +v.toFixed(2), level: Lv, delta: dch(C.same ? v : c, p, { pp: 1 }), sub, spark: spark(Sx(fn), Lv.c) }; }),
      detail: [
        tile('Planned production', fN(a.plan), 'units', cmp(a.plan, ap.plan, { neutral: 1, cur: ac.plan }), '', spark(Sx(x => x.plan), '#8e9ab0')),
        tile('Actual production', fN(a.act), f1(a.ach) + '% of plan', cmp(a.act, ap.act, { cur: ac.act }), '', spark(Sx(x => x.act))),
        tile('Good production', fN(a.good), 'units', cmp(a.good, ap.good, { cur: ac.good }), '', spark(Sx(x => x.good), '#22c55e')),
        tile('Rejected', fN(a.rej), a.rejp.toFixed(2) + '%', cmp(a.rejp, ap.rejp, { pp: 1, inv: 1, cur: ac.rejp }), 'bad', spark(Sx(x => x.rejp), '#ef4444')),
        tile('Rework', fN(a.rw), a.rwp.toFixed(2) + '%', cmp(a.rwp, ap.rwp, { pp: 1, inv: 1, cur: ac.rwp }), 'warn', spark(Sx(x => x.rwp), '#f59e0b')),
        tile('Ideal cycle time', fCT(a.ict), 'per unit, weighted', null, '', spark(Sx(x => x.ict / 60), '#8e9ab0')),
        tile('Actual cycle time', fCT(a.ct), f1(pctCh(a.ct, a.ict)) + '% above ideal', cmp(a.ct, ap.ct, { inv: 1, cur: ac.ct }), '', spark(Sx(x => x.ct / 60), '#a78bfa')),
        tile('Planned production time', fN(a.pt / 60) + ' h', '', null, '', spark(Sx(x => x.pt / 60), '#8e9ab0')),
        tile('Operating time', fN(a.opt / 60) + ' h', f1(a.A * 100) + '% of planned', cmp(a.opt, ap.opt, { cur: ac.opt }), '', spark(Sx(x => x.opt / 60), '#2dd4bf')),
        tile('Downtime', fN(a.dt / 60) + ' h', fN(a.pdt / 60) + ' h planned', cmp(a.dt, ap.dt, { inv: 1, cur: ac.dt }), '', spark(Sx(x => x.dt / 60), '#ef4444'))] };
    const ars = AREAS.filter(ar => !F.area || ar.id === F.area); const oa = F.area || openArea || '';
    const areaCards = { type: 'areacards', open: oa, items: ars.map(ar => { const rr = recs.filter(r => MACH[r.m].a === ar.id), g = agg(rr), Lv = lvl('oee', g.oee), bb = buckets(rr, r => r.d, 14).map(agg);
      return { id: ar.id, name: ar.n, oee: +g.oee.toFixed(2), level: Lv, sub: `${fN(g.act)} units · ${fN(g.dt / 60)} h down`, apq: [['A', g.A * 100], ['P', g.P * 100], ['Q', g.Q * 100]].map(([k, v]) => ({ k, v: +v.toFixed(2), c: lvl(k, v).c })), spark: spark(bb.map(x => x.n ? x.oee : NaN), Lv.c) }; }), detail: null };
    if (oa && AN[oa]) { const ar = AN[oa], rows = [];
      ar.lines.filter(l => !F.line || l === F.line).forEach(l => { const rl = recs.filter(r => MACH[r.m].l === l), gl = agg(rl);
        rows.push({ cls: 'lv0', cells: [`Line ${l} · ${LINEN[l]}`, { text: f1(gl.oee) + '%', color: lvl('oee', gl.oee).c, bold: 1 }, f1(gl.A * 100) + '%', f1(gl.P * 100) + '%', f1(gl.Q * 100) + '%', fN(gl.act), fN(gl.dt / 60) + ' h', { spark: spark(buckets(rl, r => r.d, 14).map(agg).map(x => x.n ? x.oee : NaN), '#3d8bfd') }] });
        MACH.filter(m => m.l === l && (!F.machine || m.id === F.machine)).forEach(m => { const rm = recs.filter(r => r.m === m.i), gm = agg(rm), Lm = lvl('oee', gm.oee);
          rows.push({ cls: 'lv1', link: { set: { area: m.a, machine: m.id }, nav: '/oee/downtime' }, cells: [{ text: m.n, sub: m.id }, { text: f1(gm.oee) + '%', color: Lm.c, bold: 1 }, { text: f1(gm.A * 100) + '%', color: lvl('A', gm.A * 100).c }, { text: f1(gm.P * 100) + '%', color: lvl('P', gm.P * 100).c }, { text: f1(gm.Q * 100) + '%', color: lvl('Q', gm.Q * 100).c }, fN(gm.act), fN(gm.dt / 60) + ' h', { spark: spark(buckets(rm, r => r.d, 14).map(agg).map(x => x.n ? x.oee : NaN), Lm.c) }] }); }); });
      areaCards.detail = { title: `${ar.n} · lines and machines`, table: B.table(['Line / machine', 'OEE', 'Availability', 'Performance', 'Quality', 'Production', 'Downtime', 'OEE trend'], rows, { size: 30, stack: false }) }; }
    const mo = months(), bm = byMonth(recs).map(agg), ms = Q.machinesInScope(), g = groupBy(recs, r => r.m * 100 + Q.DI[r.d].mk);
    const heat = { type: 'heatmap', cols: mo.map(m => Q.ML[m]), rows: ms.map(m => ({ label: m.n, cells: mo.map(mk => { const x = g.get(m.i * 100 + mk); if (!x) return { t: '–', bg: '#1a2232' }; const o = agg(x).oee; return { t: o.toFixed(0), bg: heatC(o, 60, 88), title: `${m.n} ${Q.ML[mk]}: ${f1(o)}%` }; }) })), legend: [[heatC(60, 60, 88), '≤60%'], [heatC(74, 60, 88), '74%'], [heatC(88, 60, 88), '≥88%']] };
    const pt = a.pt || 1, perfL = a.opt - a.ictw / 60, qL = a.rej * a.ict / 60;
    return { blocks: [hero, areaCards,
      B.grid('2', [B.card('OEE trend', B.chart(line(mo.map(m => Q.ML[m]), [{ label: 'OEE', data: bm.map(x => x.oee), color: '#3d8bfd', width: 3, fill: 1 }, { label: 'Availability', data: bm.map(x => x.A * 100), color: '#2dd4bf' }, { label: 'Performance', data: bm.map(x => x.P * 100), color: '#f59e0b' }, { label: 'Quality', data: bm.map(x => x.Q * 100), color: '#22c55e' }], { pct: 1 })), { hint: 'Monthly, current selection' }),
        B.card('OEE loss breakdown', B.chart(doughnut(['Effective (OEE)', 'Planned downtime', 'Unplanned downtime', 'Performance loss', 'Quality loss'], [(pt - a.dt - perfL - qL) / 60, a.pdt / 60, (a.dt - a.pdt) / 60, perfL / 60, qL / 60].map(v => +v.toFixed(0)), ['#3d8bfd', '#64748b', '#ef4444', '#f59e0b', '#a78bfa'])), { hint: 'Where planned time goes' })]),
      B.card('Machine OEE heatmap', heat, { hint: 'Monthly OEE % by machine' })] };
  }

  /* ---------------- Downtime ---------------- */
  function oeeDown(F) {
    const Q = createQuery(S, F), { fP, fE, agg, byMonth, months, machinesInScope } = Q;
    const recs = fP(), ev = fE(), evAll = fE({ reason: '' }), a = agg(recs);
    const cat = e => RS[MACH[e.m].a][e.r][4], isB = e => cat(e) === 'Breakdown', isP = e => cat(e) === 'Planned';
    const bd = evAll.filter(isB), tot = sum(evAll, 'dur'), pl = sum(evAll.filter(isP), 'dur');
    const mttr = bd.length ? sum(bd, 'dur') / bd.length : 0, mtbf = bd.length ? a.opt / 60 / bd.length : 0;
    const ms = machinesInScope(), pm = {}; evAll.forEach(e => { const n = RS[MACH[e.m].a][e.r][0]; pm[n] = (pm[n] || 0) + e.dur; }); const top = Object.entries(pm).sort((x, y) => y[1] - x[1]).slice(0, 12);
    const md = ms.map(m => { const x = evAll.filter(e => e.m === m.i); const p = sum(x.filter(isP), 'dur'); return [p / 60, (sum(x, 'dur') - p) / 60]; });
    const ar = AREAS.filter(x => !F.area || x.id === F.area), mo = months(), bm = byMonth(evAll);
    const sh = ms.map(m => ({ m, v: sum(evAll.filter(e => e.m === m.i), 'dur') })).sort((x, y) => y.v - x.v);
    const evs = [...ev].sort((x, y) => y.d - x.d || y.s - x.s || y.st - x.st);
    const lim = evs.slice(0, 1500);
    return { blocks: [
      B.kpis([B.kpi('Total downtime', fN(tot / 60) + ' h', fN(evAll.length) + ' events'), B.kpi('Planned downtime', fN(pl / 60) + ' h', (pl / (tot || 1) * 100).toFixed(0) + '% of total'), B.kpi('Unplanned downtime', fN((tot - pl) / 60) + ' h', '', 'warn'), B.kpi('Breakdowns', fN(bd.length), 'failure events', 'bad'), B.kpi('MTTR', f1(mttr) + ' min', 'mean time to repair'), B.kpi('MTBF', f1(mtbf) + ' h', 'mean operating time between failures'), ...(F.reason ? [B.kpi('Selected reason', F.reason, fN(sum(ev, 'dur') / 60) + ' h · ' + ev.length + ' events', 'warn')] : [])]),
      B.grid('2', [B.card('Downtime Pareto by reason', B.chart(pareto(top.map(x => x[0]), top.map(x => +(x[1] / 60).toFixed(1)), { unit: 'Hours', click: { set: 'reason', values: top.map(x => x[0]) } }), 300), { hint: 'Click a bar to see individual events' }),
        B.card('Machine-wise downtime', B.chart(bar(ms.map(m => m.id), [{ label: 'Planned', data: md.map(x => +x[0].toFixed(1)), color: '#64748b' }, { label: 'Unplanned', data: md.map(x => +x[1].toFixed(1)), color: '#ef4444' }], { stack: 1, yt: 'Hours', click: { set: 'machine', values: ms.map(m => m.id) } }), 300), { hint: 'Hours · click a machine to drill down' })]),
      B.grid('3', [B.card('Area-wise downtime', B.chart(bar(ar.map(x => x.n), [{ label: 'Hours', data: ar.map(x => +(sum(evAll.filter(e => MACH[e.m].a === x.id), 'dur') / 60).toFixed(1)), colors: ar.map(x => x.c) }], { click: { set: 'area', values: ar.map(x => x.id) } }), 240), { hint: 'Click to drill down' }),
        B.card('Planned vs unplanned', B.chart(doughnut(['Planned', 'Unplanned'], [+(pl / 60).toFixed(0), +((tot - pl) / 60).toFixed(0)], ['#64748b', '#ef4444']), 240)),
        B.card('Breakdown frequency', B.chart(bar(ms.map(m => m.id), [{ label: 'Breakdowns', data: ms.map(m => bd.filter(e => e.m === m.i).length), color: '#ef4444' }], { h: 1 }), 240), { hint: 'Failure events by machine' })]),
      B.grid('2', [B.card('Monthly downtime trend', B.chart(line(mo.map(m => Q.ML[m]), [{ label: 'Planned h', data: bm.map(x => +(sum(x.filter(isP), 'dur') / 60).toFixed(1)), color: '#8e9ab0' }, { label: 'Unplanned h', data: bm.map(x => +(sum(x.filter(e => !isP(e)), 'dur') / 60).toFixed(1)), color: '#ef4444' }], { zero: 1 }))),
        B.card('Downtime contribution by machine', B.chart(bar(sh.map(x => x.m.id), [{ label: '% of downtime', data: sh.map(x => +(x.v / (tot || 1) * 100).toFixed(1)), color: '#3d8bfd' }], { h: 1, click: { set: 'machine', values: sh.map(x => x.m.id) } })), { hint: '% of selected downtime' })]),
      B.card('MTTR and MTBF by machine', B.table(['Machine', 'Downtime', 'Breakdowns', 'MTTR', 'MTBF'], ms.map(m => { const b = bd.filter(e => e.m === m.i), op = sum(recs.filter(r => r.m === m.i), 'opt') / 60; return { link: { set: { area: m.a, machine: m.id } }, cells: [m.n, fN(sum(evAll.filter(e => e.m === m.i), 'dur') / 60) + ' h', b.length, f1(b.length ? sum(b, 'dur') / b.length : 0) + ' min', f1(b.length ? op / b.length : 0) + ' h'] }; }), { size: 17 })),
      B.card(`Downtime events${F.reason ? ' · ' + F.reason : ''}`, B.table(['Machine', 'Start', 'End', 'Duration', 'Category', 'Code', 'Reason', 'Shift', 'Order', 'Operator', 'Remarks'], lim.map(e => { const m = MACH[e.m], r = RS[m.a][e.r], t0 = tsOf(e); return { link: { modal: 'order', id: e.o }, cells: [m.id, fDT(t0), fDT(t0 + e.dur * 6e4), e.dur + ' min', r[4], rCode(m.a, e.r), r[0], SH[e.s], S.orderRef(e.o)?.id || '—', OPS[e.op], remOf(e)] }; }), { size: 15, stack: false, total: evs.length }), { hint: evs.length > lim.length ? `Latest ${fN(lim.length)} of ${fN(evs.length)} events · narrow the filters to see older ones · click an event to open its production order` : 'Click an event to open its production order', actions: F.reason ? [{ label: 'Clear reason', set: { reason: '' } }] : [] }),
    ] };
  }

  /* ---------------- Performance ---------------- */
  function oeePerf(F) {
    const Q = createQuery(S, F), { fP, agg, machinesInScope } = Q, recs = fP(), ms = machinesInScope(), per = ms.map(m => ({ m, g: agg(recs.filter(r => r.m === m.i)) })), a = agg(recs);
    const slowL = a.opt - a.ictw / 60 - a.ms * 1.3, L = per.map(x => x.m.id);
    const prof = [.118, .132, .136, .13, .098, .128, .134, .124], hr = Array(24).fill(0); recs.forEach(r => prof.forEach((p, i) => hr[(SHS[r.s] + i) % 24] += r.act * p));
    const sg = [0, 1, 2].map(s => agg(recs.filter(r => r.s === s)));
    const cm = F.machine ? MI[F.machine] : (per.slice().sort((x, y) => pctCh(y.g.ct, y.g.ict) - pctCh(x.g.ct, x.g.ict))[0]?.m || MACH[6]);
    const gd = groupBy(recs.filter(r => r.m === cm.i), r => r.d), ds = [...gd.keys()].sort((x, y) => x - y);
    return { blocks: [
      B.kpis([B.kpi('Performance', f1(a.P * 100) + '%'), B.kpi('Target achievement', f1(a.ach) + '%'), B.kpi('Avg cycle-time deviation', f1(pctCh(a.ct, a.ict)) + '%', 'actual vs ideal'), B.kpi('Loss from slow cycles', fN(slowL / 60) + ' h'), B.kpi('Micro-stoppages', fN(a.ms), f1(a.ms / (a.opt / 60 || 1) * 10) + ' per 10 operating h')]),
      B.grid('2', [B.card('Actual vs ideal cycle time', B.chart(bar(L, [{ label: 'Ideal', data: per.map(x => +(x.m.ict / 60).toFixed(1)), color: '#64748b' }, { label: 'Actual', data: per.map(x => +(x.g.ct / 60).toFixed(1)), color: '#3d8bfd' }], { yt: 'min' }), 280), { hint: 'Minutes per unit' }),
        B.card('Machine-wise cycle time deviation', B.chart(bar(L, [{ label: 'Deviation %', data: per.map(x => +pctCh(x.g.ct, x.g.ict).toFixed(1)), colors: per.map(x => pctCh(x.g.ct, x.g.ict) > 15 ? '#ef4444' : '#f59e0b') }], { pct: 1, click: { set: 'machine', values: L, nav: '/oee/downtime' } }), 280), { hint: '% above ideal cycle time' })]),
      B.grid('3', [B.card('Production target achievement', B.chart(bar(L, [{ label: 'Achievement %', data: per.map(x => +x.g.ach.toFixed(1)), colors: per.map(x => x.g.ach >= 95 ? '#22c55e' : x.g.ach >= 85 ? '#f59e0b' : '#ef4444') }], { pct: 1, h: 1 }), 260), { hint: 'Actual ÷ planned' }),
        B.card('Hourly production', B.chart(bar(hr.map((_, i) => pad(i) + ':00'), [{ label: 'Units', data: hr.map(Math.round), colors: hr.map((_, i) => i >= 6 && i < 14 ? '#3d8bfd' : i >= 14 && i < 22 ? '#2dd4bf' : '#a78bfa') }]), 260), { hint: 'Derived hourly profile from shift records' }),
        B.card('Shift-wise production', B.chart(bar(['Shift A', 'Shift B', 'Shift C'], [{ label: 'Production', data: sg.map(x => x.act), color: '#3d8bfd' }, { type: 'line', label: 'OEE %', data: sg.map(x => +x.oee.toFixed(2)), color: '#f59e0b', yAxisID: 'y1' }], { y1: 'OEE %' }), 260))]),
      B.grid('3', [B.card('Product-wise production', B.chart(bar(S.products.map(p => p.c), [{ label: 'Units', data: S.products.map((p, i) => sum(recs.filter(r => S.orderRef(r.o)?.p === i), 'act')), colors: COL }]), 260), { hint: 'Units processed, all stages' }),
        B.card('Performance loss by machine', B.chart(bar(L, [{ label: 'Slow cycles', data: per.map(x => +((x.g.opt - x.g.ictw / 60 - x.g.ms * 1.3) / 60).toFixed(1)), color: '#f59e0b' }, { label: 'Micro-stops', data: per.map(x => +(x.g.ms * 1.3 / 60).toFixed(1)), color: '#a78bfa' }], { stack: 1, yt: 'h' }), 260), { hint: 'Hours lost to slow cycles and micro-stops' }),
        B.card('Micro-stoppage frequency', B.chart(bar(L, [{ label: 'Per 10 op. h', data: per.map(x => +(x.g.ms / (x.g.opt / 60 || 1) * 10).toFixed(1)), color: '#2dd4bf' }]), 260), { hint: 'Stops < 5 min per 10 operating hours' })]),
      B.card(`Daily cycle-time trend · ${cm.n}`, B.chart(line(ds.map(d => Q.fD(d).slice(0, 6)), [{ label: 'Actual cycle time (min)', data: ds.map(d => +(agg(gd.get(d)).ct / 60).toFixed(2)), color: '#3d8bfd' }, { label: 'Ideal (min)', data: ds.map(() => +(cm.ict / 60).toFixed(1)), color: '#8e9ab0', dash: 1, noPts: 1 }])), { hint: F.machine ? '' : 'Showing the machine with the highest deviation. Pick a machine in filters to change.' }),
    ] };
  }

  /* ---------------- Alarms ---------------- */
  function oeeAlarms(F) {
    const Q = createQuery(S, F), { fA, months, byMonth, machinesInScope } = Q, al = fA(), n = al.length, by = k => al.filter(a => a.sev === k).length;
    const act = F.to === Q.END ? fA({ from: 0, to: Q.END }).filter(a => a.act) : [];
    const md = Math.max(1, new Set(al.map(a => a.m * 1e4 + a.d)).size), ackd = al.filter(a => a.ack), ins = alarmInsights(Q, S);
    const hc = SEV.map(() => Array(24).fill(0)); al.forEach(a => hc[SEV.indexOf(a.sev)][a.h]++);
    const bins = [[0, 1, '≤1'], [1, 5, '1–5'], [5, 15, '5–15'], [15, 30, '15–30'], [30, 60, '30–60'], [60, 1e9, '>60']];
    const ms = machinesInScope(), g = groupBy(al, a => a.txt), top = [...g.entries()].map(([k, v]) => [k, v.length]).sort((x, y) => y[1] - x[1]).slice(0, 10);
    let trend; if ((F.to - F.from) <= 92) { const days = []; for (let d = F.from; d <= F.to; d++) days.push(d); const gd = groupBy(al, a => a.d); trend = bar(days.map(d => Q.fD(d).slice(0, 6)), SEV.map(sv => ({ label: sv, data: days.map(d => (gd.get(d) || []).filter(a => a.sev === sv).length), color: SEVC[sv] })), { stack: 1 }); }
    else { const mo = months(), bm = byMonth(al); trend = bar(mo.map(m => Q.ML[m]), SEV.map(sv => ({ label: sv, data: bm.map(x => x.filter(a => a.sev === sv).length), color: SEVC[sv] })), { stack: 1 }); }
    const sevTone = s => s === 'Critical' ? 'no' : s === 'Major' ? 'wa' : s === 'Minor' ? 'bl' : 'na';
    const log = [...al].sort((x, y) => y.ts - x.ts).slice(0, 1500);
    return { blocks: [
      B.kpis([B.kpi('Total alarms', fN(n), f1(n / md) + ' per machine-day'), B.kpi('Critical', fN(by('Critical')), '', 'bad'), B.kpi('Major', fN(by('Major')), '', 'warn'), B.kpi('Minor', fN(by('Minor'))), B.kpi('Warning', fN(by('Warning'))), B.kpi('Active now', act.length, act.filter(a => !a.ack).length + ' unacknowledged', act.length ? 'bad' : 'good'), B.kpi('Avg time to acknowledge', fAck(ackd.length ? sum(ackd, 'ack') / ackd.length : 0)), B.kpi('Avg alarm duration', f1(n ? sum(al, 'dur') / n : 0) + ' min'), B.kpi('Alarms causing a stop', (n ? al.filter(a => a.stop).length / n * 100 : 0).toFixed(1) + '%', 'linked to breakdown events')]),
      B.grid('2', [B.card('Needs attention', B.insights(ins.list), { hint: 'Calculated from the alarm log. Alarms are machine/PLC events counted separately from downtime: most alarms do not stop the machine.' }),
        B.card('Attention ranking', B.table(['Machine', 'Alarms (30 d)', 'Change', 'Critical', 'Active'], ins.rank.slice(0, 8).map((r, i) => ({ link: { set: { area: r.m.a, machine: r.m.id } }, cells: [{ text: r.m.n, bold: 1, sub: 'Most frequent: ' + r.top[0], pill: i < 3 ? 'Attention' : null, tone: 'no' }, fN(r.n), { text: (r.ch >= 0 ? '+' : '') + r.ch.toFixed(0) + '%', color: r.ch > 10 ? '#f87171' : r.ch < -10 ? '#4ade80' : null }, r.crit, r.act || '—'] })), { size: 8, stack: false }), { hint: 'Score weighs critical alarms, growth, active alarms and volume · click to filter' })]),
      B.grid('2', [B.card('Alarm histogram by hour of day', B.chart(bar(hc[0].map((_, i) => pad(i)), SEV.map((sv, k) => ({ label: sv, data: hc[k], color: SEVC[sv] })), { stack: 1 }), 280), { hint: 'Count of alarms raised in each hour, by severity' }),
        B.card('Alarm duration histogram', B.chart(bar(bins.map(b => b[2] + ' min'), [{ label: 'Alarms', data: bins.map(b => al.filter(a => b[0] === 0 ? a.dur <= 1 : a.dur > b[0] && a.dur <= b[1]).length), color: '#3d8bfd' }]), 280), { hint: 'How long alarms stayed active' })]),
      B.grid('2', [B.card('Alarms by machine', B.chart(bar(ms.map(m => m.id), SEV.map(sv => ({ label: sv, data: ms.map(m => al.filter(a => a.m === m.i && a.sev === sv).length), color: SEVC[sv] })), { stack: 1, click: { set: 'machine', values: ms.map(m => m.id) } }), 300), { hint: 'By severity · click a machine to filter' }),
        B.card('Top 10 alarms', B.chart(pareto(top.map(x => x[0]), top.map(x => x[1]), { unit: 'Alarms', color: '#f59e0b' }), 300), { hint: 'Pareto by count' })]),
      B.grid('21', [B.card('Alarm trend', B.chart(trend, 260), { hint: (F.to - F.from) <= 92 ? 'Daily' : 'Monthly' }), B.card('Severity mix', B.chart(doughnut(SEV, SEV.map(by), SEV.map(s => SEVC[s])), 260))]),
      ...(act.length ? [B.card('Active alarms', B.table(['Raised', 'Machine', 'Code', 'Alarm', 'Severity', 'Open for', 'Acknowledged'], act.map(a => ({ cells: [fDT(a.ts), MACH[a.m].n, a.code, a.txt, pill(a.sev, sevTone(a.sev)), fDur(a.dur), a.ack ? 'Yes' : pill('No', 'no')] })), { size: 10 }), { hint: 'At snapshot ' + fDT(S.meta.snapT) })] : []),
      B.card('Alarm log', B.table(['Raised', 'Machine', 'Code', 'Alarm', 'Severity', 'Acknowledged after', 'Cleared', 'Duration', 'Caused stop'], log.map(a => ({ cells: [fDT(a.ts), MACH[a.m].id, a.code, a.txt, pill(a.sev, sevTone(a.sev)), a.ack ? fAck(a.ack) : '—', a.act ? pill('Active', 'no') : fDT(a.ts + a.dur * 6e4), a.dur + ' min', a.stop ? 'Yes' : 'No'] })), { size: 15, stack: false, total: al.length }), { hint: al.length > log.length ? `Latest ${fN(log.length)} of ${fN(al.length)} alarms` : 'Machine alarm events only' }),
    ] };
  }

  /* ---------------- order detail (production part) ---------------- */
  function orderProduction(oi) {
    const pr = S.PROD.filter(r => r.o === oi), ev = S.EVT.filter(e => e.o === oi);
    return { records: pr.map(r => { const g = createQuery(S, { from: 0, to: S.cal.END }).agg([r]); return [S.cal.fD(r.d), SH[r.s], MACH[r.m].id, OPS[r.op], r.plan, r.act, r.good, r.rej, r.rw, r.dt + ' min', f1(g.oee) + '%']; }),
      events: ev.map(e => { const m = MACH[e.m]; return [m.id, fDT(tsOf(e)), e.dur + ' min', RS[m.a][e.r][0], RS[m.a][e.r][4], OPS[e.op]]; }) };
  }

  return { exec, kpis, oeeOverview, oeeDown, oeePerf, oeeAlarms, orderProduction, plantMap, insights: F => { const Q = createQuery(S, F); return oeeInsights(Q, S); }, alarmInsights: F => alarmInsights(createQuery(S, F), S).list };
}

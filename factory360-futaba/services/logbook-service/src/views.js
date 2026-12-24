// logbook-service view models: entry lists, sessions, rework board, traceability, reports.
import { createQuery, B, pill, resPill, stPill, bar, pareto, sum, groupBy, fN, f1, pad, SH, fDT, fDur, shiftOf, AREAS, AN, MACH, OPS, OPA, LINEN } from '@f360/shared/calc';
import { PRD, RWR, RWA, lbSpec, lbFmt, lbOk, lbLim, lbStagesCfg, lbProducts, lbOpen } from '@f360/shared';

const SN = ['Initial inspection', 'In-process inspection', 'Dimensional inspection', 'Functional inspection', 'Final quality inspection'];
export function lbStats(LR, xs) { const ids = new Set(xs.map(x => x.id)), rw = LR.filter(r => ids.has(r.qi)), fin = xs.filter(x => ['Passed – closed', 'Final PASS', 'Scrapped'].includes(x.status));
  const fpy = fin.length ? fin.filter(x => x.status !== 'Scrapped' && x.stages.every(s => s.att.length === 1 && s.att[0].pass)).length / fin.length * 100 : 0; const withRw = new Set(rw.map(r => r.qi)).size, done = rw.filter(r => r.dur);
  return { rw, fin, fpy, withRw, done, hrs: sum(done, 'dur') / 60, avg: done.length ? sum(done, 'dur') / done.length : 0, rwp: xs.length ? withRw / xs.length * 100 : 0, rep: withRw ? new Set(rw.filter(r => r.cycle > 1).map(r => r.qi + '|' + r.stage)).size / withRw * 100 : 0 }; }

export function makeViews(S, cache) {
  const row = x => ({ link: { nav: `/logbook/session/${x.id}` }, cells: [{ text: x.id, bold: 1 }, x.pid, x.pc, MACH[x.m].n, x.op, fDT(x.ts), `${x.stages.filter(s => s.st === 'pass').length} / ${x.stages.length}`, stPill(x.status)] });
  const COLS = ['Entry', 'Product ID', 'Product', 'Machine', 'Operator', 'Started', 'Stages passed', 'Status'];
  function home() { const open = S.LB.filter(x => lbOpen.includes(x.status)).sort((a, b) => b.ts - a.ts), recent = S.LB.filter(x => !lbOpen.includes(x.status)).sort((a, b) => (b.closed || b.ts) - (a.closed || a.ts)).slice(0, 40), day = S.meta.snapD;
    return { kpis: [B.kpi('Open entries', open.length), B.kpi('In rework', open.filter(x => ['Rework', 'Awaiting reinspection'].includes(x.status)).length, '', 'warn'), B.kpi('On hold', open.filter(x => x.status === 'On hold').length, 'awaiting quality review', 'warn'), B.kpi('Entries on ' + S.cal.fD(day).slice(0, 6), S.LB.filter(x => x.d === day).length), B.kpi('Closed – passed', S.LB.filter(x => x.status === 'Passed – closed').length, 'last 90 days', 'good')],
      open: B.table(COLS, open.map(row), { size: 10, empty: 'No open entries. Use Start Quality Entry.' }), recent: B.table(COLS, recent.map(row), { size: 8 }) }; }
  function startOptions(mid, pc) {
    const m = MACH.find(x => x.id === mid) || MACH[0], ps = lbProducts(m); const code = ps.some(p => p.c === pc) ? pc : ps[0]?.c || '';
    const pi = PRD.findIndex(p => p.c === code), lastO = [...(S.ORDL || [])].reverse().find(o => o.p === pi), nb = lastO ? lastO.batch : 'LOT-' + code, used = S.LB.filter(x => x.pid.startsWith(nb)).length, sug = `${nb}-S${pad(used + 1, 3)}`;
    const existing = [...new Set(S.LB.filter(x => x.pc === code).sort((a, b) => b.ts - a.ts).map(x => x.pid))].slice(0, 15);
    const stages = code ? lbStagesCfg(m, code, cache.lbLimits?.[m.id + '|' + code]) : [];
    return { operators: OPS, machines: AREAS.map(a => ({ area: a.n, items: MACH.filter(x => x.a === a.id).map(x => ({ v: x.id, l: `${x.n} (${x.id})` })) })), machine: m.id, machineName: m.n, areaName: AN[m.a].n, products: ps.map(p => ({ v: p.c, l: `${p.c} · ${p.n}` })), product: code, suggestion: sug, existing,
      stages: stages.map(s => ({ n: s.n, ps: s.ps.map(p => ({ ...p, spec: lbSpec(p) })) })) };
  }
  function sessionView(x, user) {
    const m = MACH[x.m], p = PRD.find(z => z.c === x.pc), S0 = x.stages[x.cur];
    const rw = S0 ? S.LR.filter(z => z.qi === x.id && z.stage === x.cur).pop() : null;
    const att = x.stages.map((s, i) => s.att.map((a, j) => ({ s, i, a, j }))).flat().reverse();
    return { session: x, machine: `${m.n} (${m.id})`, product: `${p.c} · ${p.n}`, canReview: user?.role !== 'operator', currentRework: rw ? { id: rw.id, cycle: rw.cycle, status: rw.status, action: rw.action } : null,
      cycles: S0 ? S.LR.filter(z => z.qi === x.id && z.stage === x.cur).length : 0,
      record: att.length ? B.table(['Stage', 'Type', 'Time', 'By', 'Result', 'Out of limit'], att.map(o => ({ cells: [`${o.i + 1} · ${o.s.n}`, o.a.re ? { tag: 'REINSPECTION', tone: 'rw' } : { tag: 'INSPECTION', tone: 'qi' }, fDT(o.a.ts), o.a.by, o.a.pass ? pill('PASS', 'ok') : pill('FAIL', 'no'), o.s.ps.map((pp, k) => o.a.ok[k] === false ? `${pp.n}: ${lbFmt(pp, o.a.vals[k])} (spec ${lbSpec(pp)})` : null).filter(Boolean).join('\n') || '—'] })), { size: 10, stack: false }) : null,
      timeline: [...x.hist].sort((a, b) => a.ts - b.ts).map(e => ({ k: e.k, t: e.t, ts: fDT(e.ts) })) };
  }
  function reworkBoard(sel) {
    const open = S.LR.filter(r => ['Awaiting assignment', 'Assigned', 'In progress', 'Completed'].includes(r.status)).sort((a, b) => b.ts - a.ts), hold = S.LB.filter(x => x.status === 'On hold').sort((a, b) => b.ts - a.ts), closed = S.LR.filter(r => r.status.startsWith('Reinspected')).sort((a, b) => b.reTs - a.reTs).slice(0, 6);
    const it = z => ({ id: z.id, pid: z.pid, sub: `${MACH[z.m].id} · Stage ${z.stage + 1} ${z.sn} · cycle ${z.cycle}`, status: z.status });
    const r = S.LR.find(z => z.id === sel) || open[0] || closed[0]; let detail = null;
    if (r) { const x = S.LB.find(z => z.id === r.qi), m = MACH[x.m], prev = S.LR.filter(z => z.qi === r.qi && z.stage === r.stage && z.id !== r.id);
      detail = { ...r, machine: m.n, area: m.a, product: r.pc, initiated: fDT(r.ts), asTsF: r.asTs ? fDT(r.asTs) : '', stF: r.st ? fDT(r.st) : '', enF: r.en ? fDT(r.en) : '', durF: r.dur ? fDur(r.dur) : '', reTsF: r.reTs ? fDT(r.reTs) : '',
        reasons: RWR[m.a], suggested: S.lbx.lbReasonFor(r), operators: [...OPA[m.a].map(i => OPS[i]), ...OPS.filter((o, i) => !OPA[m.a].includes(i))], actionHint: RWA[m.a][0],
        failed: r.fp.map(f => ({ n: f.n, val: f.att ? f.val : f.val + ' ' + f.u, spec: f.spec, lo: f.att ? '—' : lbLim(f.lo), hi: f.att ? '—' : lbLim(f.hi) })),
        previous: prev.map(z => ({ id: z.id, cycle: z.cycle, reason: z.reason, op: z.op, dur: z.dur ? fDur(z.dur) : '—', action: z.action || '—', res: z.reRes })) }; }
    return { open: open.map(it), hold: hold.map(x => ({ id: x.id, pid: x.pid, sub: `${MACH[x.m].id} · Stage ${x.cur + 1} ${x.stages[x.cur].n} · held ${fDT(x.hold.ts)}` })), closed: closed.map(it), sel: detail };
  }
  function trace(q) {
    const all = [...new Set(S.LB.map(x => x.pid))]; let pid = (q || '').trim().toUpperCase();
    if (!pid) { const c = S.LR.filter(r => r.cycle > 1).pop() || S.LR[S.LR.length - 1]; pid = c ? c.pid : all[0]; }
    const xs = S.LB.filter(x => x.pid === pid), sugg = pid.length >= 3 ? all.filter(p => p.includes(pid)).slice(-12).reverse() : [];
    const repeat = [...new Set(S.LR.filter(r => r.cycle > 1).map(r => r.pid))].slice(-8);
    if (!xs.length) return { pid, suggestions: sugg, repeat, found: false };
    const ev = xs.flatMap(x => x.hist.map(e => ({ ...e, x: x.id }))).sort((a, b) => a.ts - b.ts), rws = S.LR.filter(r => r.pid === pid);
    const att = xs.flatMap(x => x.stages.flatMap((s, i) => s.att.map(a => ({ x, s, i, a })))).sort((a, b) => a.a.ts - b.a.ts);
    return { pid, suggestions: sugg, repeat, found: true, product: `${xs[0].pc} · ${PRD.find(p => p.c === xs[0].pc).n}`, entries: xs.map(x => ({ id: x.id, machine: MACH[x.m].n, op: x.op, status: x.status, stages: x.stages.map((s, i) => ({ n: s.n, st: s.st, ts: s.ts ? fDT(s.ts) : '' })) })),
      timeline: ev.map(e => ({ k: e.k, t: e.t, ts: `${fDT(e.ts)} · ${e.x}` })),
      rework: B.table(['Rework', 'Stage', 'Failed parameter', 'Actual', 'Spec', 'Reason', 'Operator', 'Start', 'Completed', 'Duration', 'Corrective action', 'Reinspection'], rws.map(r => ({ link: { nav: `/logbook/rework/${r.id}` }, cells: [r.id, `${r.stage + 1} · ${r.sn}`, r.fp.map(f => f.n).join(', '), r.fp.map(f => f.att ? f.val : f.val + ' ' + f.u).join(', '), r.fp.map(f => f.spec).join(', '), r.reason || '—', r.op || '—', r.st ? fDT(r.st) : '—', r.en ? fDT(r.en) : '—', r.dur ? fDur(r.dur) : '—', r.action || '—', r.reRes ? resPill(r.reRes) : stPill(r.status)] })), { size: 10, stack: false, empty: 'No rework for this product.' }),
      measurements: B.table(['Time', 'Entry', 'Stage', 'Type', 'By', 'Result', 'Values'], att.map(o => ({ cells: [fDT(o.a.ts), o.x.id, `${o.i + 1} · ${o.s.n}`, o.a.re ? { tag: 'REINSPECTION', tone: 'rw' } : { tag: 'INSPECTION', tone: 'qi' }, o.a.by, o.a.pass ? pill('PASS', 'ok') : pill('FAIL', 'no'), o.s.ps.map((p, k) => `${o.a.ok[k] === false ? '✕ ' : ''}${p.n}: ${lbFmt(p, o.a.vals[k])}`).join('\n')] })), { size: 12, stack: false }) };
  }
  function reports(F) {
    const Q = createQuery(S, F), xs = Q.fLB(), st = lbStats(S.LR, xs), rw = st.rw, ms = Q.machinesInScope();
    const ops = [...new Set([...xs.map(x => x.op), ...rw.map(r => r.op).filter(Boolean)])];
    const orow = ops.map(o => { const a = xs.filter(x => x.op === o), at = a.flatMap(x => x.stages.flatMap(s => s.att)), rr = rw.filter(r => r.op === o && r.dur); return { o, n: a.length, at: at.length, f: at.filter(z => !z.pass).length, rw: rr.length, h: sum(rr, 'dur') / 60, avg: rr.length ? sum(rr, 'dur') / rr.length : 0 }; }).sort((a, b) => b.n - a.n);
    const rep = [...groupBy(rw, r => r.qi + '|' + r.stage).values()].filter(v => v.length > 1).map(v => { const x = S.LB.find(z => z.id === v[0].qi); return { link: { nav: `/logbook/trace?pid=${encodeURIComponent(x.pid)}` }, cells: [x.pid, x.pc, MACH[x.m].id, `${v[0].stage + 1} · ${v[0].sn}`, v.length, [...new Set(v.map(r => r.reason).filter(Boolean))].join(', ') || '—', stPill(x.status)] }; });
    const g = groupBy(rw.filter(r => r.reason), r => r.reason), top = [...g.entries()].map(([k, v]) => [k, v.length]).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const sa = SN.map(n => { const a = xs.flatMap(x => x.stages.filter(s => s.n === n && s.att.length).map(s => s.att[0])); return a.length ? +(a.filter(z => !z.pass).length / a.length * 100).toFixed(2) : 0; });
    const dev = new Map(); xs.forEach(x => x.stages.forEach(s => s.att.forEach(a => s.ps.forEach((p, i) => { if (a.ok[i] !== false) return; const o = dev.get(p.n) || { n: 0 }; o.n++; dev.set(p.n, o); }))));
    const dv = [...dev.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 12);
    const days = [...new Set(xs.map(x => x.d))].sort((a, b) => a - b), gd = groupBy(xs, x => x.d);
    return { blocks: [
      B.kpis([B.kpi('Quality entries', fN(xs.length), fN(sum(xs, x => x.stages.reduce((a, s) => a + s.att.length, 0))) + ' stage inspections'), B.kpi('First pass yield', f1(st.fpy) + '%', 'completed entries, no failure', st.fpy >= 90 ? 'good' : 'warn'), B.kpi('Rework %', f1(st.rwp) + '%', st.withRw + ' products reworked'), B.kpi('Total rework hours', f1(st.hrs) + ' h'), B.kpi('Average rework duration', fDur(st.avg)), B.kpi('Repeat failure', f1(st.rep) + '%', 'reworked stages needing another cycle', 'warn'), B.kpi('On hold', xs.filter(x => x.status === 'On hold').length), B.kpi('Scrapped', xs.filter(x => x.status === 'Scrapped').length, '', 'bad')]),
      B.grid('2', [B.card('Top rejection reasons', B.chart(pareto(top.map(x => x[0]), top.map(x => x[1]), { unit: 'Rework records', color: '#fb923c' }), 300), { hint: 'Pareto of rework reasons' }), B.card('Stage-wise failure analysis', B.chart(bar(SN.map(n => n.replace(' inspection', '')), [{ label: 'Failure %', data: sa, color: '#ef4444' }], { pct: 1 }), 300), { hint: 'Failure rate of stage inspections (first attempt)' })]),
      B.grid('2', [B.card('Machine-wise rejection and rework', B.chart(bar(ms.map(m => m.id), [{ label: 'Failed stage inspections', data: ms.map(m => xs.filter(x => x.m === m.i).reduce((a, x) => a + x.stages.reduce((b, s) => b + s.att.filter(z => !z.pass).length, 0), 0)), color: '#ef4444' }, { label: 'Rework records', data: ms.map(m => rw.filter(r => r.m === m.i).length), color: '#fb923c' }]), 300)),
        B.card('Parameter-wise deviation', B.chart(bar(dv.map(d => d[0]), [{ label: 'Out-of-limit count', data: dv.map(d => d[1].n), color: '#a78bfa' }], { h: 1 }), 300), { hint: 'Out-of-limit occurrences by parameter' })]),
      B.grid('21', [B.card('Daily entries and first pass yield', B.chart(bar(days.map(d => S.cal.fD(d).slice(0, 6)), [{ label: 'Entries', data: days.map(d => gd.get(d).length), color: '#3d8bfd' }, { type: 'line', label: 'FPY %', data: days.map(d => +lbStats(S.LR, gd.get(d)).fpy.toFixed(1)), color: '#22c55e', yAxisID: 'y1', noPts: 1 }], { y1: 'FPY %' }), 260)),
        B.card('Rework hours by machine', B.chart(bar(ms.map(m => m.id), [{ label: 'Rework hours', data: ms.map(m => +(sum(rw.filter(r => r.m === m.i && r.dur), 'dur') / 60).toFixed(1)), color: '#fb923c' }], { h: 1 }), 260))]),
      B.card('Operator-wise inspection and rework performance', B.table(['Operator', 'Quality entries', 'Stage inspections', 'Failures found', 'Rework jobs done', 'Rework hours', 'Avg rework time'], orow.map(r => ({ cells: [r.o, r.n, r.at, r.f, r.rw, f1(r.h) + ' h', r.rw ? fDur(r.avg) : '—'] })), { size: 10 })),
      B.card('Repeat failure analysis', B.table(['Product ID', 'Product', 'Machine', 'Stage', 'Rework cycles', 'Reasons', 'Status'], rep, { size: 8, empty: 'No repeat failures in this selection.' }), { hint: 'Products that failed reinspection and needed another cycle' }),
      B.card('Product-wise inspection history', B.table(['Entry', 'Product ID', 'Product', 'Machine', 'Started', 'Reworks', 'Status'], [...xs].sort((a, b) => b.ts - a.ts).map(x => ({ link: { nav: `/logbook/trace?pid=${encodeURIComponent(x.pid)}` }, cells: [x.id, x.pid, x.pc, MACH[x.m].id, fDT(x.ts), rw.filter(r => r.qi === x.id).length, stPill(x.status)] })), { size: 10 }), { hint: 'Click for full traceability' }),
    ] };
  }
  function inspectionRows(F, q = '') {
    const Q = createQuery(S, F); q = q.trim().toUpperCase(); const out = [];
    for (const x of S.LB) { if (x.d < F.from || x.d > F.to || !Q.okM(x.m, F, MACH[x.m].a)) continue; const pr = PRD.find(p => p.c === x.pc); if ((F.product && x.pc !== F.product) || (F.cat && pr.cat !== F.cat)) continue; if (F.po && !x.pid.includes(F.po.trim().toUpperCase())) continue;
      x.stages.forEach((s, i) => s.att.forEach((a, j) => { if (F.inspector && a.by !== F.inspector) return; if (F.shift !== '' && String(shiftOf(a.ts)) !== F.shift) return; if (q && !x.pid.includes(q) && !x.id.includes(q) && !x.pc.includes(q)) return;
        out.push({ id: x.id, ts: a.ts, stage: i, stageName: s.n, pc: x.pc, pid: x.pid, machine: MACH[x.m].id, by: a.by, res: a.pass ? 'PASS' : 'FAIL', failed: s.ps.filter((p, k) => a.ok[k] === false).map(p => p.n).join(', '), att: j + 1, conc: !!s.conc }); })); }
    return out;
  }
  function summary(F) { const Q = createQuery(S, F), xs = S.LB.filter(x => x.d >= F.from && x.d <= F.to && Q.okM(x.m, F, MACH[x.m].a) && (!F.product || x.pc === F.product)), st = lbStats(S.LR, xs); return { n: xs.length, fpy: st.fpy, rwp: st.rwp, hrs: st.hrs, rep: st.rep, hold: xs.filter(x => x.status === 'On hold').length }; }
  function byBatch(batch) { return S.LB.filter(x => x.pid.startsWith(batch + '-')).map(x => ({ id: x.id, pid: x.pid, m: x.m, op: x.op, ts: x.ts, status: x.status, passed: `${x.stages.filter(z => z.st === 'pass').length}/${x.stages.length}` })); }
  return { home, startOptions, sessionView, reworkBoard, trace, reports, inspectionRows, summary, byBatch };
}

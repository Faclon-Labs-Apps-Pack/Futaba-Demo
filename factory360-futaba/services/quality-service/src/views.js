// quality-service view models and workflow logic (orders, gate inspections, gate rework).
import { createQuery, B, pill, resPill, stPill, bar, line, pareto, heatC, COL, sum, groupBy, fN, f1, pad, SH, SHS, dateOf, fDT, fDur, shiftOf, AREAS, MACH, WL0, OPS, OPA, DEF, LINEN } from '@f360/shared/calc';
import { RNG, STG, STP, STPc, specTxt, decOf, PRD, CATS, RWACT, INSP, mId, mName, dayOfTs } from '@f360/shared';

export function makeViews(S) {
  const INSO = () => S.INSO, RWO = () => S.RWO;
  S.reindex = () => { S.INSO = groupBy(S.INS, x => x.o); S.RWO = groupBy(S.RWK, x => x.o); };
  S.reindex();

  function stageStatus(o) { const L = INSO().get(o.i) || [], RW = RWO().get(o.i) || []; return o.route.map((a, k) => { const xs = L.filter(x => x.k === k).sort((p, q) => p.ts - q.ts), rs = RW.filter(r => r.k === k).sort((p, q) => p.id - q.id); let st = 'pending';
    if (xs.length) { const last = xs[xs.length - 1]; if (last.res === 'PASS') st = 'pass'; else { const lr = rs[rs.length - 1]; st = lr && lr.status === 'Scrapped' ? 'fail' : 'rework'; } } return { a, k, st, xs, rs }; }); }
  function genParams(x) { if (x.params) return x.params; const r = RNG(x.id * 9973 + 17); return STP[x.a].map((p, i) => { const bad = x.res === 'FAIL' && i === x.fp; let val, ok = !bad;
    if (p.fin) { val = x.res === 'PASS' ? 'ACCEPTED' : 'REJECTED'; ok = x.res === 'PASS'; } else if (p.v) val = bad ? 'NG' : 'OK'; else if (p.max) val = (bad ? p.tol * (1.1 + r() * .8) : p.tol * (.1 + r() * .65)).toFixed(decOf(p)); else { const sg = r() < .5 ? -1 : 1; val = (bad ? p.nom + sg * p.tol * (1.08 + r() * .6) : p.nom + (r() * 2 - 1) * p.tol * .75).toFixed(decOf(p)); }
    return { n: p.n, spec: specTxt(p), val: p.v || p.fin ? val : val + ' ' + p.u, ok }; }); }
  const insDetail = (x, user) => ({ id: x.id, label: 'INS-' + pad(x.id, 6), ts: fDT(x.ts), att: x.att, res: x.res, appr: x.appr, stage: STG[x.a], order: S.ORD[x.o]?.id, oi: x.o, k: x.k, machine: `${mName(x.m)} (${mId(x.m)})`, inspector: x.insp, shift: SH[x.s], defect: x.def || '—', params: genParams(x),
    remarks: x.rem || (x.res === 'PASS' ? 'All parameters within specification.' : `${x.def} observed; part tagged for rework.`), canApprove: x.appr === 'Pending' && user?.role === 'qualitysupervisor' });

  function journey(oi, sel, user, lbEntries = []) {
    const o = S.ORD[oi]; if (!o) return null; const p = PRD[o.p], ss = stageStatus(o), lbl = { pass: 'Passed', fail: 'Failed', rework: 'Rework required', pending: 'Pending inspection' };
    const done = ss.every(s => s.st === 'pass'), failS = ss.find(s => s.st === 'fail'), rwS = ss.find(s => s.st === 'rework');
    if (sel == null || sel < 0 || sel >= ss.length) sel = (failS || rwS || ss.filter(s => s.st !== 'pending').pop() || ss[0]).k;
    const banner = done ? { tone: 'ok', text: 'Product Quality Journey Completed – All Inspection Gates Passed.' } : failS ? { tone: 'no', text: `Failed at ${STG[failS.a]}: ${failS.xs[failS.xs.length - 1].def}. Rework did not recover the part; status Scrapped. Journey not completed.` } : rwS ? { tone: 'wa', text: `Rework required at ${STG[rwS.a]}: ${rwS.xs[rwS.xs.length - 1].def} · rework status: ${(rwS.rs[rwS.rs.length - 1] || {}).status || 'Rework Required'}. Not complete until all mandatory gates pass.` } : { tone: 'na', text: `In progress: ${ss.filter(s => s.st === 'pass').length} of ${ss.length} mandatory inspection gates passed.` };
    const s = ss[sel];
    return { oi, order: { code: p.c, name: p.n, id: o.id, batch: o.batch, date: S.cal.fD(o.d), area: STG[o.route[o.route.length - 2]] || '—', plan: fN(o.plan || o.pq || 0), act: fN(o.act || 0), shift: SH[o.s] },
      stages: ss.map(x => ({ k: x.k, name: STG[x.a], st: x.st, label: lbl[x.st] + (x.st === 'pass' && x.rs.length ? ' after rework' : '') })), sel, banner,
      stage: { name: STG[s.a], inspections: s.xs.map(x => insDetail(x, user)), rework: s.rs.length ? B.table(['Defect ID', 'Defect', 'Rework machine', 'Activity', 'Employee', 'Start', 'End', 'Duration', 'Re-inspection', 'Status'], s.rs.map(r => ({ cells: [r.defId, r.def, mId(r.rm), r.act || '—', r.emp || '—', r.st ? fDT(r.st) : '—', r.en ? fDT(r.en) : '—', r.dur ? r.dur + ' min' : '—', resPill(r.res), stPill(r.status)] })), { size: 10, stack: false }) : null },
      logbook: lbEntries.length ? B.table(['Entry', 'Product ID', 'Machine', 'Operator', 'Started', 'Stages passed', 'Status'], lbEntries.map(x => ({ link: { nav: `/logbook/session/${x.id}` }, cells: [x.id, x.pid, MACH[x.m].id, x.op, fDT(x.ts), x.passed, stPill(x.status)] })), { size: 6, stack: false }) : null };
  }

  function summary(F, prodK, lbSummary) {
    const Q = createQuery(S, F), { fI, fR, months, byMonth, machinesInScope } = Q;
    const ins = fI(), first = ins.filter(i => i.att === 1), fails = first.filter(i => i.res === 'FAIL'), open = fR().filter(r => ['Rework Required', 'In Progress', 'Awaiting Re-inspection'].includes(r.status)).length, fpy = first.length ? (first.length - fails.length) / first.length * 100 : 0;
    const mo = months(), g = groupBy(first, i => i.a + '|' + Q.DI[i.d].mk), st = ['PR', 'SP', 'MM', 'WL', 'FQ'];
    const gd = groupBy(fails, i => i.def), top = [...gd.entries()].map(([k, v]) => [k, v.length]).sort((x, y) => y[1] - x[1]).slice(0, 10);
    const bmI = byMonth(first), ms = [...machinesInScope().map(m => m.i), ...(F.area || F.machine ? [] : [-1])], mp = ms.map(mi => first.filter(i => i.m === mi));
    const prow = PRD.map((p, pi) => { const os = S.ORD.filter(o => o.p === pi && o.d >= F.from && o.d <= F.to && Q.okOrd(o, F)); const xi = first.filter(i => S.ORD[i.o].p === pi); const comp = os.filter(o => stageStatus(o).every(s => s.st === 'pass')).length; return { cells: [{ text: p.c, bold: 1 }, p.n, fN(os.length), fN(xi.length), (xi.length ? xi.filter(i => i.res === 'FAIL').length / xi.length * 100 : 0).toFixed(2) + '%', fN(comp), (os.length ? comp / os.length * 100 : 0).toFixed(1) + '%'] }; });
    const irow = INSP.map(n => { const x = ins.filter(i => i.insp === n); return { cells: [n, fN(x.length), fN(x.filter(i => i.res === 'FAIL').length), (x.length ? x.filter(i => i.res === 'FAIL').length / x.length * 100 : 0).toFixed(2) + '%', x.length ? fDT(Math.max(...x.map(i => i.ts))) : '—'] }; });
    return { blocks: [
      B.kpis([B.kpi('Inspections', fN(ins.length), fN(first.length) + ' first-attempt'), B.kpi('First-pass yield', f1(fpy) + '%', 'inspection gates', fpy >= 95 ? 'good' : 'warn'), B.kpi('Failed inspections', fN(fails.length), '', 'bad'), B.kpi('Production rejection', prodK ? prodK.rejp.toFixed(2) + '%' : '—', prodK ? fN(prodK.rej) + ' units' : 'production service unavailable'), B.kpi('Open rework items', open, '', 'warn'), B.kpi('Pending approvals', ins.filter(i => i.appr === 'Pending').length)]),
      ...(lbSummary ? [B.card('Digital Logbook · operator stage inspections', B.kpis([B.kpi('Logbook entries', fN(lbSummary.n)), B.kpi('First pass yield', f1(lbSummary.fpy) + '%'), B.kpi('Rework %', f1(lbSummary.rwp) + '%'), B.kpi('Rework hours', f1(lbSummary.hrs) + ' h'), B.kpi('Repeat failure', f1(lbSummary.rep) + '%'), B.kpi('On hold', lbSummary.hold)]), { hint: 'Records from the Digital Logbook, filtered by the same date, area, machine and product', actions: [{ label: 'Open Digital Logbook', nav: '/logbook/entry' }] })] : []),
      B.grid('2', [B.card('Rejection Pareto by defect category', B.chart(pareto(top.map(x => x[0]), top.map(x => x[1]), { unit: 'Failures', color: '#ef4444', click: { set: 'defect', values: top.map(x => x[0]) } }), 300), { hint: 'Failed first-attempt inspections · click to filter' }),
        B.card('Quality trend', B.chart(line(mo.map(m => Q.ML[m]), [{ label: 'Inspection failure %', data: bmI.map(x => x.length ? +(x.filter(i => i.res === 'FAIL').length / x.length * 100).toFixed(2) : 0), color: '#ef4444' }, ...(prodK ? [{ label: 'Production rejection %', data: prodK.monthly.rejp, color: '#f59e0b' }] : [])], { zero: 1, pct: 1 }), 300), { hint: 'Monthly inspection failure rate and production rejection' })]),
      B.grid('2', [B.card('Machine-wise inspection results', B.chart(bar(ms.map(mId), [{ label: 'Pass', data: mp.map(x => x.filter(i => i.res === 'PASS').length), color: '#22c55e' }, { label: 'Fail', data: mp.map(x => x.filter(i => i.res === 'FAIL').length), color: '#ef4444' }], { stack: 1 }), 300)),
        B.card('Stage-wise failure rate', B.chart(bar(st.map(a => STG[a]), [{ label: 'Failure %', data: st.map(a => { const x = first.filter(i => i.a === a); return x.length ? +(x.filter(i => i.res === 'FAIL').length / x.length * 100).toFixed(2) : 0; }), color: '#ef4444' }], { pct: 1 }), 300), { hint: 'Share of first-attempt inspections failed at each gate' })]),
      B.card('Failure-rate heatmap by gate and month', { type: 'heatmap', cols: mo.map(m => Q.ML[m]), rows: st.map(a => ({ label: STG[a], cells: mo.map(mk => { const x = g.get(a + '|' + mk) || []; if (!x.length) return { t: '–', bg: '#1a2232' }; const v = x.filter(i => i.res === 'FAIL').length / x.length * 100; return { t: v.toFixed(1), bg: heatC(v, 1, 8, 1), title: `${STG[a]} ${Q.ML[mk]}: ${v.toFixed(1)}%` }; }) })), legend: [] }, { hint: '% of first-attempt inspections failed' }),
      B.grid('2', [B.card('Product-wise quality', B.table(['Code', 'Product', 'Orders', 'Inspections', 'Fail rate', 'Journeys completed', 'Completion'], prow, { size: 10 })), B.card('Inspector activity', B.table(['Inspector', 'Inspections', 'Failures', 'Fail rate', 'Last inspection'], irow, { size: 10 }))]),
    ] };
  }

  function log(F, q = '', res = '', src = '', lbRows = []) {
    const Q = createQuery(S, F); q = q.trim().toUpperCase();
    const ins = src === 'lb' ? [] : Q.fI().filter(i => (!res || i.res === res) && (!q || S.ORD[i.o].id.includes(q) || S.ORD[i.o].batch.includes(q) || PRD[S.ORD[i.o].p].c.includes(q) || ('INS-' + pad(i.id, 6)).includes(q)));
    const rows = [...ins.map(i => { const o = S.ORD[i.o]; return { ts: i.ts, link: { modal: 'ins', id: i.id }, cells: ['INS-' + pad(i.id, 6), fDT(i.ts), PRD[o.p].c, { text: o.id, sub: o.batch }, STG[i.a] + ' gate', mId(i.m), i.insp, resPill(i.res), i.def || '—', i.att, pill(i.appr, i.appr === 'Approved' ? 'ok' : 'wa'), { tag: 'QUALITY GATE', tone: 'gy' }] }; }),
      ...(src === 'gate' ? [] : lbRows.filter(r => (!res || r.res === res)).map(r => ({ ts: r.ts, link: { nav: `/logbook/session/${r.id}` }, cells: [`${r.id}·S${r.stage + 1}`, fDT(r.ts), r.pc, r.pid, r.stageName, r.machine, r.by, resPill(r.res), r.failed || '—', r.att, pill(r.conc ? 'Concession' : 'Recorded', 'na'), { tag: 'DIGITAL LOGBOOK', tone: 'qi' }] })))].sort((a, b) => b.ts - a.ts);
    const n = rows.length, lim = rows.slice(0, 2000);
    return { total: n, lbCount: lbRows.length, table: B.table(['Inspection', 'Date & time', 'Product', 'Order / product ID', 'Stage', 'Machine / station', 'Inspector / operator', 'Result', 'Defect / failed parameter', 'Attempt', 'Approval', 'Source'], lim, { size: 15, stack: false, total: n }) };
  }

  function openOrders() { const out = []; for (let i = S.ORD.length - 1; i >= 0 && out.length < 60; i--) { const o = S.ORD[i]; if (o.d < S.cal.END - 12 && !o.user) break; const ss = stageStatus(o); const nx = ss.find(s => s.st === 'pending'); if (nx && !ss.some(s => s.st === 'rework' || s.st === 'fail')) out.push({ oi: o.i, id: o.id, product: PRD[o.p].c, next: STG[nx.a] }); } return out; }
  function newForm(oi, gateLimits) { const o = S.ORD[oi]; if (!o) return null; const nx = stageStatus(o).find(s => s.st === 'pending'); if (!nx) return { done: true };
    const a = nx.a, ms = a === 'FQ' ? [-1] : MACH.filter(m => m.a === a).map(m => m.i);
    return { oi, order: o.id, product: PRD[o.p].c + ' · ' + PRD[o.p].n, stage: STG[a], area: a, k: nx.k, gates: o.route.length, machines: ms.map(mi => ({ v: mi, l: `${mName(mi)} (${mId(mi)})` })), params: STPc(a, gateLimits?.[a]).map(p => ({ ...p, spec: specTxt(p) })), defects: DEF[a].map(d => d[0]) }; }
  function evalParam(p, v) { if (p.fin) return null; if (p.v) return v === 'OK' ? true : v === 'NG' ? false : null; if (v === '' || v == null) return null; const x = +v; if (!isFinite(x)) return null; return p.max ? x >= 0 && x <= p.tol : Math.abs(x - p.nom) <= p.tol + 1e-9; }
  function buildInspection(body, user, gateLimits) {
    const o = S.ORD[body.oi]; if (!o) throw Object.assign(new Error('unknown order'), { status: 400, expose: true });
    const nx = stageStatus(o).find(s => s.st === 'pending'); if (!nx) throw Object.assign(new Error('all gates already inspected'), { status: 409, expose: true });
    const a = nx.a, SP = STPc(a, gateLimits?.[a]), vals = body.values || [];
    const ps = SP.map((p, i) => { const ok = evalParam(p, vals[i]); return p.fin ? null : { n: p.n, spec: specTxt(p), val: p.v ? (vals[i] || '') : (vals[i] === '' || vals[i] == null ? '' : (+vals[i]).toFixed(decOf(p)) + ' ' + p.u), ok }; });
    if (ps.some(x => x && x.ok === null)) throw Object.assign(new Error('enter all measured values'), { status: 400, expose: true });
    const failed = ps.some(x => x && x.ok === false); const fi = SP.findIndex(p => p.fin); if (fi >= 0) ps[fi] = { n: SP[fi].n, spec: specTxt(SP[fi]), val: failed ? 'REJECTED' : 'ACCEPTED', ok: !failed };
    if (failed && !body.defect) throw Object.assign(new Error('select a defect category for a failed inspection'), { status: 400, expose: true });
    const ts = body.ts ? new Date(body.ts).getTime() : Date.now();
    const x = { id: S.INS.length + 1, o: o.i, k: nx.k, a, m: +body.machine, ts, d: Math.min(S.cal.END, dayOfTs(ts)), s: shiftOf(ts), insp: user.name, res: failed ? 'FAIL' : 'PASS', def: failed ? body.defect : '', fp: failed ? ps.findIndex(p => p && p.ok === false) : -1, att: 1, appr: 'Pending', params: ps, rem: (body.remarks || '').trim(), user: true };
    const r = failed ? { id: S.RWK.length + 1, defId: 'DEF-' + pad(x.id, 6), o: o.i, k: nx.k, a, insId: x.id, def: body.defect, m: x.m, rm: x.m, act: '', emp: '', st: 0, en: 0, dur: 0, res: '', reInsp: '', status: 'Rework Required', rep: false, d: x.d, rem: '', user: true } : null;
    return { x, r };
  }

  /* ---------- gate rework ---------- */
  function reworkAnalytics(F, prodK) {
    const Q = createQuery(S, F), rw = Q.fR(), done = rw.filter(r => r.dur), ins = Q.fI({ operator: '' }).filter(i => i.att === 1);
    const fpy = ins.length ? ins.filter(i => i.res === 'PASS').length / ins.length * 100 : 0, rep = rw.filter(r => r.rep).length, cost = sum(done, 'dur') * 18;
    const gd = groupBy(rw, r => r.def), top = [...gd.entries()].map(([k, v]) => [k, v.length]).sort((x, y) => y[1] - x[1]).slice(0, 10);
    const mo = Q.months(), bm = Q.byMonth(rw, r => r.st ? r.d : S.ORD[r.o].d);
    const cnt = fn => [...groupBy(rw, fn).entries()].map(([k, v]) => [k, v.length]).sort((x, y) => y[1] - x[1]);
    const m = cnt(r => mId(r.m)), p = cnt(r => PRD[S.ORD[r.o].p].c), ac = cnt(r => r.act || 'Not yet assigned');
    const tm = [...groupBy(done, r => mId(r.rm)).entries()].map(([k, v]) => [k, sum(v, 'dur') / 60]).sort((x, y) => y[1] - x[1]);
    const te = [...groupBy(done, r => r.emp).entries()].map(([k, v]) => [k, sum(v, 'dur') / 60]).sort((x, y) => y[1] - x[1]).slice(0, 12);
    return { blocks: [
      B.kpis([B.kpi('Total rework quantity', prodK ? fN(prodK.rw) : '—', 'units (production records)'), B.kpi('Rework %', prodK ? prodK.rwp.toFixed(2) + '%' : '—', 'of total production'), B.kpi('Traced rework records', fN(rw.length), 'from failed inspections'), B.kpi('Avg rework duration', f1(done.length ? sum(done, 'dur') / done.length : 0) + ' min'), B.kpi('First-pass yield', f1(fpy) + '%', 'inspection gates'), B.kpi('Repeat rework', (rw.length ? rep / rw.length * 100 : 0).toFixed(1) + '%', rep + ' records', 'warn'), B.kpi('Rework cost estimate', '₹' + fN(cost / 1000) + 'k', '@ ₹18 per rework minute')]),
      B.grid('2', [B.card('Top 10 rework reasons', B.chart(pareto(top.map(x => x[0]), top.map(x => x[1]), { unit: 'Records', color: '#f59e0b', click: { set: 'defect', values: top.map(x => x[0]) } }), 300), { hint: 'Pareto by defect category · click to filter' }),
        B.card('Rework trend', B.chart(bar(mo.map(x => Q.ML[x]), [{ label: 'Rework records', data: bm.map(x => x.length), color: '#f59e0b' }, ...(prodK ? [{ type: 'line', label: 'Production rework %', data: prodK.monthly.rwp.map(v => +v.toFixed(3)), color: '#e7ecf4', yAxisID: 'y1' }] : [])], { y1: '%' }), 300), { hint: 'Monthly traced rework records and production rework %' })]),
      B.grid('3', [B.card('Machine-wise rework', B.chart(bar(m.map(x => x[0]), [{ label: 'Records', data: m.map(x => x[1]), color: '#3d8bfd' }]), 260), { hint: 'Records by failed machine / station' }), B.card('Product-wise rework', B.chart(bar(p.map(x => x[0]), [{ label: 'Records', data: p.map(x => x[1]), color: '#2dd4bf' }]), 260)), B.card('Rework by activity', B.chart(bar(ac.map(x => x[0]), [{ label: 'Records', data: ac.map(x => x[1]), color: '#a78bfa' }], { h: 1 }), 260))]),
      B.grid('2', [B.card('Rework time by machine', B.chart(bar(tm.map(x => x[0]), [{ label: 'Hours', data: tm.map(x => +x[1].toFixed(1)), color: '#f59e0b' }]), 280), { hint: 'Hours on the rework machine' }), B.card('Rework time by employee', B.chart(bar(te.map(x => x[0]), [{ label: 'Hours', data: te.map(x => +x[1].toFixed(1)), color: '#3d8bfd' }], { h: 1 }), 280), { hint: 'Top 12 employees, hours' })]),
    ] };
  }
  function reworkLog(F) { const Q = createQuery(S, F), rw = [...Q.fR()].sort((x, y) => (y.st || y.d * 864e5) - (x.st || x.d * 864e5) || y.id - x.id);
    return { blocks: [B.card('Rework logbook', B.table(['Product', 'Order', 'Defect ID', 'Defect', 'Failed machine / stage', 'Rework machine', 'Activity', 'Assigned employee', 'Start', 'End', 'Duration', 'Remarks', 'Re-inspection', 'Inspector', 'Final status'], rw.map(r => { const o = S.ORD[r.o]; return { link: { modal: 'order', id: r.o, stage: r.k }, cells: [PRD[o.p].c, o.id, r.defId, r.def, `${mId(r.m)} · ${STG[r.a]}`, r.rm != null ? mId(r.rm) : '—', r.act || '—', r.emp || '—', r.st ? fDT(r.st) : '—', r.en ? fDT(r.en) : '—', r.dur ? r.dur + ' min' : '—', r.rem || '—', resPill(r.res), r.reInsp || S.INS[r.insId - 1]?.insp || '—', stPill(r.status)] }; }), { size: 15, stack: false }), { hint: 'Complete chronological rework history · click a record to open the entire product history' })] }; }
  const OPEN = ['Rework Required', 'In Progress', 'Awaiting Re-inspection'];
  function reworkOpen(sel, user) {
    const open = S.RWK.filter(r => OPEN.includes(r.status)).sort((x, y) => y.id - x.id);
    if (!open.length) return { open: [], sel: null };
    const r = S.RWK.find(x => x.id === +sel && OPEN.includes(x.status)) || open[0], o = S.ORD[r.o], ra = r.a === 'FQ' ? ((DEF.FQ.find(d => d[0] === r.def) || [])[4] || 'MM') : r.a;
    return { open: open.map(x => ({ id: x.id, defId: x.defId, product: PRD[S.ORD[x.o].p].c, order: S.ORD[x.o].id, def: x.def, status: x.status })),
      sel: { id: r.id, defId: r.defId, title: `${r.defId} · ${PRD[o.p].c} ${PRD[o.p].n}`, order: o.id, oi: o.i, k: r.k, stage: STG[r.a], machine: mId(r.m), def: r.def, status: r.status, rep: r.rep, act: r.act, rm: r.rm, emp: r.emp, st: r.st ? fDT(r.st) : '', dur: r.dur,
        options: { activities: RWACT[ra], machines: MACH.filter(m => m.a === ra).map(m => ({ v: m.i, l: m.n })), employees: OPA[ra].map(i => OPS[i]) }, journey: journey(r.o, r.k, user) } };
  }
  function reworkStep(id, step, body, user) {
    const r = S.RWK.find(x => x.id === +id); if (!r) throw Object.assign(new Error('unknown rework record'), { status: 404, expose: true });
    const now = Date.now(), changed = { rw: [r], ins: [] };
    if (step === 'start') { if (r.status !== 'Rework Required') throw Object.assign(new Error('rework already started'), { status: 409, expose: true }); r.act = body.activity; r.rm = +body.machine; r.emp = body.employee; r.st = now; r.d = Math.min(S.cal.END, dayOfTs(now)); r.status = 'In Progress'; }
    else if (step === 'complete') { if (r.status !== 'In Progress') throw Object.assign(new Error('rework not in progress'), { status: 409, expose: true }); r.en = now; r.dur = Math.max(1, Math.round((now - r.st) / 6e4)); r.rem = (body.remarks || '').trim() || `${r.act} completed on ${mId(r.rm)}`; r.status = 'Awaiting Re-inspection'; }
    else if (step === 'reinspect') { if (r.status !== 'Awaiting Re-inspection') throw Object.assign(new Error('rework not completed yet'), { status: 409, expose: true });
      const pass = body.result === 'PASS', prev = S.INS[r.insId - 1];
      const x = { id: S.INS.length + 1, o: r.o, k: r.k, a: r.a, m: r.m, ts: now, d: Math.min(S.cal.END, dayOfTs(now)), s: shiftOf(now), insp: user.name, res: pass ? 'PASS' : 'FAIL', def: pass ? '' : r.def, fp: pass ? -1 : (prev ? prev.fp : 0), att: (prev ? prev.att : 1) + 1, appr: 'Pending', rem: (body.remarks || '').trim(), user: true };
      S.INS.push(x); changed.ins.push(x); r.res = x.res; r.reInsp = x.insp;
      if (pass) r.status = 'Accepted'; else if (r.rep) r.status = 'Scrapped'; else { r.status = 'Re-rework'; const n = { ...r, id: S.RWK.length + 1, insId: x.id, act: '', emp: '', st: 0, en: 0, dur: 0, res: '', reInsp: '', status: 'Rework Required', rep: true, rem: '', user: true }; S.RWK.push(n); changed.rw.push(n); } }
    else throw Object.assign(new Error('unknown step'), { status: 400, expose: true });
    r.user = true; S.reindex(); return changed;
  }
  function fpyByArea(F) { const Q = createQuery(S, F), ins = Q.fI(); const out = {}; AREAS.forEach(ar => { const x = ins.filter(i => i.a === ar.id && i.att === 1); out[ar.id] = x.length ? +(x.filter(i => i.res === 'PASS').length / x.length * 100).toFixed(2) : null; }); return out; }
  function defectInsight(F) { const Q = createQuery(S, F), W = Q.windows(); if (!W.ok) return []; const out = [];
    for (const ar of AREAS) { const fails = S.INS.filter(i => i.att === 1 && i.res === 'FAIL' && i.a === ar.id && Q.inW(i.d, W.c)); const g = groupBy(fails, i => i.def); let top = null; g.forEach((v, k) => { if (!top || v.length > top[1]) top = [k, v.length]; }); if (top) out.push({ area: ar.id, n: fails.length, top: top[0], share: top[1] / fails.length * 100 }); }
    return out.sort((a, b) => b.n - a.n).slice(0, 1).map(x => ({ sev: 'warn', tag: 'Calculated from demo data · failed inspections, last 30 days', txt: `In **${AREAS.find(a => a.id === x.area).n}**, ${x.top} accounts for ${x.share.toFixed(0)}% of ${x.n} failed first-attempt inspections.` })); }
  return { stageStatus, journey, insDetail, summary, log, openOrders, newForm, buildInspection, reworkAnalytics, reworkLog, reworkOpen, reworkStep, fpyByArea, defectInsight };
}

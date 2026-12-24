// quality-service: production orders, quality-gate inspections, gate rework and product journeys.
// Owns schema `quality`.
import { createService, createPool, waitForDb, loadTable, upsert, datasetMeta, keepMasterInSync, callService, requireRole, httpError, h, env } from '@f360/service-kit';
import { createCalendar, PRD, pad, dIdx } from '@f360/shared';
import { parseFilters, B } from '@f360/shared/calc';
import { makeViews } from './views.js';

const svc = createService({ name: 'quality-service', port: +env('PORT', 4004) });
const pool = createPool();
const PRODUCTION = env('PRODUCTION_URL', 'http://localhost:4003'), LOGBOOK = env('LOGBOOK_URL', 'http://localhost:4005');
const S = { ORD: [], INS: [], RWK: [] }, cache = {};
let V;
async function loadAll() {
  const meta = await datasetMeta(pool);
  const [ORD, INS, RWK] = await Promise.all([loadTable(pool, 'orders'), loadTable(pool, 'inspections'), loadTable(pool, 'gateRework')]);
  ORD.forEach(o => { o.params = undefined; o.mach = o.mach || {}; });
  INS.forEach(x => { if (!x.params) delete x.params; if (x.fp == null) x.fp = -1; });
  Object.assign(S, { meta, cal: createCalendar(meta.end), ORD, INS, RWK });
  V = makeViews(S);
  console.log(`quality read model: ${ORD.length} orders, ${INS.length} inspections, ${RWK.length} rework records`);
}
const ROLES = ['planthead', 'qualitysupervisor', 'qualityinspector'], ANY = [...ROLES, 'operator'];
const F = req => parseFilters(req.query, S.cal.END);
const safe = async (p, d = null) => { try { return await p; } catch (e) { console.log('dependency unavailable:', e.message); return d; } };
const app = svc.app;

app.get('/summary', h(async (req, res) => { requireRole(req, ROLES); const [k, lb] = await Promise.all([safe(callService(PRODUCTION, '/kpis', { query: req.query })), safe(callService(LOGBOOK, '/internal/summary', { query: req.query }))]); res.json(V.summary(F(req), k, lb)); }));
app.get('/log', h(async (req, res) => { requireRole(req, ROLES); const lb = req.query.src === 'gate' || req.query.defect ? [] : await safe(callService(LOGBOOK, '/internal/inspection-rows', { query: req.query }), []); res.json(V.log(F(req), req.query.q || '', req.query.res || '', req.query.src || '', lb)); }));
app.get('/inspections/:id', h(async (req, res) => { const u = requireRole(req, ANY); const x = S.INS[+req.params.id - 1]; if (!x) throw httpError(404, 'not found'); res.json(V.insDetail(x, u)); }));
app.post('/inspections/:id/approve', h(async (req, res) => { requireRole(req, ['qualitysupervisor']); const x = S.INS[+req.params.id - 1]; if (!x) throw httpError(404, 'not found'); x.appr = 'Approved'; await upsert(pool, 'inspections', x); res.json({ ok: true }); }));
app.get('/journey/search', h(async (req, res) => { requireRole(req, ANY); const q = String(req.query.q || '').trim().toUpperCase(); const hit = q.length >= 3 ? S.ORD.filter(o => o.id.includes(q) || o.batch.includes(q) || PRD[o.p].c === q).slice(-14).reverse() : [];
  const recent = [...new Set(S.RWK.slice(-60).map(r => r.o))].slice(-8).reverse();
  const def = (S.RWK.filter(r => r.status === 'Accepted' && S.ORD[r.o].route.length >= 5).pop() || S.RWK[S.RWK.length - 1] || { o: 0 }).o;
  const lite = o => ({ oi: o.i, id: o.id, product: PRD[o.p].c, date: S.cal.fD(o.d) });
  res.json({ hits: hit.map(lite), recent: recent.map(i => lite(S.ORD[i])), defaultOrder: def, exact: S.ORD.find(o => o.id === q || o.batch === q)?.i ?? null }); }));
app.get('/journey/:oi', h(async (req, res) => { const u = requireRole(req, ANY); const o = S.ORD[+req.params.oi]; if (!o) throw httpError(404, 'order not found'); const lb = await safe(callService(LOGBOOK, '/internal/by-batch', { query: { batch: o.batch } }), []); res.json(V.journey(o.i, req.query.k != null ? +req.query.k : null, u, lb)); }));
app.get('/order/:oi', h(async (req, res) => { const u = requireRole(req, ANY); const o = S.ORD[+req.params.oi]; if (!o) throw httpError(404, 'order not found');
  const [prod, lb] = await Promise.all([u.role === 'qualityinspector' ? null : safe(callService(PRODUCTION, `/internal/order/${o.i}`)), safe(callService(LOGBOOK, '/internal/by-batch', { query: { batch: o.batch } }), [])]);
  const rw = S.RWO.get(o.i) || [];
  res.json({ title: `${o.id} · ${PRD[o.p].c} ${PRD[o.p].n}`, journey: u.role === 'operator' ? null : V.journey(o.i, req.query.k != null ? +req.query.k : null, u, lb), info: { product: `${PRD[o.p].c} ${PRD[o.p].n}`, batch: o.batch, date: S.cal.fD(o.d) },
    production: prod ? B.table(['Date', 'Shift', 'Machine', 'Operator', 'Planned', 'Actual', 'Good', 'Rejected', 'Rework', 'Downtime', 'OEE'], prod.records.map(c => ({ cells: c })), { size: 30, stack: false }) : null,
    events: prod ? B.table(['Machine', 'Start', 'Duration', 'Reason', 'Category', 'Operator'], prod.events.map(c => ({ cells: c })), { size: 30, stack: false }) : null,
    rework: u.role === 'operator' ? null : B.table(['Defect ID', 'Stage', 'Defect', 'Activity', 'Employee', 'Duration', 'Re-inspection', 'Status'], rw.map(r => ({ cells: [r.defId, r.a, r.def, r.act || '—', r.emp || '—', r.dur ? r.dur + ' min' : '—', r.res || '—', r.status] })), { size: 20, stack: false }) }); }));
app.get('/new/open-orders', h(async (req, res) => { requireRole(req, ROLES); res.json(V.openOrders()); }));
app.get('/new/form/:oi', h(async (req, res) => { requireRole(req, ROLES); res.json(V.newForm(+req.params.oi, cache.gateLimits)); }));
app.post('/inspections', h(async (req, res) => { const u = requireRole(req, ['qualityinspector', 'qualitysupervisor']); const { x, r } = V.buildInspection(req.body || {}, u, cache.gateLimits);
  S.INS.push(x); await upsert(pool, 'inspections', x); if (r) { S.RWK.push(r); await upsert(pool, 'gateRework', r); } S.reindex();
  res.status(201).json({ id: x.id, label: 'INS-' + pad(x.id, 6), result: x.res, reworkId: r?.id || null }); }));
app.post('/orders', h(async (req, res) => { requireRole(req, ['qualityinspector', 'qualitysupervisor', 'planthead']); const p = PRD.findIndex(x => x.c === req.body?.product); if (p < 0) throw httpError(400, 'unknown product');
  const pq = Math.max(1, +req.body.qty || 12), now = new Date(), k = String(now.getFullYear() % 100) + pad(now.getMonth() + 1) + pad(now.getDate()), n = S.ORD.filter(o => o.user && o.id.startsWith('PO-' + k)).length + 1;
  const o = { i: S.ORD.length, id: `PO-${k}-N${pad(n)}`, p, d: Math.min(S.cal.END, dIdx(now)), s: 0, batch: `LOT-${k}-${PRD[p].c.slice(0, 3)}-N${n}`, route: PRD[p].route.slice(), plan: pq, pq, act: 0, mach: {}, wire: 0, user: true };
  S.ORD.push(o); await upsert(pool, 'orders', o); S.reindex(); res.status(201).json({ oi: o.i, id: o.id, route: o.route }); }));
app.get('/rework/analytics', h(async (req, res) => { requireRole(req, ['planthead', 'qualitysupervisor']); const k = await safe(callService(PRODUCTION, '/kpis', { query: { ...req.query, inspector: '', defect: '', operator: '' } })); res.json(V.reworkAnalytics(F(req), k)); }));
app.get('/rework/log', h(async (req, res) => { requireRole(req, ROLES); res.json(V.reworkLog(F(req))); }));
app.get('/rework/open', h(async (req, res) => { const u = requireRole(req, ['qualityinspector', 'qualitysupervisor']); res.json(V.reworkOpen(req.query.sel, u)); }));
app.post('/rework/:id/:step', h(async (req, res) => { const u = requireRole(req, ['qualityinspector', 'qualitysupervisor']); const ch = V.reworkStep(req.params.id, req.params.step, req.body || {}, u);
  for (const x of ch.ins) await upsert(pool, 'inspections', x); for (const r of ch.rw) await upsert(pool, 'gateRework', r); res.json({ ok: true, status: ch.rw[0].status, next: ch.rw[1]?.id || null }); }));
// internal
app.get('/internal/orders-lite', h(async (req, res) => res.json(S.ORD.map(o => ({ i: o.i, id: o.id, p: o.p, batch: o.batch, d: o.d })))));
app.get('/internal/fpy-by-area', h(async (req, res) => res.json(V.fpyByArea(F(req)))));
app.get('/internal/weld-repairs', h(async (req, res) => { const f = F(req), out = { total: 0 }; S.RWK.filter(r => r.a === 'WL' && r.st && r.d >= f.from && r.d <= f.to).forEach(r => { out.total++; out[r.m] = (out[r.m] || 0) + 1; }); res.json(out); }));
app.get('/internal/insights', h(async (req, res) => res.json(V.defectInsight(F(req)))));

await waitForDb(pool);
for (;;) { try { await loadAll(); break; } catch (e) { console.log('waiting for seed:', e.message); await new Promise(r => setTimeout(r, 3000)); } }
keepMasterInSync(cache);
svc.state.ready = true;
svc.listen();

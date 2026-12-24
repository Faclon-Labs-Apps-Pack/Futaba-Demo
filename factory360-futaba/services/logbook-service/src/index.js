// logbook-service: Digital Logbook – stage-wise operator inspections, rework, hold, reinspection, traceability.
// Owns schema `logbook`. Sessions and rework records are stored as JSONB documents plus indexed columns.
import { createService, createPool, waitForDb, loadTable, upsert, datasetMeta, keepMasterInSync, callService, requireRole, httpError, h, env } from '@f360/service-kit';
import { createCalendar, createLogbook, MACH } from '@f360/shared';
import { parseFilters } from '@f360/shared/calc';
import { makeViews } from './views.js';

const svc = createService({ name: 'logbook-service', port: +env('PORT', 4005) });
const pool = createPool();
const QUALITY = env('QUALITY_URL', 'http://localhost:4004');
const S = { LB: [], LR: [], ORDL: [] }, cache = { lbLimits: {} };
let V;
async function loadAll() {
  const meta = await datasetMeta(pool);
  const [LB, LR] = await Promise.all([loadTable(pool, 'sessions'), loadTable(pool, 'lbRework')]);
  LB.sort((a, b) => a.ts - b.ts);
  Object.assign(S, { meta, cal: createCalendar(meta.end), LB, LR });
  S.lbx = createLogbook({ LB: S.LB, LR: S.LR, getLimits: (mid, pc) => cache.lbLimits?.[mid + '|' + pc], getEnd: () => S.cal.END });
  V = makeViews(S, cache);
  console.log(`logbook read model: ${LB.length} sessions, ${LR.length} rework records`);
}
async function loadOrders() { try { S.ORDL = await callService(QUALITY, '/internal/orders-lite'); } catch (e) { console.log('orders-lite unavailable yet:', e.message); return false; } }
const ALL = ['planthead', 'operator', 'qualitysupervisor', 'qualityinspector'];
const F = req => parseFilters(req.query, S.cal.END);
const getS = id => { const x = S.LB.find(z => z.id === id); if (!x) throw httpError(404, 'entry not found'); return x; };
const getR = id => { const r = S.LR.find(z => z.id === id); if (!r) throw httpError(404, 'rework not found'); return r; };
async function persist(x, extra = []) { x.u = true; await upsert(pool, 'sessions', x); for (const r of [...S.LR.filter(r => r.qi === x.id), ...extra]) { r.u = true; await upsert(pool, 'lbRework', r); } }
const app = svc.app;

app.get('/home', h(async (req, res) => { requireRole(req, ALL); res.json(V.home()); }));
app.get('/start-options', h(async (req, res) => { requireRole(req, ALL); res.json(V.startOptions(req.query.machine, req.query.product)); }));
app.post('/sessions', h(async (req, res) => { const u = requireRole(req, ALL); const { op, machine, product, pid } = req.body || {};
  const m = MACH.find(x => x.id === machine); if (!m) throw httpError(400, 'unknown machine'); if (!pid) throw httpError(400, 'enter a product ID');
  const x = S.lbx.lbNew(op || u.name, m.i, product, String(pid).trim().toUpperCase(), Date.now(), true);
  if (!x.stages.length) { S.LB.pop(); throw httpError(400, 'no checklist configured for this machine and product'); }
  await persist(x); res.status(201).json({ id: x.id, stages: x.stages.length }); }));
app.get('/sessions/:id', h(async (req, res) => { const u = requireRole(req, ALL); res.json(V.sessionView(getS(req.params.id), u)); }));
app.post('/sessions/:id/submit', h(async (req, res) => { const u = requireRole(req, ALL); const x = getS(req.params.id), st = x.stages[x.cur];
  if (!st || !['active', 'reinspect'].includes(st.st)) throw httpError(409, 'this stage is not open for measurement');
  const vals = (req.body?.values || []).map((v, i) => v === '' || v == null ? '' : st.ps[i]?.att ? v : +v);
  const miss = st.ps.filter((p, i) => p.mand && S.lbx && (vals[i] === '' || vals[i] == null)).length; if (miss) throw httpError(400, `${miss} mandatory measurement(s) missing`);
  const pass = S.lbx.lbSubmit(x, vals, Date.now(), u.name); await persist(x); res.json({ pass, status: x.status }); }));
app.post('/sessions/:id/rework', h(async (req, res) => { const u = requireRole(req, ALL); const x = getS(req.params.id); if (x.stages[x.cur]?.st !== 'fail') throw httpError(409, 'stage has not failed');
  const r = S.lbx.lbRework(x, Date.now(), u.name); await persist(x, [r]); res.status(201).json({ id: r.id }); }));
app.post('/sessions/:id/hold', h(async (req, res) => { const u = requireRole(req, ALL); const x = getS(req.params.id); if (x.stages[x.cur]?.st !== 'fail') throw httpError(409, 'stage has not failed');
  S.lbx.lbHold(x, String(req.body?.why || '').trim(), u.name, Date.now()); await persist(x); res.json({ ok: true }); }));
app.post('/sessions/:id/hold-release', h(async (req, res) => { const u = requireRole(req, ['planthead', 'qualitysupervisor', 'qualityinspector']); const x = getS(req.params.id); if (x.status !== 'On hold') throw httpError(409, 'entry is not on hold');
  const act = req.body?.act, rem = String(req.body?.rem || '').trim(); if (!['rework', 'concession', 'scrap'].includes(act)) throw httpError(400, 'unknown decision'); if (act === 'concession' && !rem) throw httpError(400, 'add review remarks to release on concession');
  const r = S.lbx.lbHoldRelease(x, act, u.name, rem, Date.now()); await persist(x, r ? [r] : []); res.json({ ok: true, rework: r?.id || null }); }));
app.post('/sessions/:id/close', h(async (req, res) => { const u = requireRole(req, ALL); const x = getS(req.params.id); if (x.status !== 'Final PASS') throw httpError(409, 'not all stages have passed'); S.lbx.lbClose(x, u.name, Date.now()); await persist(x); res.json({ ok: true }); }));
app.get('/rework-board', h(async (req, res) => { requireRole(req, ALL); res.json(V.reworkBoard(req.query.sel)); }));
app.post('/rework/:id/assign', h(async (req, res) => { const u = requireRole(req, ALL); const r = getR(req.params.id); if (r.status !== 'Awaiting assignment') throw httpError(409, 'already assigned'); if (!req.body?.reason) throw httpError(400, 'rework reason is mandatory');
  S.lbx.lbAssign(r, req.body.reason, req.body.op, u.name, Date.now()); await persist(getS(r.qi), [r]); res.json({ ok: true }); }));
app.post('/rework/:id/start', h(async (req, res) => { requireRole(req, ALL); const r = getR(req.params.id); if (r.status !== 'Assigned') throw httpError(409, 'rework must be assigned first'); S.lbx.lbRStart(r, Date.now()); await persist(getS(r.qi), [r]); res.json({ ok: true }); }));
app.post('/rework/:id/complete', h(async (req, res) => { requireRole(req, ALL); const r = getR(req.params.id); if (r.status !== 'In progress') throw httpError(409, 'rework not in progress'); const a = String(req.body?.action || '').trim(); if (!a) throw httpError(400, 'enter the corrective action taken');
  S.lbx.lbRDone(r, a, Date.now()); await persist(getS(r.qi), [r]); res.json({ ok: true, duration: r.dur }); }));
app.get('/trace', h(async (req, res) => { requireRole(req, ALL); res.json(V.trace(req.query.pid)); }));
app.get('/reports', h(async (req, res) => { requireRole(req, ALL); res.json(V.reports(F(req))); }));
app.get('/internal/inspection-rows', h(async (req, res) => res.json(V.inspectionRows(F(req), req.query.q || ''))));
app.get('/internal/summary', h(async (req, res) => res.json(V.summary(F(req)))));
app.get('/internal/by-batch', h(async (req, res) => res.json(V.byBatch(String(req.query.batch || '')))));

await waitForDb(pool);
for (;;) { try { await loadAll(); break; } catch (e) { console.log('waiting for seed:', e.message); await new Promise(r => setTimeout(r, 3000)); } }
keepMasterInSync(cache);
(async function boot() { for (let i = 0; i < 60; i++) { if (await loadOrders() !== false) break; await new Promise(r => setTimeout(r, 5000)); } })(); setInterval(loadOrders, +env('ORDERS_SYNC_MS', 120000));
svc.state.ready = true;
svc.listen();

// production-service: OEE, downtime, performance, alarms, plant status and the executive dashboard.
// Owns schema `production`. Keeps an in-memory read model refreshed from PostgreSQL/TimescaleDB.
import { createService, createPool, waitForDb, loadTable, datasetMeta, keepMasterInSync, callService, requireRole, h, env } from '@f360/service-kit';
import { createCalendar, PRD } from '@f360/shared';
import { parseFilters, MACH, WL0 } from '@f360/shared/calc';
import { makeViews } from './views.js';

const svc = createService({ name: 'production-service', port: +env('PORT', 4003) });
const pool = createPool();
const QUALITY = env('QUALITY_URL', 'http://localhost:4004');
const S = { PROD: [], EVT: [], ALM: [], SNAP: [], ORD: [], products: PRD, orderRef: i => S.ORD[i] };
const cache = {};
let V = makeViews(S);

async function loadAll() {
  const meta = await datasetMeta(pool);
  const [PROD, EVT, ALM, ST] = await Promise.all([loadTable(pool, 'records'), loadTable(pool, 'downtime'), loadTable(pool, 'alarms'), loadTable(pool, 'status')]);
  Object.assign(S, { meta, cal: createCalendar(meta.end), PROD, EVT, ALM, SNAP: ST.sort((a, b) => a.i - b.i) });
  V = makeViews(S);
  console.log(`production read model: ${PROD.length} records, ${EVT.length} downtime events, ${ALM.length} alarms`);
}
async function loadOrders() { try { S.ORD = await callService(QUALITY, '/internal/orders-lite'); } catch (e) { console.log('orders-lite unavailable yet:', e.message); return false; } }

const R = { exec: ['planthead'], oee: ['planthead', 'operator'], any: ['planthead', 'operator', 'qualitysupervisor', 'qualityinspector'] };
const F = req => parseFilters(req.query, S.cal.END);
const app = svc.app;
app.get('/exec', h(async (req, res) => { requireRole(req, R.exec); const f = F(req); let fpy = null; try { fpy = await callService(QUALITY, '/internal/fpy-by-area', { query: req.query }); } catch {} res.json(await V.exec(f, fpy)); }));
app.get('/plant-map', h(async (req, res) => { requireRole(req, R.any); res.json(V.plantMap()); }));
app.get('/kpis', h(async (req, res) => { requireRole(req, R.any); res.json(V.kpis(F(req))); }));
app.get('/oee/overview', h(async (req, res) => { requireRole(req, R.oee); res.json(V.oeeOverview(F(req), req.query.open)); }));
app.get('/oee/downtime', h(async (req, res) => { requireRole(req, R.oee); res.json(V.oeeDown(F(req))); }));
app.get('/oee/performance', h(async (req, res) => { requireRole(req, R.oee); res.json(V.oeePerf(F(req))); }));
app.get('/oee/alarms', h(async (req, res) => { requireRole(req, R.oee); res.json(V.oeeAlarms(F(req))); }));
app.get('/order/:idx', h(async (req, res) => { requireRole(req, R.any); res.json(V.orderProduction(+req.params.idx)); }));
// internal APIs for other services
app.get('/internal/insights/oee', h(async (req, res) => res.json(V.insights(F(req)))));
app.get('/internal/insights/alarms', h(async (req, res) => res.json(V.alarmInsights(F(req)))));
app.get('/internal/order/:idx', h(async (req, res) => res.json(V.orderProduction(+req.params.idx))));
app.get('/internal/weld-production', h(async (req, res) => res.json(S.PROD.filter(r => r.m >= WL0))));
app.get('/internal/weld-events', h(async (req, res) => res.json(S.EVT.filter(e => e.m >= WL0))));
app.post('/internal/reload', h(async (req, res) => { await loadAll(); res.json({ ok: true }); }));

await waitForDb(pool);
for (let i = 0; ; i++) { try { await loadAll(); break; } catch (e) { console.log('waiting for seed:', e.message); await new Promise(r => setTimeout(r, 3000)); } }
keepMasterInSync(cache);
(async function boot() { for (let i = 0; i < 60; i++) { if (await loadOrders() !== false) break; await new Promise(r => setTimeout(r, 5000)); } })(); setInterval(loadOrders, +env('ORDERS_SYNC_MS', 120000));
setInterval(() => loadAll().catch(e => console.error('reload failed', e.message)), +env('RELOAD_MS', 15 * 60000));
svc.state.ready = true;
svc.listen();

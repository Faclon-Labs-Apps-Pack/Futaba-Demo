// weld-service: robotic welding parameters, consumables (wire), welding downtime and weld quality.
// Owns schema `weld`. Reads welding production records and events from production-service.
import { createService, createPool, waitForDb, loadTable, datasetMeta, keepMasterInSync, callService, requireRole, h, env } from '@f360/service-kit';
import { createCalendar, PRD, MI } from '@f360/shared';
import { parseFilters } from '@f360/shared/calc';
import { makeViews } from './views.js';

const svc = createService({ name: 'weld-service', port: +env('PORT', 4006) });
const pool = createPool();
const PRODUCTION = env('PRODUCTION_URL', 'http://localhost:4003'), QUALITY = env('QUALITY_URL', 'http://localhost:4004');
const S = { WDY: [], WCH: [], PROD: [], EVT: [], ORD: [], status: {}, products: PRD }, cache = {};
let V;
async function loadAll() {
  const meta = await datasetMeta(pool);
  const [WDY, WCH] = await Promise.all([loadTable(pool, 'weldDaily'), loadTable(pool, 'wire')]);
  Object.assign(S, { meta, cal: createCalendar(meta.end), WDY, WCH });
  V = makeViews(S);
  console.log(`weld read model: ${WDY.length} daily records, ${WCH.length} wire changes`);
}
async function loadRemote() {
  try {
    const [PROD, EVT, ORD, pm] = await Promise.all([callService(PRODUCTION, '/internal/weld-production'), callService(PRODUCTION, '/internal/weld-events'), callService(QUALITY, '/internal/orders-lite'), callService(PRODUCTION, '/plant-map')]);
    Object.assign(S, { PROD, EVT, ORD }); S.status = {};
    pm.areas.forEach(a => a.lines.forEach(l => l.machines.forEach(m => { S.status[MI[m.id].i] = m.st; })));
  } catch (e) { console.log('production/quality data unavailable yet:', e.message); return false; }
}
const ROLES = ['planthead', 'operator'];
const F = req => parseFilters(req.query, S.cal.END);
const safe = async (p, d = null) => { try { return await p; } catch { return d; } };
const app = svc.app;
app.get('/exec-box', h(async (req, res) => { requireRole(req, ['planthead']); res.json(V.execBox(F(req))); }));
app.get('/overview', h(async (req, res) => { requireRole(req, ROLES); res.json(V.overview(F(req))); }));
app.get('/params', h(async (req, res) => { requireRole(req, ROLES); res.json(V.params(F(req), req.query.cell)); }));
app.get('/consumables', h(async (req, res) => { requireRole(req, ROLES); res.json(V.consumables(F(req))); }));
app.get('/downtime', h(async (req, res) => { requireRole(req, ROLES); res.json(V.downtime(F(req))); }));
app.get('/quality', h(async (req, res) => { requireRole(req, ROLES); const rep = await safe(callService(QUALITY, '/internal/weld-repairs', { query: req.query })); res.json(V.quality(F(req), rep)); }));
app.get('/internal/insights', h(async (req, res) => res.json(V.insights(F(req)))));
app.post('/internal/reload', h(async (req, res) => { await loadAll(); await loadRemote(); res.json({ ok: true }); }));

await waitForDb(pool);
for (;;) { try { await loadAll(); break; } catch (e) { console.log('waiting for seed:', e.message); await new Promise(r => setTimeout(r, 3000)); } }
keepMasterInSync(cache);
(async function boot() { for (let i = 0; i < 60; i++) { if (await loadRemote() !== false) break; await new Promise(r => setTimeout(r, 5000)); } })(); setInterval(loadRemote, +env('REMOTE_SYNC_MS', 300000));
svc.state.ready = true;
svc.listen();

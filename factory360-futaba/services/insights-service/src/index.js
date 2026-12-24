// insights-service: aggregates the calculated AI insights from production, weld and quality services
// into one feed per screen. Stateless.
import { createService, callService, requireRole, h, env } from '@f360/service-kit';

const svc = createService({ name: 'insights-service', port: +env('PORT', 4007) });
const PRODUCTION = env('PRODUCTION_URL', 'http://localhost:4003'), WELD = env('WELD_URL', 'http://localhost:4006'), QUALITY = env('QUALITY_URL', 'http://localhost:4004');
const safe = async p => { try { return await p; } catch (e) { console.log('insight source unavailable:', e.message); return []; } };
const app = svc.app;
app.get('/exec', h(async (req, res) => { requireRole(req, ['planthead']);
  const [oee, weld, q] = await Promise.all([safe(callService(PRODUCTION, '/internal/insights/oee', { query: req.query })), safe(callService(WELD, '/internal/insights', { query: req.query })), safe(callService(QUALITY, '/internal/insights', { query: req.query }))]);
  res.json({ left: oee.slice(0, 4), right: [...oee.slice(4), ...q, ...weld.slice(0, 2)] }); }));
app.get('/oee', h(async (req, res) => { requireRole(req, ['planthead', 'operator']);
  const [oee, weld, alarms, q] = await Promise.all([safe(callService(PRODUCTION, '/internal/insights/oee', { query: req.query })), safe(callService(WELD, '/internal/insights', { query: req.query })), safe(callService(PRODUCTION, '/internal/insights/alarms', { query: req.query })), safe(callService(QUALITY, '/internal/insights', { query: req.query }))]);
  res.json({ oee: [...oee, ...q], weld, alarms }); }));
svc.state.ready = true;
svc.listen();

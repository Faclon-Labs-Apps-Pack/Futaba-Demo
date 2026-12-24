// master-data-service: machine master, product routes (inspection journeys) and form limits configuration.
// Owns schema `master`. Other services pull /internal/master every 30 s.
import { createService, createPool, waitForDb, datasetMeta, requireRole, httpError, h, env } from '@f360/service-kit';
import { MACH, PRD, AREAS, LINEN, STP, STG, specTxt, lbStages, lbStagesCfg, lbSpec, lbProducts } from '@f360/shared';

const svc = createService({ name: 'master-data-service', port: +env('PORT', 4002) });
const pool = createPool();
const ALL = ['planthead', 'operator', 'qualitysupervisor', 'qualityinspector'], ADMIN = ['planthead'];
const app = svc.app;
async function state() {
  const [m, p, l, g] = await Promise.all([pool.query('SELECT id,name,default_name FROM master.machines ORDER BY idx'), pool.query('SELECT code,route FROM master.products ORDER BY idx'), pool.query('SELECT machine_id,product_code,overrides FROM master.lb_limits'), pool.query('SELECT gate,overrides FROM master.gate_limits')]);
  return { machines: m.rows, products: p.rows, lbLimits: Object.fromEntries(l.rows.map(r => [r.machine_id + '|' + r.product_code, r.overrides])), gateLimits: Object.fromEntries(g.rows.map(r => [r.gate, r.overrides])) };
}
async function apply() { const s = await state(); s.machines.forEach(x => { const t = MACH.find(z => z.id === x.id); if (t) t.n = x.name; }); s.products.forEach(x => { const t = PRD.find(z => z.c === x.code); if (t) t.route = x.route; }); return s; }

app.get('/config', h(async (req, res) => { requireRole(req, ALL); const s = await apply(); const meta = await datasetMeta(pool);
  res.json({ meta, areas: AREAS.map(a => ({ id: a.id, name: a.n, lines: a.lines.map(l => ({ id: l, name: LINEN[l] })), color: a.c })), machines: MACH.map(m => ({ id: m.id, idx: m.i, name: m.n, defaultName: m.dn, area: m.a, line: m.l, ict: m.ict })), products: PRD.map(p => ({ code: p.c, name: p.n, category: p.cat, route: p.route })) }); }));
app.put('/machines/:id', h(async (req, res) => { const u = requireRole(req, ADMIN); const name = String(req.body?.name || '').trim().slice(0, 40); if (!name) throw httpError(400, 'name is required');
  const r = await pool.query('UPDATE master.machines SET name=$2, updated_at=now(), updated_by=$3 WHERE id=$1', [req.params.id, name, u.username]); if (!r.rowCount) throw httpError(404, 'unknown machine'); await apply(); res.json({ ok: true }); }));
app.post('/machines/reset', h(async (req, res) => { const u = requireRole(req, ADMIN); await pool.query('UPDATE master.machines SET name=default_name, updated_at=now(), updated_by=$1', [u.username]); await apply(); res.json({ ok: true }); }));
app.put('/products/:code/route', h(async (req, res) => { const u = requireRole(req, ADMIN); const order = ['PR', 'SP', 'MM', 'WL']; const rt = order.filter(a => (req.body?.route || []).includes(a)); if (!rt.length) throw httpError(400, 'select at least one area');
  const r = await pool.query('UPDATE master.products SET route=$2, updated_at=now(), updated_by=$3 WHERE code=$1', [req.params.code, [...rt, 'FQ'], u.username]); if (!r.rowCount) throw httpError(404, 'unknown product'); await apply(); res.json({ ok: true, route: [...rt, 'FQ'] }); }));
app.post('/products/reset', h(async (req, res) => { const u = requireRole(req, ADMIN); const def = { 'MUF-001': ['PR', 'SP', 'MM', 'WL', 'FQ'], 'MAN-001': ['PR', 'MM', 'WL', 'FQ'], 'SPN-001': ['SP', 'FQ'], 'PRS-001': ['PR', 'FQ'], 'WLD-001': ['PR', 'MM', 'WL', 'FQ'], 'HSH-001': ['PR', 'WL', 'FQ'], 'TLP-001': ['MM', 'WL', 'FQ'] };
  for (const [c, r] of Object.entries(def)) await pool.query('UPDATE master.products SET route=$2, updated_at=now(), updated_by=$3 WHERE code=$1', [c, r, u.username]); await apply(); res.json({ ok: true }); }));

app.get('/limits/logbook', h(async (req, res) => { requireRole(req, ALL); const s = await apply(); const m = MACH.find(x => x.id === req.query.machine) || MACH[0]; const ps = lbProducts(m); const pc = ps.some(p => p.c === req.query.product) ? req.query.product : ps[0]?.c;
  const def = pc ? lbStages(m, pc) : [], cur = pc ? lbStagesCfg(m, pc, s.lbLimits[m.id + '|' + pc]) : [];
  res.json({ machine: m.id, machineName: m.n, product: pc, products: ps.map(p => ({ v: p.c, l: `${p.c} · ${p.n}` })), changed: Object.keys(s.lbLimits[m.id + '|' + pc] || {}).length,
    stages: cur.map((st, si) => ({ n: st.n, ps: st.ps.map((p, pi) => ({ ...p, spec: lbSpec(p), def: def[si].ps[pi], defSpec: def[si].ps[pi].att ? (def[si].ps[pi].mand ? 'Mandatory' : 'Optional') : `${lbSpec(def[si].ps[pi])}${def[si].ps[pi].lo != null && def[si].ps[pi].hi != null ? ` (${def[si].ps[pi].lo}–${def[si].ps[pi].hi})` : ''}` })) })) }); }));
app.put('/limits/logbook', h(async (req, res) => { const u = requireRole(req, ADMIN); const { machine, product, values } = req.body || {}; const m = MACH.find(x => x.id === machine); if (!m) throw httpError(400, 'unknown machine');
  const def = lbStages(m, product); if (!def.length) throw httpError(400, 'no checklist for this machine and product'); const o = {};
  def.forEach((sg, si) => sg.ps.forEach((p, pi) => { const v = (values || {})[si + '|' + pi]; if (!v) return; const mand = !!v.mand; const n = { mand };
    if (!p.att) { n.nom = v.nom === '' || v.nom == null ? null : +v.nom; n.lo = v.lo === '' || v.lo == null ? null : +v.lo; n.hi = v.hi === '' || v.hi == null ? null : +v.hi; if (n.lo == null && n.hi == null) throw httpError(400, `${p.n}: set a Min or a Max`); if (n.lo != null && n.hi != null && n.lo > n.hi) throw httpError(400, `${p.n}: Min is above Max`); }
    const ch = p.att ? mand !== p.mand : (n.nom !== (p.nom ?? null) || n.lo !== p.lo || n.hi !== p.hi || mand !== p.mand); if (ch) o[si + '|' + pi] = n; }));
  if (Object.keys(o).length) await pool.query('INSERT INTO master.lb_limits(machine_id,product_code,overrides,updated_by) VALUES ($1,$2,$3,$4) ON CONFLICT (machine_id,product_code) DO UPDATE SET overrides=EXCLUDED.overrides, updated_at=now(), updated_by=EXCLUDED.updated_by', [m.id, product, JSON.stringify(o), u.username]);
  else await pool.query('DELETE FROM master.lb_limits WHERE machine_id=$1 AND product_code=$2', [m.id, product]);
  res.json({ ok: true, changed: Object.keys(o).length }); }));
app.delete('/limits/logbook', h(async (req, res) => { requireRole(req, ADMIN); await pool.query('DELETE FROM master.lb_limits WHERE machine_id=$1 AND product_code=$2', [req.query.machine, req.query.product]); res.json({ ok: true }); }));
app.get('/limits/gate/:gate', h(async (req, res) => { requireRole(req, ALL); const g = req.params.gate; if (!STP[g]) throw httpError(404, 'unknown gate'); const s = await state(); const o = s.gateLimits[g] || {};
  res.json({ gate: g, name: STG[g], gates: Object.keys(STP).map(a => ({ v: a, l: STG[a] })), params: STP[g].map((p, i) => { const c = { ...p, ...(o[i] || {}) }; return { ...c, i, type: p.fin ? 'Auto' : p.v ? 'OK / NG' : p.max ? 'One-sided (max)' : 'Two-sided', spec: specTxt(c), defSpec: specTxt(p) }; }) }); }));
app.put('/limits/gate/:gate', h(async (req, res) => { const u = requireRole(req, ADMIN); const g = req.params.gate; if (!STP[g]) throw httpError(404, 'unknown gate'); const o = {};
  STP[g].forEach((p, i) => { if (p.v || p.fin) return; const v = (req.body?.values || {})[i] || {}; const n = {}; if (v.tol !== '' && v.tol != null && +v.tol !== p.tol) n.tol = +v.tol; if (!p.max && v.nom !== '' && v.nom != null && +v.nom !== p.nom) n.nom = +v.nom; if (Object.keys(n).length) o[i] = n; });
  if (Object.keys(o).length) await pool.query('INSERT INTO master.gate_limits(gate,overrides,updated_by) VALUES ($1,$2,$3) ON CONFLICT (gate) DO UPDATE SET overrides=EXCLUDED.overrides, updated_at=now(), updated_by=EXCLUDED.updated_by', [g, JSON.stringify(o), u.username]);
  else await pool.query('DELETE FROM master.gate_limits WHERE gate=$1', [g]);
  res.json({ ok: true }); }));
app.delete('/limits/gate/:gate', h(async (req, res) => { requireRole(req, ADMIN); await pool.query('DELETE FROM master.gate_limits WHERE gate=$1', [req.params.gate]); res.json({ ok: true }); }));
app.get('/internal/master', h(async (req, res) => res.json(await state())));

await waitForDb(pool);
svc.state.ready = true;
svc.listen();

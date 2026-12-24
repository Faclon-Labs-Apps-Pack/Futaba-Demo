// Standalone (browser-only) backend: answers the same /api routes as the API gateway + microservices,
// using the services' own view builders and the shared calculation layer, so screens are identical.
// Used when the web app is built with `--mode standalone` (static/CSR hosting with no backend).
import { createCalendar, createLogbook, MACH, PRD, MI, AREAS, LINEN, STP, STG, specTxt, lbStages, lbStagesCfg, lbSpec, lbProducts, pad, dIdx, ROLES, SERVICE_ACCESS } from '@f360/shared';
import { parseFilters, B, WL0 } from '@f360/shared/calc';
import { makeViews as productionViews } from '../../../../services/production-service/src/views.js';
import { makeViews as qualityViews } from '../../../../services/quality-service/src/views.js';
import { makeViews as logbookViews } from '../../../../services/logbook-service/src/views.js';
import { makeViews as weldViews } from '../../../../services/weld-service/src/views.js';
import { buildDataset, upsert, masterStore, save, DEFAULT_ROUTES } from './dataset.js';

// Demo accounts (same as the seed job). The password is the public demo password shown on the login page.
const DEMO_PASSWORD = import.meta.env?.VITE_DEMO_PASSWORD || 'Demo@123';
const USERS = { planthead: 'Suresh Menon', operator: 'Amit Pawar', qualitysupervisor: 'Meera Iyer', qualityinspector: 'Anita Deshmukh' };
const TTL_MS = 12 * 3600e3;

const httpError = (status, msg) => Object.assign(new Error(msg), { status, expose: true });
function requireRole(ctx, roles) { if (!roles.includes(ctx.user.role)) throw httpError(403, 'not allowed for your role'); return ctx.user; }
const safe = (fn, d = null) => { try { return fn(); } catch (e) { console.warn('[standalone] dependency failed:', e.message); return d; } };

// ---- token (unsigned: everything runs in this browser anyway) ----------------------------------------
const b64 = s => btoa(unescape(encodeURIComponent(s)));
const unb64 = s => decodeURIComponent(escape(atob(s)));
const issue = user => 'local.' + b64(JSON.stringify({ ...user, exp: Date.now() + TTL_MS }));
function verify(token) {
  try { const p = JSON.parse(unb64(String(token).replace(/^local\./, ''))); if (p.exp > Date.now() && USERS[p.username] && ROLES[p.role]) return { username: p.username, name: p.name, role: p.role }; }
  catch { /* fall through */ }
  return null;
}

// ---- in-memory "services" -----------------------------------------------------------------------------
let ctxPromise = null;
function boot() {
  const t0 = performance.now();
  const D = buildDataset();
  const cal = createCalendar(D.meta.end), meta = D.meta;
  const cache = { get lbLimits() { return masterStore().lbLimits; }, get gateLimits() { return masterStore().gateLimits; } };
  // quality-service loadAll() normalisation
  D.ORD.forEach(o => { o.params = undefined; o.mach = o.mach || {}; });
  D.INS.forEach(x => { if (!x.params) delete x.params; if (x.fp == null) x.fp = -1; });
  const P = { meta, cal, PROD: D.PROD, EVT: D.EVT, ALM: D.ALM, SNAP: D.SNAP.sort((a, b) => a.i - b.i), ORD: D.ORD, products: PRD };
  P.orderRef = i => P.ORD[i];
  const Q = { meta, cal, ORD: D.ORD, INS: D.INS, RWK: D.RWK };
  const L = { meta, cal, LB: D.LB.sort((a, b) => a.ts - b.ts), LR: D.LR, ORDL: D.ORD };
  L.lbx = createLogbook({ LB: L.LB, LR: L.LR, getLimits: (mid, pc) => cache.lbLimits?.[mid + '|' + pc], getEnd: () => cal.END });
  const W = { meta, cal, WDY: D.WDY, WCH: D.WCH, PROD: D.PROD.filter(r => r.m >= WL0), EVT: D.EVT.filter(e => e.m >= WL0), ORD: D.ORD, status: {}, products: PRD };
  const V = { p: productionViews(P), q: qualityViews(Q), l: logbookViews(L, cache), w: null };
  V.p.plantMap().areas.forEach(a => a.lines.forEach(l => l.machines.forEach(m => { W.status[MI[m.id].i] = m.st; })));
  V.w = weldViews(W);
  console.info(`[standalone] demo dataset ready in ${Math.round(performance.now() - t0)} ms: ${D.PROD.length} records, ${D.ORD.length} orders, ${D.INS.length} inspections, ${D.LB.length} logbook entries`);
  return { cal, meta, cache, P, Q, L, W, V };
}
const getCtx = () => (ctxPromise ||= Promise.resolve().then(boot));

// ---- routes -------------------------------------------------------------------------------------------
const ALL = ['planthead', 'operator', 'qualitysupervisor', 'qualityinspector'];
const QROLES = ['planthead', 'qualitysupervisor', 'qualityinspector'];
const routes = [];
const on = (method, pattern, fn) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, fn });
};

// auth-service
on('POST', '/auth/login', ({ body }) => {
  const { username, password } = body || {};
  if (!username || !password) throw httpError(400, 'username and password are required');
  const u = String(username).trim().toLowerCase();
  if (!USERS[u] || String(password) !== DEMO_PASSWORD) throw httpError(401, 'Invalid username or password.');
  const user = { username: u, name: USERS[u], role: u };
  return { token: issue(user), user: { ...user, ...ROLES[u] } };
});
on('GET', '/auth/me', ({ user }) => ({ ...user, ...ROLES[user.role] }));

// master-data-service
const masterState = () => { const m = masterStore(); return { lbLimits: m.lbLimits, gateLimits: m.gateLimits }; };
on('GET', '/master/config', (c, X) => { requireRole(c, ALL);
  return { meta: X.meta, areas: AREAS.map(a => ({ id: a.id, name: a.n, lines: a.lines.map(l => ({ id: l, name: LINEN[l] })), color: a.c })), machines: MACH.map(m => ({ id: m.id, idx: m.i, name: m.n, defaultName: m.dn, area: m.a, line: m.l, ict: m.ict })), products: PRD.map(p => ({ code: p.c, name: p.n, category: p.cat, route: p.route })) }; });
on('PUT', '/master/machines/:id', c => { requireRole(c, ['planthead']); const name = String(c.body?.name || '').trim().slice(0, 40); if (!name) throw httpError(400, 'name is required');
  const m = MACH.find(x => x.id === c.params.id); if (!m) throw httpError(404, 'unknown machine'); m.n = name; masterStore().names[m.id] = name; save(); return { ok: true }; });
on('POST', '/master/machines/reset', c => { requireRole(c, ['planthead']); MACH.forEach(m => { m.n = m.dn; }); masterStore().names = {}; save(); return { ok: true }; });
on('PUT', '/master/products/:code/route', c => { requireRole(c, ['planthead']); const order = ['PR', 'SP', 'MM', 'WL']; const rt = order.filter(a => (c.body?.route || []).includes(a)); if (!rt.length) throw httpError(400, 'select at least one area');
  const p = PRD.find(x => x.c === c.params.code); if (!p) throw httpError(404, 'unknown product'); p.route = [...rt, 'FQ']; masterStore().routes[p.c] = p.route.slice(); save(); return { ok: true, route: p.route }; });
on('POST', '/master/products/reset', c => { requireRole(c, ['planthead']); PRD.forEach(p => { p.route = DEFAULT_ROUTES[p.c].slice(); }); masterStore().routes = {}; save(); return { ok: true }; });
on('GET', '/master/limits/logbook', c => { requireRole(c, ALL); const s = masterState(); const m = MACH.find(x => x.id === c.query.machine) || MACH[0]; const ps = lbProducts(m); const pc = ps.some(p => p.c === c.query.product) ? c.query.product : ps[0]?.c;
  const def = pc ? lbStages(m, pc) : [], cur = pc ? lbStagesCfg(m, pc, s.lbLimits[m.id + '|' + pc]) : [];
  return { machine: m.id, machineName: m.n, product: pc, products: ps.map(p => ({ v: p.c, l: `${p.c} · ${p.n}` })), changed: Object.keys(s.lbLimits[m.id + '|' + pc] || {}).length,
    stages: cur.map((st, si) => ({ n: st.n, ps: st.ps.map((p, pi) => ({ ...p, spec: lbSpec(p), def: def[si].ps[pi], defSpec: def[si].ps[pi].att ? (def[si].ps[pi].mand ? 'Mandatory' : 'Optional') : `${lbSpec(def[si].ps[pi])}${def[si].ps[pi].lo != null && def[si].ps[pi].hi != null ? ` (${def[si].ps[pi].lo}–${def[si].ps[pi].hi})` : ''}` })) })) }; });
on('PUT', '/master/limits/logbook', c => { requireRole(c, ['planthead']); const { machine, product, values } = c.body || {}; const m = MACH.find(x => x.id === machine); if (!m) throw httpError(400, 'unknown machine');
  const def = lbStages(m, product); if (!def.length) throw httpError(400, 'no checklist for this machine and product'); const o = {};
  def.forEach((sg, si) => sg.ps.forEach((p, pi) => { const v = (values || {})[si + '|' + pi]; if (!v) return; const mand = !!v.mand; const n = { mand };
    if (!p.att) { n.nom = v.nom === '' || v.nom == null ? null : +v.nom; n.lo = v.lo === '' || v.lo == null ? null : +v.lo; n.hi = v.hi === '' || v.hi == null ? null : +v.hi; if (n.lo == null && n.hi == null) throw httpError(400, `${p.n}: set a Min or a Max`); if (n.lo != null && n.hi != null && n.lo > n.hi) throw httpError(400, `${p.n}: Min is above Max`); }
    const ch = p.att ? mand !== p.mand : (n.nom !== (p.nom ?? null) || n.lo !== p.lo || n.hi !== p.hi || mand !== p.mand); if (ch) o[si + '|' + pi] = n; }));
  const L = masterStore().lbLimits; if (Object.keys(o).length) L[m.id + '|' + product] = o; else delete L[m.id + '|' + product]; save();
  return { ok: true, changed: Object.keys(o).length }; });
on('DELETE', '/master/limits/logbook', c => { requireRole(c, ['planthead']); delete masterStore().lbLimits[c.query.machine + '|' + c.query.product]; save(); return { ok: true }; });
on('GET', '/master/limits/gate/:gate', c => { requireRole(c, ALL); const g = c.params.gate; if (!STP[g]) throw httpError(404, 'unknown gate'); const o = masterState().gateLimits[g] || {};
  return { gate: g, name: STG[g], gates: Object.keys(STP).map(a => ({ v: a, l: STG[a] })), params: STP[g].map((p, i) => { const cc = { ...p, ...(o[i] || {}) }; return { ...cc, i, type: p.fin ? 'Auto' : p.v ? 'OK / NG' : p.max ? 'One-sided (max)' : 'Two-sided', spec: specTxt(cc), defSpec: specTxt(p) }; }) }; });
on('PUT', '/master/limits/gate/:gate', c => { requireRole(c, ['planthead']); const g = c.params.gate; if (!STP[g]) throw httpError(404, 'unknown gate'); const o = {};
  STP[g].forEach((p, i) => { if (p.v || p.fin) return; const v = (c.body?.values || {})[i] || {}; const n = {}; if (v.tol !== '' && v.tol != null && +v.tol !== p.tol) n.tol = +v.tol; if (!p.max && v.nom !== '' && v.nom != null && +v.nom !== p.nom) n.nom = +v.nom; if (Object.keys(n).length) o[i] = n; });
  const G = masterStore().gateLimits; if (Object.keys(o).length) G[g] = o; else delete G[g]; save(); return { ok: true }; });
on('DELETE', '/master/limits/gate/:gate', c => { requireRole(c, ['planthead']); delete masterStore().gateLimits[c.params.gate]; save(); return { ok: true }; });

// production-service
const PR = { exec: ['planthead'], oee: ['planthead', 'operator'] };
on('GET', '/production/exec', async (c, X) => { requireRole(c, PR.exec); const f = c.F(); const fpy = safe(() => X.V.q.fpyByArea(f)); return X.V.p.exec(f, fpy); });
on('GET', '/production/plant-map', (c, X) => { requireRole(c, ALL); return X.V.p.plantMap(); });
on('GET', '/production/kpis', (c, X) => { requireRole(c, ALL); return X.V.p.kpis(c.F()); });
on('GET', '/production/oee/overview', (c, X) => { requireRole(c, PR.oee); return X.V.p.oeeOverview(c.F(), c.query.open); });
on('GET', '/production/oee/downtime', (c, X) => { requireRole(c, PR.oee); return X.V.p.oeeDown(c.F()); });
on('GET', '/production/oee/performance', (c, X) => { requireRole(c, PR.oee); return X.V.p.oeePerf(c.F()); });
on('GET', '/production/oee/alarms', (c, X) => { requireRole(c, PR.oee); return X.V.p.oeeAlarms(c.F()); });
on('GET', '/production/order/:idx', (c, X) => { requireRole(c, ALL); return X.V.p.orderProduction(+c.params.idx); });

// quality-service
const weldRepairs = (X, f) => { const out = { total: 0 }; X.Q.RWK.filter(r => r.a === 'WL' && r.st && r.d >= f.from && r.d <= f.to).forEach(r => { out.total++; out[r.m] = (out[r.m] || 0) + 1; }); return out; };
on('GET', '/quality/summary', (c, X) => { requireRole(c, QROLES); const f = c.F(); return X.V.q.summary(f, safe(() => X.V.p.kpis(f)), safe(() => X.V.l.summary(f))); });
on('GET', '/quality/log', (c, X) => { requireRole(c, QROLES); const f = c.F(); const lb = c.query.src === 'gate' || c.query.defect ? [] : safe(() => X.V.l.inspectionRows(f, c.query.q || ''), []); return X.V.q.log(f, c.query.q || '', c.query.res || '', c.query.src || '', lb); });
on('GET', '/quality/inspections/:id', (c, X) => { const u = requireRole(c, ALL); const x = X.Q.INS[+c.params.id - 1]; if (!x) throw httpError(404, 'not found'); return X.V.q.insDetail(x, u); });
on('POST', '/quality/inspections/:id/approve', (c, X) => { requireRole(c, ['qualitysupervisor']); const x = X.Q.INS[+c.params.id - 1]; if (!x) throw httpError(404, 'not found'); x.appr = 'Approved'; upsert('inspections', x); return { ok: true }; });
on('GET', '/quality/journey/search', (c, X) => { requireRole(c, ALL); const { Q, cal } = X; const q = String(c.query.q || '').trim().toUpperCase();
  const hit = q.length >= 3 ? Q.ORD.filter(o => o.id.includes(q) || o.batch.includes(q) || PRD[o.p].c === q).slice(-14).reverse() : [];
  const recent = [...new Set(Q.RWK.slice(-60).map(r => r.o))].slice(-8).reverse();
  const def = (Q.RWK.filter(r => r.status === 'Accepted' && Q.ORD[r.o].route.length >= 5).pop() || Q.RWK[Q.RWK.length - 1] || { o: 0 }).o;
  const lite = o => ({ oi: o.i, id: o.id, product: PRD[o.p].c, date: cal.fD(o.d) });
  return { hits: hit.map(lite), recent: recent.map(i => lite(Q.ORD[i])), defaultOrder: def, exact: Q.ORD.find(o => o.id === q || o.batch === q)?.i ?? null }; });
on('GET', '/quality/journey/:oi', (c, X) => { const u = requireRole(c, ALL); const o = X.Q.ORD[+c.params.oi]; if (!o) throw httpError(404, 'order not found');
  return X.V.q.journey(o.i, c.query.k != null ? +c.query.k : null, u, safe(() => X.V.l.byBatch(o.batch), [])); });
on('GET', '/quality/order/:oi', (c, X) => { const u = requireRole(c, ALL); const { Q, cal, V } = X; const o = Q.ORD[+c.params.oi]; if (!o) throw httpError(404, 'order not found');
  const prod = u.role === 'qualityinspector' ? null : safe(() => V.p.orderProduction(o.i)); const lb = safe(() => V.l.byBatch(o.batch), []);
  const rw = Q.RWO.get(o.i) || [];
  return { title: `${o.id} · ${PRD[o.p].c} ${PRD[o.p].n}`, journey: u.role === 'operator' ? null : V.q.journey(o.i, c.query.k != null ? +c.query.k : null, u, lb), info: { product: `${PRD[o.p].c} ${PRD[o.p].n}`, batch: o.batch, date: cal.fD(o.d) },
    production: prod ? B.table(['Date', 'Shift', 'Machine', 'Operator', 'Planned', 'Actual', 'Good', 'Rejected', 'Rework', 'Downtime', 'OEE'], prod.records.map(cells => ({ cells })), { size: 30, stack: false }) : null,
    events: prod ? B.table(['Machine', 'Start', 'Duration', 'Reason', 'Category', 'Operator'], prod.events.map(cells => ({ cells })), { size: 30, stack: false }) : null,
    rework: u.role === 'operator' ? null : B.table(['Defect ID', 'Stage', 'Defect', 'Activity', 'Employee', 'Duration', 'Re-inspection', 'Status'], rw.map(r => ({ cells: [r.defId, r.a, r.def, r.act || '—', r.emp || '—', r.dur ? r.dur + ' min' : '—', r.res || '—', r.status] })), { size: 20, stack: false }) }; });
on('GET', '/quality/new/open-orders', (c, X) => { requireRole(c, QROLES); return X.V.q.openOrders(); });
on('GET', '/quality/new/form/:oi', (c, X) => { requireRole(c, QROLES); return X.V.q.newForm(+c.params.oi, X.cache.gateLimits); });
on('POST', '/quality/inspections', (c, X) => { const u = requireRole(c, ['qualityinspector', 'qualitysupervisor']); const { Q, V } = X; const { x, r } = V.q.buildInspection(c.body || {}, u, X.cache.gateLimits);
  Q.INS.push(x); upsert('inspections', x); if (r) { Q.RWK.push(r); upsert('gateRework', r); } Q.reindex();
  c.status = 201; return { id: x.id, label: 'INS-' + pad(x.id, 6), result: x.res, reworkId: r?.id || null }; });
on('POST', '/quality/orders', (c, X) => { requireRole(c, ['qualityinspector', 'qualitysupervisor', 'planthead']); const { Q, cal } = X; const p = PRD.findIndex(x => x.c === c.body?.product); if (p < 0) throw httpError(400, 'unknown product');
  const pq = Math.max(1, +c.body.qty || 12), now = new Date(), k = String(now.getFullYear() % 100) + pad(now.getMonth() + 1) + pad(now.getDate()), n = Q.ORD.filter(o => o.user && o.id.startsWith('PO-' + k)).length + 1;
  const o = { i: Q.ORD.length, id: `PO-${k}-N${pad(n)}`, p, d: Math.min(cal.END, dIdx(now)), s: 0, batch: `LOT-${k}-${PRD[p].c.slice(0, 3)}-N${n}`, route: PRD[p].route.slice(), plan: pq, pq, act: 0, mach: {}, wire: 0, user: true };
  Q.ORD.push(o); upsert('orders', o); Q.reindex(); c.status = 201; return { oi: o.i, id: o.id, route: o.route }; });
on('GET', '/quality/rework/analytics', (c, X) => { requireRole(c, ['planthead', 'qualitysupervisor']); const k = safe(() => X.V.p.kpis(parseFilters({ ...c.query, inspector: '', defect: '', operator: '' }, X.cal.END))); return X.V.q.reworkAnalytics(c.F(), k); });
on('GET', '/quality/rework/log', (c, X) => { requireRole(c, QROLES); return X.V.q.reworkLog(c.F()); });
on('GET', '/quality/rework/open', (c, X) => { const u = requireRole(c, ['qualityinspector', 'qualitysupervisor']); return X.V.q.reworkOpen(c.query.sel, u); });
on('POST', '/quality/rework/:id/:step', (c, X) => { const u = requireRole(c, ['qualityinspector', 'qualitysupervisor']); const ch = X.V.q.reworkStep(c.params.id, c.params.step, c.body || {}, u);
  ch.ins.forEach(x => upsert('inspections', x)); ch.rw.forEach(r => upsert('gateRework', r)); return { ok: true, status: ch.rw[0].status, next: ch.rw[1]?.id || null }; });

// logbook-service
const getS = (X, id) => { const x = X.L.LB.find(z => z.id === id); if (!x) throw httpError(404, 'entry not found'); return x; };
const getR = (X, id) => { const r = X.L.LR.find(z => z.id === id); if (!r) throw httpError(404, 'rework not found'); return r; };
function persist(X, x, extra = []) { x.u = true; upsert('sessions', x); for (const r of [...X.L.LR.filter(r => r.qi === x.id), ...extra]) { r.u = true; upsert('lbRework', r); } }
on('GET', '/logbook/home', (c, X) => { requireRole(c, ALL); return X.V.l.home(); });
on('GET', '/logbook/start-options', (c, X) => { requireRole(c, ALL); return X.V.l.startOptions(c.query.machine, c.query.product); });
on('POST', '/logbook/sessions', (c, X) => { const u = requireRole(c, ALL); const { op, machine, product, pid } = c.body || {};
  const m = MACH.find(x => x.id === machine); if (!m) throw httpError(400, 'unknown machine'); if (!pid) throw httpError(400, 'enter a product ID');
  const x = X.L.lbx.lbNew(op || u.name, m.i, product, String(pid).trim().toUpperCase(), Date.now(), true);
  if (!x.stages.length) { X.L.LB.pop(); throw httpError(400, 'no checklist configured for this machine and product'); }
  persist(X, x); c.status = 201; return { id: x.id, stages: x.stages.length }; });
on('GET', '/logbook/sessions/:id', (c, X) => { const u = requireRole(c, ALL); return X.V.l.sessionView(getS(X, c.params.id), u); });
on('POST', '/logbook/sessions/:id/submit', (c, X) => { const u = requireRole(c, ALL); const x = getS(X, c.params.id), st = x.stages[x.cur];
  if (!st || !['active', 'reinspect'].includes(st.st)) throw httpError(409, 'this stage is not open for measurement');
  const vals = (c.body?.values || []).map((v, i) => v === '' || v == null ? '' : st.ps[i]?.att ? v : +v);
  const miss = st.ps.filter((p, i) => p.mand && (vals[i] === '' || vals[i] == null)).length; if (miss) throw httpError(400, `${miss} mandatory measurement(s) missing`);
  const pass = X.L.lbx.lbSubmit(x, vals, Date.now(), u.name); persist(X, x); return { pass, status: x.status }; });
on('POST', '/logbook/sessions/:id/rework', (c, X) => { const u = requireRole(c, ALL); const x = getS(X, c.params.id); if (x.stages[x.cur]?.st !== 'fail') throw httpError(409, 'stage has not failed');
  const r = X.L.lbx.lbRework(x, Date.now(), u.name); persist(X, x, [r]); c.status = 201; return { id: r.id }; });
on('POST', '/logbook/sessions/:id/hold', (c, X) => { const u = requireRole(c, ALL); const x = getS(X, c.params.id); if (x.stages[x.cur]?.st !== 'fail') throw httpError(409, 'stage has not failed');
  X.L.lbx.lbHold(x, String(c.body?.why || '').trim(), u.name, Date.now()); persist(X, x); return { ok: true }; });
on('POST', '/logbook/sessions/:id/hold-release', (c, X) => { const u = requireRole(c, QROLES); const x = getS(X, c.params.id); if (x.status !== 'On hold') throw httpError(409, 'entry is not on hold');
  const act = c.body?.act, rem = String(c.body?.rem || '').trim(); if (!['rework', 'concession', 'scrap'].includes(act)) throw httpError(400, 'unknown decision'); if (act === 'concession' && !rem) throw httpError(400, 'add review remarks to release on concession');
  const r = X.L.lbx.lbHoldRelease(x, act, u.name, rem, Date.now()); persist(X, x, r ? [r] : []); return { ok: true, rework: r?.id || null }; });
on('POST', '/logbook/sessions/:id/close', (c, X) => { const u = requireRole(c, ALL); const x = getS(X, c.params.id); if (x.status !== 'Final PASS') throw httpError(409, 'not all stages have passed'); X.L.lbx.lbClose(x, u.name, Date.now()); persist(X, x); return { ok: true }; });
on('GET', '/logbook/rework-board', (c, X) => { requireRole(c, ALL); return X.V.l.reworkBoard(c.query.sel); });
on('POST', '/logbook/rework/:id/assign', (c, X) => { const u = requireRole(c, ALL); const r = getR(X, c.params.id); if (r.status !== 'Awaiting assignment') throw httpError(409, 'already assigned'); if (!c.body?.reason) throw httpError(400, 'rework reason is mandatory');
  X.L.lbx.lbAssign(r, c.body.reason, c.body.op, u.name, Date.now()); persist(X, getS(X, r.qi), [r]); return { ok: true }; });
on('POST', '/logbook/rework/:id/start', (c, X) => { requireRole(c, ALL); const r = getR(X, c.params.id); if (r.status !== 'Assigned') throw httpError(409, 'rework must be assigned first'); X.L.lbx.lbRStart(r, Date.now()); persist(X, getS(X, r.qi), [r]); return { ok: true }; });
on('POST', '/logbook/rework/:id/complete', (c, X) => { requireRole(c, ALL); const r = getR(X, c.params.id); if (r.status !== 'In progress') throw httpError(409, 'rework not in progress'); const a = String(c.body?.action || '').trim(); if (!a) throw httpError(400, 'enter the corrective action taken');
  X.L.lbx.lbRDone(r, a, Date.now()); persist(X, getS(X, r.qi), [r]); return { ok: true, duration: r.dur }; });
on('GET', '/logbook/trace', (c, X) => { requireRole(c, ALL); return X.V.l.trace(c.query.pid); });
on('GET', '/logbook/reports', (c, X) => { requireRole(c, ALL); return X.V.l.reports(c.F()); });

// weld-service
const WR = ['planthead', 'operator'];
on('GET', '/weld/exec-box', (c, X) => { requireRole(c, ['planthead']); return X.V.w.execBox(c.F()); });
on('GET', '/weld/overview', (c, X) => { requireRole(c, WR); return X.V.w.overview(c.F()); });
on('GET', '/weld/params', (c, X) => { requireRole(c, WR); return X.V.w.params(c.F(), c.query.cell); });
on('GET', '/weld/consumables', (c, X) => { requireRole(c, WR); return X.V.w.consumables(c.F()); });
on('GET', '/weld/downtime', (c, X) => { requireRole(c, WR); return X.V.w.downtime(c.F()); });
on('GET', '/weld/quality', (c, X) => { requireRole(c, WR); const f = c.F(); return X.V.w.quality(f, safe(() => weldRepairs(X, f))); });

// insights-service
on('GET', '/insights/exec', (c, X) => { requireRole(c, ['planthead']); const f = c.F();
  const oee = safe(() => X.V.p.insights(f), []), weld = safe(() => X.V.w.insights(f), []), q = safe(() => X.V.q.defectInsight(f), []);
  return { left: oee.slice(0, 4), right: [...oee.slice(4), ...q, ...weld.slice(0, 2)] }; });
on('GET', '/insights/oee', (c, X) => { requireRole(c, ['planthead', 'operator']); const f = c.F();
  return { oee: [...safe(() => X.V.p.insights(f), []), ...safe(() => X.V.q.defectInsight(f), [])], weld: safe(() => X.V.w.insights(f), []), alarms: safe(() => X.V.p.alarmInsights(f), []) }; });

// ---- gateway ------------------------------------------------------------------------------------------
const json = v => (v === undefined ? null : JSON.parse(JSON.stringify(v))); // same isolation as an HTTP round trip

/**
 * Handle one API request in the browser. `path` is relative to /api (e.g. "/auth/login").
 * Resolves to { status, data } like an HTTP response; never rejects.
 */
export async function localRequest({ method = 'GET', path, query = {}, body, token }) {
  try {
    if (path === '/health') return { status: 200, data: Object.fromEntries(Object.keys(SERVICE_ACCESS).map(k => [k, 'ready'])) };
    const service = path.split('/')[1];
    if (!SERVICE_ACCESS[service] || path.split('/')[2] === 'internal') return { status: 404, data: { error: 'unknown API route' } };
    let user = null;
    if (!(service === 'auth' && path === '/auth/login')) {
      if (!token) return { status: 401, data: { error: 'not signed in' } };
      user = verify(token);
      if (!user) return { status: 401, data: { error: 'session expired – sign in again' } };
      if (!SERVICE_ACCESS[service].includes(user.role)) return { status: 403, data: { error: 'not allowed for your role' } };
    }
    let hit = null, params = {}, pathKnown = false;
    for (const r of routes) {
      const m = r.re.exec(path); if (!m) continue;
      pathKnown = true; if (r.method !== method) continue;
      hit = r; params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])); break;
    }
    if (!hit) return pathKnown ? { status: 405, data: { error: 'method not allowed' } } : { status: 404, data: { error: 'not found' } };
    const X = await getCtx();
    const q = Object.fromEntries(Object.entries(query).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, String(v)]));
    const ctx = { params, query: q, body: json(body), user, status: 200, F: () => parseFilters(q, X.cal.END) };
    const data = await hit.fn(ctx, X);
    return { status: ctx.status, data: json(data) };
  } catch (e) {
    if (!e.expose) console.error('[standalone] request failed', method, path, e);
    return { status: e.status || 500, data: { error: e.expose ? e.message : 'internal error', detail: e.expose ? undefined : e.message } };
  }
}

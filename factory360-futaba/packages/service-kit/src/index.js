// Common runtime for every Factory360 microservice: Express app, health checks,
// user context from the API gateway, internal service calls and PostgreSQL helpers.
import express from 'express';
import pg from 'pg';
import { TABLES, toRow, insertCols, fromRow, selectSql, MACH, PRD } from '@f360/shared/schema-and-master';

export const env = (k, d) => (process.env[k] ?? d);
export const INTERNAL_TOKEN = env('INTERNAL_TOKEN', 'dev-internal-token');

export function createPool() {
  const pool = new pg.Pool({ connectionString: env('DATABASE_URL', 'postgres://f360:f360@localhost:5432/factory360'), max: +env('DB_POOL_MAX', 5) });
  pool.on('error', e => console.error(JSON.stringify({ level: 'error', msg: 'pg pool error', err: e.message })));
  return pool;
}
export async function waitForDb(pool, tries = 40) {
  for (let i = 1; i <= tries; i++) {
    try { await pool.query('SELECT 1'); return; } catch (e) { console.log(`waiting for database (${i}/${tries}): ${e.message}`); await new Promise(r => setTimeout(r, 1500)); }
  }
  throw new Error('database not reachable');
}

/** Wrap async route handlers so errors reach the error middleware. */
export const h = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function createService({ name, port }) {
  const app = express();
  const state = { ready: false };
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));
  app.use((req, res, next) => {
    const t = Date.now();
    const raw = req.headers['x-user'];
    if (raw) { try { req.user = JSON.parse(Buffer.from(String(raw), 'base64').toString('utf8')); } catch { req.user = null; } }
    req.internal = req.headers['x-internal-token'] === INTERNAL_TOKEN;
    res.on('finish', () => { if (req.path !== '/healthz') console.log(JSON.stringify({ svc: name, m: req.method, p: req.path, s: res.statusCode, ms: Date.now() - t, u: req.user?.username })); });
    next();
  });
  app.get('/healthz', (req, res) => res.json({ ok: true, service: name }));
  app.get('/readyz', (req, res) => res.status(state.ready ? 200 : 503).json({ ready: state.ready, service: name }));
  app.use('/internal', (req, res, next) => req.internal ? next() : res.status(403).json({ error: 'internal only' }));
  return {
    app, state,
    listen() {
      app.use((req, res) => res.status(404).json({ error: 'not found' }));
      app.use((err, req, res, next) => { console.error(JSON.stringify({ svc: name, level: 'error', p: req.path, err: err.message, stack: err.stack?.split('\n').slice(0, 3).join(' | ') })); res.status(err.status || 500).json({ error: err.expose ? err.message : 'internal error', detail: err.expose ? undefined : err.message }); });
      app.listen(port, env('HOST'), () => console.log(`${name} listening on ${env('HOST') || '*'}:${port}`));
    },
  };
}
export const httpError = (status, msg) => Object.assign(new Error(msg), { status, expose: true });
export function requireUser(req) { if (!req.user && !req.internal) throw httpError(401, 'not signed in'); return req.user; }
export function requireRole(req, roles) { const u = requireUser(req); if (u && !roles.includes(u.role)) throw httpError(403, 'not allowed for your role'); return u; }

/** Call another service over the cluster network with the internal token. */
export async function callService(base, path, { method = 'GET', query, body, user } = {}) {
  const url = new URL(path, base);
  if (query) for (const [k, v] of Object.entries(query)) if (v != null && v !== '') url.searchParams.set(k, v);
  const headers = { 'x-internal-token': INTERNAL_TOKEN, 'content-type': 'application/json' };
  if (user) headers['x-user'] = Buffer.from(JSON.stringify(user)).toString('base64');
  const r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(+env('INTERNAL_TIMEOUT_MS', 15000)) });
  if (!r.ok) throw new Error(`${method} ${url.pathname} -> ${r.status}`);
  return r.json();
}

/** Load a table into in-memory objects (read model). */
export async function loadTable(pool, key) {
  const def = TABLES[key];
  const { rows } = await pool.query(selectSql(def));
  return rows.map(r => fromRow(def, r));
}
/** Upsert one object into its table. */
export async function upsert(pool, key, obj) {
  const def = TABLES[key], cols = insertCols(def), vals = toRow(def, obj);
  const conflict = def.key ? (def.time ? `${def.key}, ${def.time[0]}` : def.key) : null;
  const set = cols.filter(c => c !== def.key).map(c => `${c}=EXCLUDED.${c}`).join(',');
  const sql = `INSERT INTO ${def.schema}.${def.table} (${cols.join(',')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(',')})` + (conflict ? ` ON CONFLICT (${conflict}) DO UPDATE SET ${set}` : '');
  await pool.query(sql, vals);
}
/** Bulk insert (used by the seed job). */
export async function bulkInsert(pool, key, objs, batch = 800) {
  const def = TABLES[key], cols = insertCols(def);
  for (let i = 0; i < objs.length; i += batch) {
    const chunk = objs.slice(i, i + batch), vals = [], ph = [];
    chunk.forEach((o, r) => { const row = toRow(def, o); ph.push('(' + row.map((_, c) => '$' + (r * cols.length + c + 1)).join(',') + ')'); vals.push(...row); });
    await pool.query(`INSERT INTO ${def.schema}.${def.table} (${cols.join(',')}) VALUES ${ph.join(',')}`, vals);
  }
}
export async function datasetMeta(pool) {
  const { rows } = await pool.query(`SELECT value FROM master.dataset WHERE key='meta'`);
  if (!rows.length) throw new Error('dataset not seeded – run the seed job');
  return rows[0].value;
}

/** Pull editable master data (names, routes, limits) from master-data-service into this process. */
export async function syncMaster(cache) {
  const base = env('MASTER_URL', 'http://localhost:4002');
  try {
    const m = await callService(base, '/internal/master');
    for (const x of m.machines) { const t = MACH.find(z => z.id === x.id); if (t) t.n = x.name; }
    for (const p of m.products) { const t = PRD.find(z => z.c === p.code); if (t) t.route = p.route; }
    cache.lbLimits = m.lbLimits || {}; cache.gateLimits = m.gateLimits || {};
  } catch (e) { console.log(JSON.stringify({ level: 'warn', msg: 'master sync failed', err: e.message })); }
}
export function keepMasterInSync(cache, ms = +env('MASTER_SYNC_MS', 30000)) { syncMaster(cache); return setInterval(() => syncMaster(cache), ms); }

// Loads the two-year simulated Futaba dataset, master data and demo users.
// Idempotent: skips when already seeded unless SEED_FORCE=true.
import bcrypt from 'bcryptjs';
import { createPool, waitForDb, bulkInsert, env } from '@f360/service-kit';
import { generate } from '@f360/shared/generate';
import { MACH, PRD } from '@f360/shared';

const pool = createPool();
await waitForDb(pool);
const force = env('SEED_FORCE', 'false') === 'true';
const has = await pool.query(`SELECT 1 FROM master.dataset WHERE key='meta'`);
if (has.rowCount && !force) { console.log('dataset already seeded – set SEED_FORCE=true to regenerate'); await pool.end(); process.exit(0); }

const t0 = Date.now();
const D = generate({ now: Date.now() });
console.log(`generated in ${Date.now() - t0} ms`, Object.fromEntries(Object.entries(D).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.length])));

const tables = ['production.records', 'production.downtime_events', 'production.alarms', 'production.machine_status', 'quality.orders', 'quality.inspections', 'quality.rework', 'weld.daily_parameters', 'weld.wire_changes', 'logbook.sessions', 'logbook.rework', 'master.lb_limits', 'master.gate_limits', 'master.machines', 'master.products', 'master.dataset', 'auth.users'];
await pool.query(`TRUNCATE ${tables.join(',')}`);

for (const m of MACH) await pool.query('INSERT INTO master.machines(id,idx,default_name,name,area_id,line_id,ideal_cycle_s) VALUES ($1,$2,$3,$3,$4,$5,$6)', [m.id, m.i, m.dn, m.a, m.l, m.ict]);
for (const [i, p] of PRD.entries()) await pool.query('INSERT INTO master.products(code,idx,name,category,route) VALUES ($1,$2,$3,$4,$5)', [p.c, i, p.n, p.cat, p.route]);

const pw = await bcrypt.hash(env('DEMO_PASSWORD', 'Demo@123'), 10);
const users = [['planthead', 'Suresh Menon', 'planthead'], ['operator', 'Amit Pawar', 'operator'], ['qualitysupervisor', 'Meera Iyer', 'qualitysupervisor'], ['qualityinspector', 'Anita Deshmukh', 'qualityinspector']];
for (const [u, n, r] of users) await pool.query('INSERT INTO auth.users(username,password_hash,display_name,role) VALUES ($1,$2,$3,$4)', [u, pw, n, r]);

const step = async (key, rows) => { const t = Date.now(); await bulkInsert(pool, key, rows); console.log(`  ${key}: ${rows.length} rows in ${Date.now() - t} ms`); };
await step('records', D.PROD);
await step('downtime', D.EVT);
await step('alarms', D.ALM.map((a, i) => ({ ...a, id: i + 1 })));
await step('status', D.SNAP.map((s, i) => ({ ...s, i })));
await step('orders', D.ORD);
await step('inspections', D.INS);
await step('gateRework', D.RWK);
await step('weldDaily', D.WDY);
await step('wire', D.WCH.map((w, i) => ({ ...w, id: i + 1 })));
await step('sessions', D.LB);
await step('lbRework', D.LR);
await pool.query(`INSERT INTO master.dataset(key,value) VALUES ('meta',$1)`, [JSON.stringify({ ...D.meta, seededAt: Date.now(), source: 'simulated demo data' })]);
await pool.end();
console.log(`seed complete in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

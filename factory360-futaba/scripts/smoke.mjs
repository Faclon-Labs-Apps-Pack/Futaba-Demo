// Post-deploy smoke test:  BASE=http://<host>:8088 node scripts/smoke.mjs
const BASE = process.env.BASE || 'http://localhost:8088';
const login = async u => { const r = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u, password: process.env.DEMO_PASSWORD || 'Demo@123' }) }); if (!r.ok) throw new Error(`login ${u} -> ${r.status}`); return (await r.json()).token; };
const get = async (t, p) => { const r = await fetch(BASE + '/api' + p, { headers: { authorization: 'Bearer ' + t } }); await r.arrayBuffer(); return r.status; };
const checks = { planthead: ['/production/exec', '/production/oee/overview', '/production/oee/downtime', '/production/oee/alarms', '/weld/overview', '/insights/exec', '/quality/summary', '/logbook/reports', '/master/config'], qualityinspector: ['/quality/new/open-orders', '/quality/rework/open', '/logbook/home'], operator: ['/production/oee/overview', '/weld/params', '/logbook/home'] };
let fail = 0;
const h = await fetch(BASE + '/api/health'); console.log('health', h.status, await h.text());
for (const [u, paths] of Object.entries(checks)) { const t = await login(u); for (const p of paths) { const s = await get(t, p); if (s !== 200) fail++; console.log(`${s === 200 ? 'ok  ' : 'FAIL'} ${u.padEnd(18)} ${p} ${s}`); } }
const ti = await login('qualityinspector'); const s = await get(ti, '/production/exec'); console.log(`${s === 403 ? 'ok  ' : 'FAIL'} RBAC inspector blocked from executive dashboard (${s})`); if (s !== 403) fail++;
process.exit(fail ? 1 : 0);

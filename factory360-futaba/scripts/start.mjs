// Production single-port runner (npm start), for hosts that run one Node process behind a reverse proxy (e.g. PM2 + nginx).
// 1. Loads config from F360_ENV_FILE, ./.env or ~/.config/factory360/env (first that exists; real env vars win).
// 2. Runs migrations + seed (both idempotent).
// 3. Starts every microservice and the API gateway on free ports bound to 127.0.0.1.
// 4. Serves the built React app (dist/) and proxies /api/* to the gateway on $PORT.
// If any child process exits, the runner exits non-zero so the process manager restarts the whole stack.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const log = (...a) => console.log('[start]', ...a);

// ---- config ---------------------------------------------------------------
const envFiles = [process.env.F360_ENV_FILE, path.join(root, '.env'), path.join(os.homedir(), '.config/factory360/env')].filter(Boolean);
const envFile = envFiles.find(f => fs.existsSync(f));
if (envFile) {
  try { process.loadEnvFile(envFile); log('config loaded from', envFile); }
  catch (e) { console.error('[start] could not read', envFile, e.message); process.exit(1); }
}
if (!process.env.DATABASE_URL) {
  console.error(`[start] DATABASE_URL is not set. Put it in one of: ${envFiles.join(', ')}`);
  process.exit(1);
}
for (const k of ['JWT_SECRET', 'INTERNAL_TOKEN']) {
  if (!process.env[k]) { process.env[k] = crypto.randomBytes(32).toString('hex'); log(`${k} not set – generated a random one (sessions reset on restart)`); }
}
process.env.TZ ||= 'Asia/Kolkata';
const PORT = Number(process.env.PORT) || 4999;
const HOST = '127.0.0.1';

// ---- helpers --------------------------------------------------------------
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once('error', reject);
  s.listen(0, HOST, () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
const kids = new Set();
let stopping = false;
function run(name, script, env = {}, { once = false } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [script], { cwd: root, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    kids.add(p);
    const tag = `[${name}]`;
    p.stdout.on('data', d => String(d).trimEnd().split('\n').forEach(l => console.log(tag, l)));
    p.stderr.on('data', d => String(d).trimEnd().split('\n').forEach(l => console.error(tag, l)));
    p.on('exit', code => {
      kids.delete(p);
      if (once) return code === 0 ? resolve() : reject(new Error(`${name} exited ${code}`));
      if (!stopping) { console.error(`${tag} exited unexpectedly (${code}) – stopping stack`); shutdown(1); }
    });
    if (!once) resolve(p);
  });
}
function shutdown(code = 0) {
  if (stopping) return; stopping = true;
  for (const k of kids) k.kill('SIGTERM');
  setTimeout(() => process.exit(code), 1500).unref();
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

// ---- database -------------------------------------------------------------
try {
  await run('migrate', 'services/seed-job/src/migrate.js', {}, { once: true });
  await run('seed', 'services/seed-job/src/seed.js', {}, { once: true });
} catch (e) { console.error('[start]', e.message); process.exit(1); }

// ---- services -------------------------------------------------------------
const names = ['auth', 'master', 'production', 'quality', 'logbook', 'weld', 'insights'];
const dirs = { auth: 'auth-service', master: 'master-data-service', production: 'production-service', quality: 'quality-service', logbook: 'logbook-service', weld: 'weld-service', insights: 'insights-service' };
const ports = {};
for (const n of [...names, 'gateway']) ports[n] = await freePort();
const urls = Object.fromEntries(names.map(n => [`${n.toUpperCase()}_URL`, `http://${HOST}:${ports[n]}`]));
const shared = { ...urls, HOST, NODE_ENV: 'production' };
for (const n of names) await run(dirs[n], `services/${dirs[n]}/src/index.js`, { ...shared, PORT: String(ports[n]), ...(n === 'production' ? { NODE_OPTIONS: '--max-old-space-size=768' } : {}) });
await run('api-gateway', 'services/api-gateway/src/index.js', { ...shared, PORT: String(ports.gateway) });

// ---- web + /api proxy -----------------------------------------------------
const distDir = [path.join(root, 'dist'), path.join(root, 'apps/web/dist')].find(d => fs.existsSync(path.join(d, 'index.html')));
if (!distDir) { console.error('[start] no built web app found – run "npm run build" first'); shutdown(1); }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2', '.map': 'application/json' };
const SEC = { 'x-content-type-options': 'nosniff', 'x-frame-options': 'SAMEORIGIN', 'referrer-policy': 'strict-origin-when-cross-origin' };

function proxy(req, res) {
  const fwd = [req.headers['x-forwarded-for'], req.socket.remoteAddress].filter(Boolean).join(', ');
  const up = http.request({ host: HOST, port: ports.gateway, method: req.method, path: req.url, headers: { ...req.headers, 'x-forwarded-for': fwd } }, r => {
    res.writeHead(r.statusCode, r.headers); r.pipe(res);
  });
  up.setTimeout(60_000, () => up.destroy(new Error('gateway timeout')));
  up.on('error', e => { if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'API gateway unavailable', detail: e.message })); });
  req.pipe(up);
}
function serveStatic(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { allow: 'GET, HEAD' }); return res.end(); }
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
  let file = path.normalize(path.join(distDir, rel));
  if (file !== distDir && !file.startsWith(distDir + path.sep)) { res.writeHead(403); return res.end(); }
  const isAsset = rel.startsWith('/assets/');
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    if (isAsset) { res.writeHead(404); return res.end(); }
    file = path.join(distDir, 'index.html'); // SPA fallback for client-side routes
  }
  res.writeHead(200, { ...SEC, 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': isAsset ? 'public, max-age=2592000, immutable' : 'no-cache' });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
}
const server = http.createServer((req, res) => {
  try { (req.url === '/api' || req.url.startsWith('/api/')) ? proxy(req, res) : serveStatic(req, res); }
  catch (e) { console.error('[start] request error', e); if (!res.headersSent) res.writeHead(500); res.end(); }
});
server.on('error', e => { console.error('[start] web server error:', e.message); shutdown(1); });
server.listen(PORT, () => log(`Factory360 ready on :${PORT} (web ${path.relative(root, distDir)}, gateway ${HOST}:${ports.gateway})`));

// api-gateway: single entry point for the React app. Verifies JWTs, applies role-based access per
// service, forwards the user context and proxies /api/<service>/* to the internal services.
import express from 'express';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { SERVICE_ACCESS } from '@f360/shared/roles';

const env = (k, d) => process.env[k] ?? d;
const SECRET = env('JWT_SECRET', 'dev-only-change-me');
const TARGETS = {
  auth: env('AUTH_URL', 'http://localhost:4001'), master: env('MASTER_URL', 'http://localhost:4002'), production: env('PRODUCTION_URL', 'http://localhost:4003'),
  quality: env('QUALITY_URL', 'http://localhost:4004'), logbook: env('LOGBOOK_URL', 'http://localhost:4005'), weld: env('WELD_URL', 'http://localhost:4006'), insights: env('INSIGHTS_URL', 'http://localhost:4007'),
};
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.get('/healthz', (req, res) => res.json({ ok: true, service: 'api-gateway' }));
app.get('/api/health', async (req, res) => {
  const out = {}; await Promise.all(Object.entries(TARGETS).map(async ([k, u]) => { try { const r = await fetch(u + '/readyz', { signal: AbortSignal.timeout(3000) }); out[k] = r.ok ? 'ready' : 'starting'; } catch { out[k] = 'down'; } }));
  res.status(Object.values(out).every(v => v === 'ready') ? 200 : 503).json(out);
});
app.use('/api/auth/login', rateLimit({ windowMs: 60_000, limit: +env('LOGIN_RATE_PER_MIN', 30), standardHeaders: true, legacyHeaders: false }));
function auth(service) {
  return (req, res, next) => {
    if (req.path.startsWith('/internal')) return res.status(404).json({ error: 'unknown API route' });
    if (service === 'auth' && req.path === '/login') return next();
    const hdr = req.headers.authorization || ''; const tok = hdr.startsWith('Bearer ') ? hdr.slice(7) : null;
    if (!tok) return res.status(401).json({ error: 'not signed in' });
    try { req.user = jwt.verify(tok, SECRET, { issuer: 'factory360' }); } catch { return res.status(401).json({ error: 'session expired – sign in again' }); }
    if (!SERVICE_ACCESS[service].includes(req.user.role)) return res.status(403).json({ error: 'not allowed for your role' });
    next();
  };
}
for (const [name, target] of Object.entries(TARGETS)) {
  app.use(`/api/${name}`, auth(name), createProxyMiddleware({
    target, changeOrigin: true, proxyTimeout: +env('PROXY_TIMEOUT_MS', 30000),
    on: {
      proxyReq: (proxyReq, req) => { proxyReq.removeHeader('x-internal-token'); proxyReq.removeHeader('x-user'); if (req.user) proxyReq.setHeader('x-user', Buffer.from(JSON.stringify({ username: req.user.username, name: req.user.name, role: req.user.role })).toString('base64')); },
      error: (err, req, res) => { if (!res.headersSent) res.writeHead?.(502, { 'content-type': 'application/json' }); res.end?.(JSON.stringify({ error: `${name} service unavailable` })); },
    },
  }));
}
app.use('/api', (req, res) => res.status(404).json({ error: 'unknown API route' }));
const port = +env('PORT', 8080);
app.listen(port, env('HOST'), () => console.log(`api-gateway listening on ${env('HOST') || '*'}:${port}`));

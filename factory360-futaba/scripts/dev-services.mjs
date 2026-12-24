// Starts every backend service locally (no Docker) with shared env. Requires PostgreSQL and a seeded DB:
//   nvm use && npm ci && npm run seed && npm run dev:services
import { spawn } from 'node:child_process';
const base = { DATABASE_URL: process.env.DATABASE_URL || 'postgres://f360:f360@localhost:5432/factory360', JWT_SECRET: process.env.JWT_SECRET || 'dev-only-change-me', INTERNAL_TOKEN: process.env.INTERNAL_TOKEN || 'dev-internal-token', TZ: process.env.TZ || 'Asia/Kolkata' };
const svcs = [['auth-service', 4001], ['master-data-service', 4002], ['quality-service', 4004], ['production-service', 4003], ['logbook-service', 4005], ['weld-service', 4006], ['insights-service', 4007], ['api-gateway', 8080]];
const kids = svcs.map(([name, port]) => {
  const p = spawn(process.execPath, [`services/${name}/src/index.js`], { env: { ...process.env, ...base, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  const tag = name.padEnd(20).slice(0, 20);
  p.stdout.on('data', d => String(d).trim().split('\n').forEach(l => console.log(`[${tag}] ${l}`)));
  p.stderr.on('data', d => String(d).trim().split('\n').forEach(l => console.error(`[${tag}] ${l}`)));
  p.on('exit', c => console.log(`[${tag}] exited ${c}`));
  return p;
});
const stop = () => { kids.forEach(k => k.kill()); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);

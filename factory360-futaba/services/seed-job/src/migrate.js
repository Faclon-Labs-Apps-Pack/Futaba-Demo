// Applies db/migrations/*.sql in order, once each (tracked in public.schema_migrations).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPool, waitForDb, env } from '@f360/service-kit';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, env('MIGRATIONS_DIR', '../../../db/migrations'));
const pool = createPool();
await waitForDb(pool);
await pool.query('CREATE TABLE IF NOT EXISTS public.schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
const done = new Set((await pool.query('SELECT name FROM public.schema_migrations')).rows.map(r => r.name));
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
  if (done.has(f)) continue;
  const sql = fs.readFileSync(path.join(dir, f), 'utf8');
  const c = await pool.connect();
  try {
    await c.query('BEGIN'); await c.query(sql); await c.query('INSERT INTO public.schema_migrations(name) VALUES ($1)', [f]); await c.query('COMMIT');
    console.log('applied', f);
  } catch (e) { await c.query('ROLLBACK'); console.error('migration failed', f, e.message); process.exit(1); } finally { c.release(); }
}
await pool.end();
console.log('migrations up to date');

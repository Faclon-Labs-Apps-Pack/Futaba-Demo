// auth-service: demo user accounts (bcrypt) and JWT issuing. Owns schema `auth`.
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createService, createPool, waitForDb, h, httpError, env } from '@f360/service-kit';
import { ROLES } from '@f360/shared/roles';

const svc = createService({ name: 'auth-service', port: +env('PORT', 4001) });
const pool = createPool();
const SECRET = env('JWT_SECRET', 'dev-only-change-me'), TTL = env('JWT_TTL', '12h');
const app = svc.app;
app.post('/login', h(async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) throw httpError(400, 'username and password are required');
  const { rows } = await pool.query('SELECT username, password_hash, display_name, role FROM auth.users WHERE username=$1 AND active', [String(username).trim().toLowerCase()]);
  const u = rows[0];
  if (!u || !(await bcrypt.compare(String(password), u.password_hash))) throw httpError(401, 'Invalid username or password.');
  const user = { username: u.username, name: u.display_name, role: u.role };
  const token = jwt.sign(user, SECRET, { expiresIn: TTL, issuer: 'factory360' });
  res.json({ token, user: { ...user, ...ROLES[u.role] } });
}));
app.get('/me', h(async (req, res) => { if (!req.user) throw httpError(401, 'not signed in'); res.json({ ...req.user, ...ROLES[req.user.role] }); }));
await waitForDb(pool);
svc.state.ready = true;
svc.listen();

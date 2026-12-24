// Unit tests for the shared calculation core:  npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../src/generate.js';
import { createQuery, parseFilters } from '../src/calc.js';
import { createCalendar, createLogbook, MACH, lbOk } from '../src/index.js';

const D = generate({ now: new Date(2026, 11, 24, 10, 0).getTime() });
const S = { ...D, cal: createCalendar(D.meta.end) };

test('generator is deterministic and produces linked records', () => {
  const D2 = generate({ now: new Date(2026, 11, 24, 10, 0).getTime() });
  assert.equal(D.PROD.length, D2.PROD.length);
  assert.equal(D.PROD.reduce((s, r) => s + r.act, 0), D2.PROD.reduce((s, r) => s + r.act, 0));
  assert.ok(D.EVT.every(e => D.PROD[e.pr] && D.PROD[e.pr].m === e.m), 'every downtime event belongs to its production record');
  assert.ok(D.RWK.every(r => D.INS[r.insId - 1] && D.INS[r.insId - 1].o === r.o), 'every rework links to a failed inspection of the same order');
});
test('OEE = A × P × Q and stays within bounds', () => {
  const Q = createQuery(S, parseFilters({}, S.cal.END)); const a = Q.agg(Q.fP());
  assert.ok(Math.abs(a.oee - a.A * a.P * a.Q * 100) < 1e-9);
  for (const k of ['A', 'P', 'Q']) assert.ok(a[k] > 0.5 && a[k] <= 1.0001, `${k}=${a[k]}`);
});
test('filters narrow the data set consistently', () => {
  const all = createQuery(S, parseFilters({}, S.cal.END)).fP().length;
  const pr = createQuery(S, parseFilters({ area: 'PR' }, S.cal.END)).fP();
  assert.ok(pr.length > 0 && pr.length < all); assert.ok(pr.every(r => MACH[r.m].a === 'PR'));
  const bad = parseFilters({ area: 'PR', machine: 'WL-RC01' }, S.cal.END); assert.equal(bad.machine, '', 'machine outside the area is dropped');
});
test('logbook workflow: fail → rework → reinspection pass → next stage', () => {
  const LB = [], LR = []; const X = createLogbook({ LB, LR, getEnd: () => S.cal.END });
  const x = X.lbNew('Amit Pawar', MACH.findIndex(m => m.id === 'WL-RC03'), 'MUF-001', 'TEST-S001', Date.now(), true);
  const S0 = x.stages[0]; const good = S0.ps.map(p => p.att ? 'OK' : (p.nom ?? p.hi / 2));
  assert.ok(X.lbSubmit(x, good, Date.now(), 'tester')); assert.equal(x.cur, 1);
  const S1 = x.stages[1]; const bad = S1.ps.map((p, i) => p.att ? 'OK' : i === 0 ? p.hi * 2 : p.nom);
  assert.equal(lbOk(S1.ps[0], bad[0]), false);
  assert.equal(X.lbSubmit(x, bad, Date.now(), 'tester'), false); assert.equal(x.status, 'Stage failed');
  const r = X.lbRework(x, Date.now(), 'tester'); X.lbAssign(r, 'Weld parameter deviation', 'Sunil Kamble', 'sup', Date.now()); X.lbRStart(r, Date.now()); X.lbRDone(r, 'Reset parameters', Date.now() + 60000);
  assert.equal(x.status, 'Awaiting reinspection');
  assert.ok(X.lbSubmit(x, S1.ps.map(p => p.att ? 'OK' : p.nom), Date.now(), 'tester')); assert.equal(r.status, 'Reinspected – PASS'); assert.equal(x.cur, 2);
});

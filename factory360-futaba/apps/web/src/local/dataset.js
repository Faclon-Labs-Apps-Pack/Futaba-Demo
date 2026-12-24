// Standalone (browser-only) data layer. Builds the same simulated dataset the seed job writes to PostgreSQL and
// returns it in the exact shapes the services hold in memory (toRow → fromRow round trip, same ordering).
// User changes are kept in localStorage as upserted records, mirroring how the services persist writes.
import { generate } from '@f360/shared/generate';
import { TABLES, toRow, fromRow } from '@f360/shared/schema';
import { MACH, PRD } from '@f360/shared';

const STORE_KEY = 'f360_standalone_v1';
// Object field that identifies a record, per writable table (positional tables: array index = key - offset).
const WRITABLE = { orders: { k: 'i', pos: 0 }, inspections: { k: 'id', pos: 1 }, gateRework: { k: 'id', pos: 1 }, sessions: { k: 'id' }, lbRework: { k: 'id' } };

function emptyStore() { return { now: Date.now(), rows: Object.fromEntries(Object.keys(WRITABLE).map(t => [t, {}])), master: { names: {}, routes: {}, lbLimits: {}, gateLimits: {} } }; }
function readStore() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (s && typeof s.now === 'number' && s.rows && s.master) return s;
  } catch { /* corrupt or unavailable storage: start fresh */ }
  return emptyStore();
}
let store = readStore();
// Saved synchronously: the page may navigate or reload right after a write.
export function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); }
  catch (e) { console.warn('[standalone] could not save demo changes:', e.message); }
}
/** Record a created/changed object (same role as upsert() in the services). */
export function upsert(table, obj) { store.rows[table][obj[WRITABLE[table].k]] = obj; save(); }
export const masterStore = () => store.master;
/** Forget all demo changes and regenerate the dataset from today. */
export function resetDemo() { try { localStorage.removeItem(STORE_KEY); } catch { /* ignore */ } store = emptyStore(); }

/** Emulate INSERT + SELECT through PostgreSQL for one table. */
function roundTrip(key, objs) {
  const def = TABLES[key];
  const out = objs.map(o => {
    const v = toRow(def, o), row = {};
    def.cols.forEach(([c, , t], i) => { row[c] = t === 'j' && v[i] != null ? JSON.parse(v[i]) : v[i]; });
    if (def.doc) row.doc = JSON.parse(v[v.length - 1]);
    return fromRow(def, row);
  });
  if (def.key) {
    const kf = def.cols.find(c => c[0] === def.key)[1];
    out.sort((a, b) => (a[kf] < b[kf] ? -1 : a[kf] > b[kf] ? 1 : 0));
  } else out.sort((a, b) => a.d - b.d || a.c - b.c);
  return out;
}

function applyRows(table, arr) {
  const { k, pos } = WRITABLE[table];
  const saved = Object.values(store.rows[table]).sort((a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0));
  for (const o of saved) {
    if (pos != null) { const i = o[k] - pos; if (i >= 0 && i <= arr.length) arr[i] = o; else arr.push(o); }
    else { const i = arr.findIndex(x => x[k] === o[k]); if (i >= 0) arr[i] = o; else arr.push(o); }
  } // the stored objects are now the live ones, so later in-place edits are saved too
}

/** Default inspection journeys, used by "reset routes" (same as master-data-service). */
export const DEFAULT_ROUTES = Object.fromEntries(PRD.map(p => [p.c, p.route.slice()]));

export function buildDataset() {
  const D = generate({ now: store.now });
  const data = {
    meta: { ...D.meta, seededAt: store.now, source: 'simulated demo data (in this browser)' },
    PROD: roundTrip('records', D.PROD),
    EVT: roundTrip('downtime', D.EVT),
    ALM: roundTrip('alarms', D.ALM.map((a, i) => ({ ...a, id: i + 1 }))),
    SNAP: roundTrip('status', D.SNAP.map((s, i) => ({ ...s, i }))),
    ORD: roundTrip('orders', D.ORD),
    INS: roundTrip('inspections', D.INS),
    RWK: roundTrip('gateRework', D.RWK),
    WDY: roundTrip('weldDaily', D.WDY),
    WCH: roundTrip('wire', D.WCH.map((w, i) => ({ ...w, id: i + 1 }))),
    LB: roundTrip('sessions', D.LB),
    LR: roundTrip('lbRework', D.LR),
  };
  applyRows('orders', data.ORD); applyRows('inspections', data.INS); applyRows('gateRework', data.RWK);
  applyRows('sessions', data.LB); applyRows('lbRework', data.LR);
  // Editable master data (machine names, journeys); limits are read through masterStore().
  const m = store.master;
  for (const x of MACH) x.n = m.names[x.id] || x.dn;
  for (const p of PRD) p.route = (m.routes[p.c] || DEFAULT_ROUTES[p.c]).slice();
  return data;
}

// Table mappings shared by the seed job (writes) and services (in-memory read models).
// Column spec: [column, objectKey, type]. Types: i=int, s=smallint, f=double, t=text,
// b=boolean, j=jsonb, ms=timestamptz stored from epoch milliseconds, ta=text[].
// `time` names the hypertable time column (derived on insert, used by TimescaleDB).
import { dateOf, SHS } from './calendar.js';

const shiftStart = r => new Date(dateOf(r.d).getTime() + SHS[r.s] * 36e5);

export const TABLES = {
  records: { schema: 'production', table: 'records', key: 'id', time: ['ts', shiftStart], cols: [
    ['id', 'i', 'i'], ['d', 'd', 's'], ['s', 's', 's'], ['machine_idx', 'm', 's'], ['order_idx', 'o', 'i'], ['operator_idx', 'op', 's'],
    ['pt', 'pt', 'f'], ['dt', 'dt', 'f'], ['pdt', 'pdt', 'f'], ['opt', 'opt', 'f'], ['ict', 'ict', 'f'], ['ct', 'ct', 'f'],
    ['plan', 'plan', 'i'], ['act', 'act', 'i'], ['good', 'good', 'i'], ['rej', 'rej', 'i'], ['rw', 'rw', 'i'], ['ms', 'ms', 'i']] },
  downtime: { schema: 'production', table: 'downtime_events', key: 'id', time: ['ts', r => new Date(shiftStart(r).getTime() + r.st * 6e4)], cols: [
    ['id', 'i', 'i'], ['d', 'd', 's'], ['s', 's', 's'], ['machine_idx', 'm', 's'], ['reason_idx', 'r', 's'], ['start_min', 'st', 'i'], ['duration_min', 'dur', 'i'],
    ['order_idx', 'o', 'i'], ['operator_idx', 'op', 's'], ['record_id', 'pr', 'i'], ['remark', 'rem', 't']] },
  alarms: { schema: 'production', table: 'alarms', key: 'id', time: ['ts', r => new Date(r.ts)], cols: [
    ['id', 'id', 'i'], ['d', 'd', 's'], ['s', 's', 's'], ['h', 'h', 's'], ['machine_idx', 'm', 's'], ['catalog_idx', 'c', 's'], ['code', 'code', 't'], ['txt', 'txt', 't'],
    ['severity', 'sev', 't'], ['ack_s', 'ack', 'i'], ['duration_min', 'dur', 'i'], ['caused_stop', 'stop', 'b'], ['active', 'act', 'b'], ['raised_ms', 'ts', 'ms']] },
  status: { schema: 'production', table: 'machine_status', key: 'machine_idx', cols: [
    ['machine_idx', 'i', 's'], ['status', 'st', 't'], ['minutes', 'min', 'f'], ['reason', 'why', 't']] },
  orders: { schema: 'quality', table: 'orders', key: 'idx', cols: [
    ['idx', 'i', 'i'], ['id', 'id', 't'], ['product_idx', 'p', 's'], ['d', 'd', 's'], ['s', 's', 's'], ['batch', 'batch', 't'], ['route', 'route', 'ta'],
    ['plan', 'plan', 'i'], ['act', 'act', 'i'], ['machines', 'mach', 'j'], ['wire_kg', 'wire', 'f'], ['planned_qty', 'pq', 'i'], ['user_created', 'user', 'b']] },
  inspections: { schema: 'quality', table: 'inspections', key: 'id', cols: [
    ['id', 'id', 'i'], ['order_idx', 'o', 'i'], ['stage_idx', 'k', 's'], ['area', 'a', 't'], ['machine_idx', 'm', 's'], ['inspected_at', 'ts', 'ms'], ['d', 'd', 's'], ['s', 's', 's'],
    ['inspector', 'insp', 't'], ['result', 'res', 't'], ['defect', 'def', 't'], ['failed_param', 'fp', 's'], ['attempt', 'att', 's'], ['approval', 'appr', 't'],
    ['params', 'params', 'j'], ['remarks', 'rem', 't'], ['user_created', 'user', 'b']] },
  gateRework: { schema: 'quality', table: 'rework', key: 'id', cols: [
    ['id', 'id', 'i'], ['defect_id', 'defId', 't'], ['order_idx', 'o', 'i'], ['stage_idx', 'k', 's'], ['area', 'a', 't'], ['inspection_id', 'insId', 'i'], ['defect', 'def', 't'],
    ['machine_idx', 'm', 's'], ['rework_machine_idx', 'rm', 's'], ['activity', 'act', 't'], ['employee', 'emp', 't'], ['start_at', 'st', 'ms'], ['end_at', 'en', 'ms'],
    ['duration_min', 'dur', 'i'], ['reinspection_result', 'res', 't'], ['reinspected_by', 'reInsp', 't'], ['status', 'status', 't'], ['repeat', 'rep', 'b'], ['d', 'd', 's'], ['remarks', 'rem', 't'], ['user_created', 'user', 'b']] },
  weldDaily: { schema: 'weld', table: 'daily_parameters', key: null, time: ['ts', r => dateOf(r.d)], cols: [
    ['cell', 'c', 's'], ['d', 'd', 's'], ['units', 'act', 'i'], ['rejected', 'rej', 'i'], ['operating_h', 'opt', 'f'], ['planned_h', 'pt', 'f'], ['arc_h', 'arc', 'f'],
    ['current_a', 'I', 'f'], ['current_sd', 'Isd', 'f'], ['voltage_v', 'V', 'f'], ['voltage_sd', 'Vsd', 'f'], ['wire_feed', 'W', 'f'], ['wire_feed_sd', 'wsd', 'f'],
    ['travel_speed', 'ts', 'f'], ['gas_flow', 'gas', 'f'], ['gas_pressure', 'gp', 'f'], ['torch_temp', 'tt', 'f'], ['servo_load', 'servo', 'f'], ['cycle_s', 'ct', 'f'], ['cycle_min', 'ctm', 'f'],
    ['wire_kg', 'kg', 'f'], ['energy_kwh', 'kwh', 'f'], ['dev_current', 'devI', 'i'], ['dev_voltage', 'devV', 'i'], ['dev_wire', 'devW', 'i'], ['arc_interruptions', 'arcInt', 'i'], ['spatter_events', 'spat', 'i']] },
  wire: { schema: 'weld', table: 'wire_changes', key: 'id', cols: [
    ['id', 'id', 'i'], ['cell', 'c', 's'], ['d', 'd', 's'], ['s', 's', 's'], ['order_idx', 'o', 'i'], ['operator_idx', 'op', 's'], ['prev_batch', 'prev', 't'], ['new_batch', 'next', 't'],
    ['kg', 'kg', 'f'], ['reason', 'reason', 't'], ['changed_at', 'ts', 'ms'], ['downtime_min', 'dt', 'i']] },
  sessions: { schema: 'logbook', table: 'sessions', key: 'id', doc: true, cols: [
    ['id', 'id', 't'], ['product_id', 'pid', 't'], ['product_code', 'pc', 't'], ['machine_idx', 'm', 's'], ['operator', 'op', 't'], ['started_at', 'ts', 'ms'], ['d', 'd', 's'], ['status', 'status', 't'], ['user_created', 'u', 'b']] },
  lbRework: { schema: 'logbook', table: 'rework', key: 'id', doc: true, cols: [
    ['id', 'id', 't'], ['session_id', 'qi', 't'], ['product_id', 'pid', 't'], ['status', 'status', 't'], ['created_at', 'ts', 'ms'], ['user_created', 'u', 'b']] },
};

const PG = { i: 'integer', s: 'smallint', f: 'double precision', t: 'text', b: 'boolean', j: 'jsonb', ms: 'timestamptz', ta: 'text[]' };
export const pgType = t => PG[t];

/** Convert an object into column values for INSERT. */
export function toRow(def, o) {
  const v = def.cols.map(([, k, t]) => {
    const x = o[k];
    if (t === 'ms') return x ? new Date(x) : null;
    if (t === 'j') return x == null ? null : JSON.stringify(x);
    if (t === 'b') return !!x;
    if (x === undefined) return null;
    return x;
  });
  if (def.time) v.push(def.time[1](o));
  if (def.doc) v.push(JSON.stringify(o));
  return v;
}
export const insertCols = def => [...def.cols.map(c => c[0]), ...(def.time ? [def.time[0]] : []), ...(def.doc ? ['doc'] : [])];

/** Convert a selected row back into the in-memory object shape. */
export function fromRow(def, row) {
  if (def.doc) return row.doc;
  const o = {};
  for (const [c, k, t] of def.cols) {
    let x = row[c];
    if (t === 'ms') x = x ? new Date(x).getTime() : 0;
    else if (t === 'f' && x != null) x = Number(x);
    else if (x === null && (t === 't')) x = '';
    o[k] = x;
  }
  return o;
}

/** Build a SELECT list for a table. */
export const selectSql = def => `SELECT ${def.doc ? 'doc' : def.cols.map(c => c[0]).join(',')} FROM ${def.schema}.${def.table}${def.key ? ` ORDER BY ${def.key}` : def.time ? ' ORDER BY d, cell' : ''}`;

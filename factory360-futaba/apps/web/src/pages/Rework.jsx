import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../state.jsx';
import { BlocksPage, Loading } from './common.jsx';
import { Card, Kv } from '../components/ui.jsx';
import { Journey } from '../components/blocks.jsx';
export default function Rework() {
  const { tab = 'analytics' } = useParams();
  if (tab === 'entry') return <REntry />;
  return <BlocksPage path={tab === 'log' ? '/quality/rework/log' : '/quality/rework/analytics'} page="rework" />;
}
const STEPS = ['Product fails at gate', 'Inspector records defect', 'Rework Required status', 'Rework activity selected', 'Assigned to operator', 'Start time captured', 'Rework completed', 'Re-inspection performed', 'Pass / Fail recorded', 'Proceeds to next stage'];
const tone = s => ({ 'Rework Required': 'wa', 'In Progress': 'bl', 'Awaiting Re-inspection': 'bl' }[s] || 'na');
function REntry() {
  const { toast } = useApp(); const [sel, setSel] = useState(''), [d, setD] = useState(null), [f, setF] = useState({});
  const load = s => api('/quality/rework/open', { query: { sel: s ?? sel } }).then(x => { setD(x); if (x.sel) setF({ activity: x.sel.options.activities[0], machine: x.sel.rm ?? x.sel.options.machines[0]?.v, employee: x.sel.options.employees[0], remarks: '', result: 'PASS' }); });
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const step = async s => { try { const r = await api(`/quality/rework/${d.sel.id}/${s}`, { method: 'POST', body: f }); toast(s === 'start' ? 'Rework started and timestamp captured.' : s === 'complete' ? 'Rework completed. Awaiting re-inspection.' : r.status === 'Accepted' ? 'Re-inspection PASS. Product proceeds to the next stage.' : r.status === 'Scrapped' ? 'Second re-inspection failed. Part scrapped.' : 'Re-inspection FAIL. Repeat rework created.'); const nx = r.next ? String(r.next) : String(d.sel.id); setSel(nx); load(nx); } catch (x) { toast(x.message); } };
  if (!d) return <Loading />;
  if (!d.sel) return <Card title="Rework entry"><p className="mu">No open rework items. Failed inspections appear here automatically.</p></Card>;
  const r = d.sel, stepN = r.status === 'Rework Required' ? 4 : r.status === 'In Progress' ? 7 : 8;
  return <div className="g21" style={{ alignItems: 'start' }}><div style={{ display: 'grid', gap: 16 }}>
    <Card title={r.title}><div className="steps">{STEPS.map((s, i) => <span key={i} className={i < stepN - 1 ? 'done' : i === stepN - 1 ? 'cur' : ''}>{i + 1}. {s}</span>)}</div>
      <Kv items={[{ l: 'Production order', v: r.order }, { l: 'Failed stage', v: r.stage }, { l: 'Failed machine', v: r.machine }, { l: 'Defect category', v: r.def }, { l: 'Status', v: { pill: r.status, tone: tone(r.status) } }, { l: 'Repeat rework', v: r.rep ? 'Yes' : 'No' }]} /></Card>
    {r.status === 'Rework Required' ? <Card title="Assign rework and start"><div className="frmg"><label>Rework activity<select value={f.activity} onChange={e => setF({ ...f, activity: e.target.value })}>{r.options.activities.map(x => <option key={x}>{x}</option>)}</select></label><label>Rework machine<select value={f.machine} onChange={e => setF({ ...f, machine: e.target.value })}>{r.options.machines.map(m => <option key={m.v} value={m.v}>{m.l}</option>)}</select></label><label>Assigned employee<select value={f.employee} onChange={e => setF({ ...f, employee: e.target.value })}>{r.options.employees.map(x => <option key={x}>{x}</option>)}</select></label></div><div><button className="btn" onClick={() => step('start')}>Start rework now</button></div></Card> : null}
    {r.status === 'In Progress' ? <Card title="Complete rework"><Kv items={[{ l: 'Activity', v: r.act }, { l: 'Employee', v: r.emp }, { l: 'Started', v: r.st }]} /><label className="fld">Rework remarks<textarea className="in" rows="2" value={f.remarks} onChange={e => setF({ ...f, remarks: e.target.value })} placeholder="What was done" /></label><div><button className="btn" onClick={() => step('complete')}>Mark rework completed</button></div></Card> : null}
    {r.status === 'Awaiting Re-inspection' ? <Card title="Re-inspection"><Kv items={[{ l: 'Activity', v: r.act }, { l: 'Employee', v: r.emp }, { l: 'Duration', v: r.dur + ' min' }]} /><div className="frmg"><label>Re-inspection result<select value={f.result} onChange={e => setF({ ...f, result: e.target.value })}><option>PASS</option><option>FAIL</option></select></label><label style={{ gridColumn: 'span 2' }}>Remarks<input value={f.remarks} onChange={e => setF({ ...f, remarks: e.target.value })} placeholder="Re-inspection notes" /></label></div><div><button className="btn" onClick={() => step('reinspect')}>Record re-inspection</button></div></Card> : null}
    <Card title="Product journey"><Journey j={r.journey} /></Card></div>
    <Card title="Open rework items"><div className="oi">{d.open.map(x => <button key={x.id} className={x.id === r.id ? 'on' : ''} onClick={() => { setSel(String(x.id)); load(String(x.id)); }}><span><b>{x.defId}</b><br /><span className="mu">{x.product} · {x.order} · {x.def}</span></span><span className={`pill ${tone(x.status)}`}>{x.status}</span></button>)}</div></Card></div>;
}

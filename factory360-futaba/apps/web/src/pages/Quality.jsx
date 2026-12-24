import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp, useApi, filterQuery } from '../state.jsx';
import { BlocksPage, Loading, ErrorBox } from './common.jsx';
import { Card, DataTable, Pill, Banner } from '../components/ui.jsx';
import { Journey, useActions } from '../components/blocks.jsx';
import { PRD } from '@f360/shared';

export default function Quality() {
  const { tab = 'summary' } = useParams();
  if (tab === 'log') return <QLog />;
  if (tab === 'journey') return <QJourney />;
  if (tab === 'new') return <QNew />;
  return <BlocksPage path="/quality/summary" page="quality" />;
}
function QLog() {
  const { F } = useApp(); const { onLink } = useActions();
  const [q, setQ] = useState(''), [qd, setQd] = useState(''), [res, setRes] = useState(''), [src, setSrc] = useState('');
  useEffect(() => { const t = setTimeout(() => setQd(q), 350); return () => clearTimeout(t); }, [q]);
  const { data, error, reload } = useApi('/quality/log', filterQuery(F, 'quality', { q: qd, res, src }));
  return <Card title="Product inspection logbook" hint={data ? `Quality-gate inspections and Digital Logbook stage inspections in one list (${data.lbCount.toLocaleString('en-IN')} logbook rows in this selection) · click a row for details` : ''}>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}><input className="sel" placeholder="Search PO, batch, product ID, entry ID" value={q} onChange={e => setQ(e.target.value)} style={{ width: 260 }} />
      <select className="sel" value={res} onChange={e => setRes(e.target.value)}><option value="">All results</option><option>PASS</option><option>FAIL</option></select>
      <select className="sel" value={src} onChange={e => setSrc(e.target.value)}><option value="">All sources</option><option value="gate">Quality gate inspections</option><option value="lb">Digital Logbook entries</option></select></div>
    {error ? <ErrorBox error={error} retry={reload} /> : !data ? <Loading /> : <DataTable {...data.table} onRow={onLink} />}</Card>;
}
function QJourney() {
  const [sp, setSp] = useSearchParams(); const { toast } = useApp();
  const [q, setQ] = useState(''), [search, setSearch] = useState(null), [j, setJ] = useState(null);
  const oi = sp.get('o'), k = sp.get('k');
  useEffect(() => { api('/quality/journey/search', { query: { q } }).then(setSearch).catch(() => {}); }, [q]);
  useEffect(() => { const o = oi ?? search?.defaultOrder; if (o == null) return; api(`/quality/journey/${o}`, { query: { k: k ?? '' } }).then(setJ).catch(e => toast(e.message)); }, [oi, k, search?.defaultOrder, toast]);
  const go = (o, kk) => setSp(kk != null ? { o, k: kk } : { o });
  const approve = async id => { try { await api(`/quality/inspections/${id}/approve`, { method: 'POST' }); toast('Inspection approved.'); go(j.oi, j.sel); } catch (e) { toast(e.message); } };
  return <div style={{ display: 'grid', gap: 16 }}>
    <Card title="Find a product journey"><form onSubmit={e => { e.preventDefault(); if (search?.exact != null) go(search.exact); }} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}><input className="sel" placeholder="Product code, production order or batch number" value={q} onChange={e => setQ(e.target.value.toUpperCase())} style={{ flex: '1 1 280px', fontSize: 16 }} /><button className="btn s" type="submit">Search</button></form>
      {search?.hits?.length ? <div className="sugg">{search.hits.map(o => <button key={o.oi} onClick={() => go(o.oi)}>{o.id} · {o.product} · {o.date}</button>)}</div> : q.length >= 3 ? <div className="mu">No matching orders.</div> : null}
      <div className="note">Recently reworked orders:</div><div className="sugg">{search?.recent?.map(o => <button key={o.oi} onClick={() => go(o.oi)}>{o.id} · {o.product}</button>)}</div></Card>
    {j ? <Card title={`Quality journey · ${j.order.id}`} hint="Green passed · red failed · orange rework required · grey pending. Click a stage for its logbook."><Journey j={j} onStage={kk => go(j.oi, kk)} onApprove={approve} /></Card> : <Loading />}</div>;
}
function evalP(p, v) { if (p.fin) return null; if (p.v) return v === 'OK' ? true : v === 'NG' ? false : null; if (v === '' || v == null) return null; const x = +v; if (!isFinite(x)) return null; return p.max ? x >= 0 && x <= p.tol : Math.abs(x - p.nom) <= p.tol + 1e-9; }
function QNew() {
  const { toast } = useApp();
  const [orders, setOrders] = useState(null), [oi, setOi] = useState(null), [form, setForm] = useState(null), [j, setJ] = useState(null);
  const [vals, setVals] = useState([]), [machine, setMachine] = useState(''), [defect, setDefect] = useState(''), [rem, setRem] = useState(''), [ts, setTs] = useState(''), [np, setNp] = useState(PRD[0].c), [nq, setNq] = useState(12), [busy, setBusy] = useState(false);
  const loadOrders = async sel => { const o = await api('/quality/new/open-orders'); setOrders(o); setOi(sel ?? (o.some(x => x.oi === oi) ? oi : o[0]?.oi ?? null)); };
  useEffect(() => { loadOrders(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (oi == null) return; api(`/quality/new/form/${oi}`).then(f => { setForm(f); setVals((f.params || []).map(() => '')); setMachine(f.machines?.[0]?.v ?? ''); setDefect(''); setRem(''); const n = new Date(); setTs(new Date(n.getTime() - n.getTimezoneOffset() * 6e4).toISOString().slice(0, 16)); }); api(`/quality/journey/${oi}`).then(setJ); }, [oi]);
  const res = useMemo(() => form?.params ? form.params.map((p, i) => evalP(p, vals[i])) : [], [form, vals]);
  const failed = res.some(r => r === false), complete = form?.params ? form.params.every((p, i) => p.fin || res[i] !== null) : false;
  const submit = async e => { e.preventDefault(); if (!complete && !failed) return toast('Enter all measured values before submitting.'); if (failed && !defect) return toast('Select a defect category for a failed inspection.'); setBusy(true);
    try { const r = await api('/quality/inspections', { method: 'POST', body: { oi, values: vals, machine, defect, remarks: rem, ts } }); toast(r.result === 'FAIL' ? `${r.label} recorded as FAIL. Part flagged Rework Required.` : `${r.label} recorded as PASS.`); await loadOrders(oi); setOi(null); setTimeout(() => setOi(oi), 0); } catch (x) { toast(x.message); } finally { setBusy(false); } };
  const newOrder = async () => { try { const r = await api('/quality/orders', { method: 'POST', body: { product: np, qty: nq } }); toast(`${r.id} created with journey: ${r.route.join(' → ')}`); await loadOrders(r.oi); } catch (x) { toast(x.message); } };
  if (!orders) return <Loading />;
  return <div style={{ display: 'grid', gap: 16 }}>
    <Card title="Production order" hint="New orders take the product’s current configured journey from Plant Setup"><div className="frmg">
      <label>Production order (open)<select value={oi ?? ''} onChange={e => setOi(+e.target.value)}>{orders.map(o => <option key={o.oi} value={o.oi}>{o.id} · {o.product} · next: {o.next}</option>)}</select></label>
      <label>New order: product<select value={np} onChange={e => setNp(e.target.value)}>{PRD.map(p => <option key={p.c} value={p.c}>{p.c} · {p.n}</option>)}</select></label>
      <label>Planned quantity<input type="number" min="1" value={nq} onChange={e => setNq(e.target.value)} /></label><label>&nbsp;<button className="btn g" type="button" onClick={newOrder}>Create production order</button></label></div></Card>
    {j ? <Card title="Stage-wise journey"><Journey j={j} /></Card> : null}
    {form?.params ? <form className="card" onSubmit={submit}><header><div><h3>Inspection form · {form.stage}</h3><div className="hint">Gate {form.k + 1} of {form.gates} · {form.product} · {form.order}</div></div></header>
      <div className="frmg"><label>Machine / station<select value={machine} onChange={e => setMachine(e.target.value)}>{form.machines.map(m => <option key={m.v} value={m.v}>{m.l}</option>)}</select></label><label>Inspection date & time<input type="datetime-local" value={ts} onChange={e => setTs(e.target.value)} /></label></div>
      <div className="tw"><table className="t" style={{ minWidth: 560 }}><thead><tr><th>Parameter</th><th>Specification / tolerance</th><th>Actual measured value</th><th>Result</th></tr></thead><tbody>{form.params.map((p, i) => <tr key={i}><td>{p.n}</td><td>{p.spec}</td>
        <td>{p.fin ? <span className="mu">Auto from results</span> : p.v ? <select value={vals[i]} onChange={e => setVals(v => v.map((x, k) => k === i ? e.target.value : x))}><option value="">—</option><option>OK</option><option>NG</option></select> : <><input type="number" step="any" placeholder={String(p.max ? '0.0' : p.nom)} value={vals[i]} onChange={e => setVals(v => v.map((x, k) => k === i ? e.target.value : x))} style={{ maxWidth: 150 }} /> <span className="mu">{p.u}</span></>}</td>
        <td>{p.fin ? (complete || failed ? <Pill t={failed ? 'FAIL' : 'PASS'} tone={failed ? 'no' : 'ok'} /> : <Pill t="—" />) : res[i] === null ? <Pill t="—" /> : <Pill t={res[i] ? 'PASS' : 'FAIL'} tone={res[i] ? 'ok' : 'no'} />}</td></tr>)}</tbody></table></div>
      <div className="frmg"><label>Defect category (required on FAIL)<select value={defect} onChange={e => setDefect(e.target.value)}><option value="">—</option>{form.defects.map(d => <option key={d}>{d}</option>)}</select></label><label style={{ gridColumn: '1/-1' }}>Remarks<textarea className="in" rows="2" value={rem} onChange={e => setRem(e.target.value)} placeholder="Observations, gauge used, etc." /></label></div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><button className="btn" type="submit" disabled={busy}>Submit inspection</button><Pill t={failed ? 'Overall: FAIL' : complete ? 'Overall: PASS' : 'Overall: incomplete'} tone={failed ? 'no' : complete ? 'ok' : 'na'} /><span className="note">A FAIL automatically flags the part as Rework Required.</span></div></form>
      : form?.done ? <Banner tone="ok">All gates for this order are inspected.</Banner> : oi == null ? <Banner>No open production orders awaiting inspection.</Banner> : <Loading />}</div>;
}

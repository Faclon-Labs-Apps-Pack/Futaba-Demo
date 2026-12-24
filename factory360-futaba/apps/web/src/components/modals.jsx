// Order 360 and inspection detail modals.
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../state.jsx';
import { DataTable, Kv } from './ui.jsx';
import { Journey, InspectionCard } from './blocks.jsx';

function Shell({ onClose, children }) {
  useEffect(() => { const h = e => { if (e.key === 'Escape') onClose(); }; document.addEventListener('keydown', h); return () => document.removeEventListener('keydown', h); }, [onClose]);
  return <div id="modal" onClick={e => { if (e.target.id === 'modal') onClose(); }}><div className="mbox"><button className="mx" onClick={onClose} aria-label="Close">×</button><div style={{ display: 'grid', gap: 14 }}>{children}</div></div></div>;
}
export function OrderModal({ id, stage, onClose }) {
  const [d, setD] = useState(null), [k, setK] = useState(stage ?? null), [err, setErr] = useState('');
  useEffect(() => { api(`/quality/order/${id}`, { query: { k: k ?? '' } }).then(setD).catch(e => setErr(e.message)); }, [id, k]);
  return <Shell onClose={onClose}>{err ? <div className="errbox">{err}</div> : !d ? <div className="loading">Loading order…</div> : <>
    <h2>{d.title}</h2>
    {d.journey ? <Journey j={d.journey} onStage={setK} /> : <Kv items={[{ l: 'Product', v: d.info.product }, { l: 'Batch', v: d.info.batch }, { l: 'Date', v: d.info.date }]} />}
    {d.production ? <><h4>Production records ({d.production.rows.length})</h4><DataTable {...d.production} /></> : null}
    {d.events ? <><h4>Downtime events ({d.events.rows.length})</h4><DataTable {...d.events} /></> : null}
    {d.rework ? <><h4>Rework records ({d.rework.rows.length})</h4><DataTable {...d.rework} /></> : null}</>}</Shell>;
}
export function InspectionModal({ id, onClose }) {
  const [d, setD] = useState(null), { toast, user } = useApp(), nav = useNavigate();
  const load = () => api(`/quality/inspections/${id}`).then(setD).catch(e => toast(e.message));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const approve = async iid => { try { await api(`/quality/inspections/${iid}/approve`, { method: 'POST' }); toast('Inspection approved.'); load(); } catch (e) { toast(e.message); } };
  return <Shell onClose={onClose}>{!d ? <div className="loading">Loading…</div> : <>
    <h2>{d.label} · {d.stage} · {d.order}</h2><InspectionCard x={d} onApprove={approve} />
    {user.pages.includes('quality') ? <div><button className="btn g s" onClick={() => { onClose(); nav(`/quality/journey?o=${d.oi}&k=${d.k}`); }}>Open product journey</button></div> : null}</>}</Shell>;
}

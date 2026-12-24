// App shell: collapsible sidebar with sections, header with drill crumbs, sticky filter bar with chips, tabs.
import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useApp, PAGE_FILTERS } from '../state.jsx';
import { MACH, MI, PRD, CATS, OPS, OPA, INSP, DEF, ALLDEF, AREAS, AN, dateOf, dIdx, ymd } from '@f360/shared';
import { NAVICON } from './icons.jsx';
import { useTooltip } from './ui.jsx';
import { OrderModal, InspectionModal } from './modals.jsx';

export const PAGES = { exec: 'Executive Dashboard', oee: 'OEE Monitoring', quality: 'Digital Quality Inspection', rework: 'Rework Traceability', weld: 'Weld Intelligence', logbook: 'Digital Logbook', setup: 'Plant Setup' };
const HOME = { exec: '/exec', oee: '/oee/overview', quality: '/quality/summary', rework: '/rework/analytics', weld: '/weld/overview', logbook: '/logbook/entry', setup: '/setup/limits' };
export const TABS = {
  oee: [['overview', 'Overview'], ['downtime', 'Downtime'], ['performance', 'Performance'], ['alarms', 'Machine alarms'], ['insights', 'AI insights']],
  quality: [['summary', 'Quality summary'], ['new', 'New inspection'], ['log', 'Inspection logbook'], ['journey', 'Product journey']],
  rework: [['analytics', 'Rework analytics'], ['entry', 'Rework entry'], ['log', 'Rework logbook']],
  weld: [['overview', 'Overview'], ['params', 'Process parameters'], ['consumables', 'Wire consumables'], ['downtime', 'Welding downtime'], ['quality', 'Weld quality']],
  logbook: [['entry', 'Quality entry'], ['rework', 'Rework management'], ['trace', 'Product traceability'], ['reports', 'Logbook reports']],
  setup: [['limits', 'Form limits & configuration'], ['machines', 'Machine master'], ['routes', 'Product journeys'], ['about', 'About the data']],
};
export const tabsFor = (user, page) => { const all = TABS[page] || []; const allow = user?.tabs?.[page]; return allow ? all.filter(t => allow.includes(t[0])) : all; };
export const homeFor = user => user?.home || HOME[user?.pages?.[0]] || '/exec';

function FilterBar({ page }) {
  const { F, setF, resetF, config } = useApp(); const keys = PAGE_FILTERS[page] || []; const END = config.meta.end;
  const sel = (k, label, opts) => <label className="fl" key={k}><span>{label}</span><select value={F[k]} onChange={e => setF({ [k]: e.target.value })}><option value="">All</option>{opts.map(o => <option key={o[0]} value={o[0]}>{o[1]}</option>)}</select></label>;
  const ctl = []; for (const k of keys) {
    if (k === 'area') ctl.push(sel('area', 'Manufacturing area', AREAS.map(a => [a.id, a.n])));
    if (k === 'line') ctl.push(sel('line', 'Production line', AREAS.filter(a => !F.area || a.id === F.area).flatMap(a => a.lines.map(l => [l, l]))));
    if (k === 'machine') ctl.push(sel('machine', 'Machine', MACH.filter(m => (page !== 'weld' || m.a === 'WL') && (page === 'weld' || !F.area || m.a === F.area) && (!F.line || m.l === F.line)).map(m => [m.id, m.n])));
    if (k === 'product') ctl.push(sel('product', 'Product code', PRD.map(p => [p.c, p.c + ' · ' + p.n])));
    if (k === 'cat') ctl.push(sel('cat', 'Product category', CATS.map(c => [c, c])));
    if (k === 'po') ctl.push(<label className="fl" key="po"><span>Order / batch no.</span><input defaultValue={F.po} key={F.po} placeholder="e.g. PO-261210" style={{ width: 150 }} onBlur={e => setF({ po: e.target.value.trim() })} onKeyDown={e => { if (e.key === 'Enter') setF({ po: e.target.value.trim() }); }} /></label>);
    if (k === 'shift') ctl.push(sel('shift', 'Shift', [['0', 'Shift A'], ['1', 'Shift B'], ['2', 'Shift C']]));
    if (k === 'operator') ctl.push(sel('operator', page === 'rework' ? 'Assigned employee' : 'Operator', (F.area && OPA[F.area] ? OPA[F.area].map(i => OPS[i]) : OPS).map(o => [o, o])));
    if (k === 'inspector') ctl.push(sel('inspector', 'Quality inspector', INSP.map(o => [o, o])));
    if (k === 'defect') ctl.push(sel('defect', 'Defect category', (F.area && DEF[F.area] ? DEF[F.area].map(d => d[0]) : ALLDEF).map(o => [o, o])));
  }
  const toD = v => v ? Math.max(0, Math.min(END, dIdx(new Date(v + 'T00:00')))) : null;
  const lab = { area: v => AN[v]?.n, line: v => 'Line ' + v, machine: v => MI[v]?.n, product: v => v, cat: v => v, po: v => 'Order ' + v, shift: v => 'Shift ' + 'ABC'[+v], operator: v => v, inspector: v => 'Inspector ' + v, defect: v => v };
  const act = keys.filter(k => F[k]);
  return <div className="fbar">
    <label className="fl"><span>From</span><input type="date" value={ymd(dateOf(F.from))} min="2025-01-01" max={ymd(dateOf(END))} onChange={e => { const d = toD(e.target.value); if (d != null) setF({ from: d }); }} /></label>
    <label className="fl"><span>To</span><input type="date" value={ymd(dateOf(F.to))} min="2025-01-01" max={ymd(dateOf(END))} onChange={e => { const d = toD(e.target.value); if (d != null) setF({ to: d }); }} /></label>
    {ctl}<button className="btn g s" onClick={resetF}>Reset filters</button>
    <div className="fchips"><span className="mu">Showing:</span><span className="fchip dt">{fmt(F.from)} – {fmt(F.to)} ({F.to - F.from + 1} days)</span>
      {act.length ? act.map(k => <span key={k} className="fchip">{lab[k](F[k])}<button aria-label="Clear" onClick={() => setF({ [k]: '', ...(k === 'area' ? { line: '', machine: '' } : {}) })}>×</button></span>) : <span className="mu">all areas, lines, machines and products</span>}
      {page === 'oee' && F.reason ? <span className="fchip">Reason: {F.reason}<button onClick={() => setF({ reason: '' })}>×</button></span> : null}</div></div>;
}
const fmt = d => { const t = dateOf(d); return t.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); };

function Crumbs() {
  const { F, setF } = useApp();
  const items = [['Plant', () => setF({ area: '', line: '', machine: '', reason: '' })]];
  if (F.area) items.push([AN[F.area].n, () => setF({ machine: '', line: '', reason: '' })]);
  if (F.machine) items.push([MI[F.machine]?.n, () => setF({ reason: '' })]);
  if (F.reason) items.push([F.reason, null]);
  return <div className="crumbs">{items.map(([t, fn], i) => <React.Fragment key={i}>{i ? <span>›</span> : null}{i < items.length - 1 ? <button onClick={fn}>{t}</button> : <b>{t}</b>}</React.Fragment>)}</div>;
}

export function Layout() {
  const { user, logout, modal, setModal, toastMsg, F, setF, config } = useApp();
  const [col, setCol] = useState(() => { try { return localStorage.getItem('f360_col') === '1'; } catch { return false; } });
  const loc = useLocation(); const nav = useNavigate();
  const page = loc.pathname.split('/')[1] || 'exec'; const tab = loc.pathname.split('/')[2];
  useTooltip();
  useEffect(() => { try { localStorage.setItem('f360_col', col ? '1' : '0'); } catch { /* ignore */ } }, [col]);
  useEffect(() => { if (!user.pages.includes(page)) nav(homeFor(user), { replace: true }); }, [page, user, nav]);
  const tabs = tabsFor(user, page);
  const showF = page !== 'setup' && !(page === 'logbook' && tab !== 'reports');
  const presets = [[730, 'All data (24 months)'], [365, 'Last 12 months'], [90, 'Last 90 days'], [30, 'Last 30 days'], [7, 'Last 7 days']];
  const END = config.meta.end; const curP = F.to === END ? (F.from === 0 ? 730 : END - F.from + 1) : -1;
  const NS = [['Reports', ['exec', 'oee', 'quality', 'rework', 'weld']], ['Manual entry', ['logbook']], ['Settings', ['setup']]];
  return <div className={`app ${col ? 'col' : ''}`}>
    <aside id="sb"><div className="top"><div className="logo">F360</div><div className="nm hc">Factory360<span>Futaba Automotive</span></div><button className="cbtn" onClick={() => setCol(c => !c)} aria-label="Collapse sidebar" title="Collapse / expand sidebar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 6h16M4 12h16M4 18h16" /></svg></button></div>
      <nav>{NS.map(([t, ps]) => { const ok = ps.filter(p => user.pages.includes(p)); return ok.length ? <React.Fragment key={t}><div className="nsec"><span className="hc">{t}</span></div>{ok.map(p => <NavLink key={p} to={HOME[p] === '/quality/summary' ? '/quality/' + (tabsFor(user, 'quality')[0]?.[0] || 'summary') : HOME[p] === '/rework/analytics' ? '/rework/' + (tabsFor(user, 'rework')[0]?.[0] || 'analytics') : HOME[p]} className={() => page === p ? 'active' : ''} title={PAGES[p]}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={NAVICON[p]} /></svg><span className="hc">{PAGES[p]}</span></NavLink>)}</React.Fragment> : null; })}</nav>
      <div className="bot"><label className="hc">Date filter<select value={presets.some(p => p[0] === curP) ? curP : 'custom'} onChange={e => { const n = +e.target.value; if (n) setF({ to: END, from: n >= 730 ? 0 : Math.max(0, END - n + 1) }); }}>{presets.map(([n, l]) => <option key={n} value={n}>{l}</option>)}<option value="custom">Custom range</option></select></label>
        <div className="usr"><div className="av">{user.name.split(' ').map(x => x[0]).join('')}</div><div className="hc"><b>{user.name}</b><small>{user.label}</small></div></div>
        <button className="btn g s" onClick={logout} style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'center' }}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" /></svg><span className="hc">Logout</span></button></div></aside>
    <main id="main"><div className="hdr"><h1>{PAGES[page]}</h1><span className="badge">Demo data · simulated</span>{page === 'oee' || page === 'exec' ? <Crumbs /> : null}</div>
      {showF ? <FilterBar page={page} /> : null}
      {tabs.length ? <div className="tabs">{tabs.map(([k, l]) => <NavLink key={k} to={`/${page}/${k}`} className={() => (tab === k || (page === 'logbook' && k === 'entry' && ['start', 'session'].includes(tab)) || (page === 'logbook' && k === 'rework' && tab === 'rework')) ? 'active' : ''}>{l}</NavLink>)}</div> : null}
      <div id="pg"><Outlet /></div></main>
    {modal?.kind === 'order' ? <OrderModal id={modal.id} stage={modal.stage} onClose={() => setModal(null)} /> : null}
    {modal?.kind === 'ins' ? <InspectionModal id={modal.id} onClose={() => setModal(null)} /> : null}
    {toastMsg ? <div id="toast" style={{ display: 'block' }}>{toastMsg}</div> : null}
  </div>;
}

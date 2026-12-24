// Renders server view-model "blocks" and the richer composite widgets (OEE hero, area cards, plant map, boxes, journey).
import React, { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../state.jsx';
import { Kpis, Card, ChartView, DataTable, Insights, Banner, Heatmap, Kv, Tile, Spark, Ring, Delta, Rich, Pill } from './ui.jsx';
import { MICON } from './icons.jsx';

/** Turns row links and chart clicks into navigation, filter changes or modals. */
export function useActions() {
  const nav = useNavigate(); const { setF, setModal } = useApp();
  const onLink = useCallback(link => {
    if (!link) return;
    if (link.modal) return setModal({ kind: link.modal, id: link.id, stage: link.stage });
    if (link.set) setF(link.set);
    if (link.nav) nav(link.nav);
  }, [nav, setF, setModal]);
  const onChartClick = useCallback((click, i) => { const v = click.values[i]; if (v == null) return; setF({ [click.set]: v }); if (click.nav) nav(click.nav); }, [nav, setF]);
  return { onLink, onChartClick };
}

export function Block({ b }) {
  const { onLink, onChartClick } = useActions();
  if (!b) return null;
  switch (b.type) {
    case 'kpis': return <Kpis items={b.items} />;
    case 'grid': return <div className={b.cols === '3' ? 'g3' : b.cols === '21' ? 'g21' : 'g2'}>{b.items.map((x, i) => <Block key={i} b={x} />)}</div>;
    case 'card': return <Card title={b.title} hint={b.hint} cls={b.cls} actions={b.actions?.length ? <div style={{ display: 'flex', gap: 8 }}>{b.actions.map((a, i) => <button key={i} className="btn g s" onClick={() => onLink(a)}>{a.label}</button>)}</div> : null}>{b.body.map((x, i) => <Block key={i} b={x} />)}</Card>;
    case 'chart': return <ChartView spec={b.spec} h={b.h} onClick={onChartClick} />;
    case 'table': return <DataTable cols={b.cols} rows={b.rows} size={b.size} stack={b.stack} empty={b.empty} total={b.total} onRow={onLink} />;
    case 'insights': return <Insights items={b.items} />;
    case 'banner': return <Banner tone={b.tone}>{b.text}</Banner>;
    case 'text': return <p className={b.muted ? 'mu' : ''} style={{ margin: 0 }}>{b.text}</p>;
    case 'kv': return <Kv items={b.items} />;
    case 'heatmap': return <Heatmap cols={b.cols} rows={b.rows} legend={b.legend} />;
    case 'oeehero': return <OeeHero b={b} />;
    case 'areacards': return <AreaCards b={b} />;
    case 'plantmap': return <PlantMap b={b} />;
    default: return null;
  }
}
export const Blocks = ({ blocks }) => <>{(blocks || []).map((b, i) => <Block key={i} b={b} />)}</>;

export function Boxes({ items }) {
  return <div className="bx">{items.map((x, i) => <section key={i} className="card box" style={{ '--bc': x.color }}><header><h3>{x.title}</h3><span className="note">{x.note}</span></header>
    {x.tiles?.length ? <div className="tiles" style={x.cols ? { gridTemplateColumns: `repeat(${x.cols},minmax(0,1fr))` } : undefined}>{x.tiles.map((t, j) => <Tile key={j} t={t} />)}</div> : null}
    <div className="bxi"><Rich text={x.insight} /></div></section>)}</div>;
}
function OeeHero({ b }) {
  return <div className="oeeg">
    <section className="card box" style={{ '--bc': b.level.c }}><header><div><h3>Overall Equipment Effectiveness</h3><div className="hint">OEE = Availability × Performance × Quality · Δ {b.dl}</div></div></header>
      <div className="oeehero"><Ring v={b.oee} c={b.level.c} size={150} stroke={16} /><div style={{ display: 'grid', gap: 6, flex: 1, minWidth: 160 }}><span className="lvchip" style={{ '--lc': b.level.c }}>{b.level.t}</span><div className="big"><Delta d={b.delta} /> {b.dl}</div><div className="note">OEE trend across the selected range</div><Spark s={b.spark} /></div></div>
      <div className="apq">{b.apq.map(x => <div key={x.k} style={{ '--lc': x.level.c }}><Ring v={x.v} c={x.level.c} size={96} stroke={10} /><b>{x.n}</b><span className="lvchip" style={{ '--lc': x.level.c }}>{x.level.t}</span><div><Delta d={x.delta} /></div><small>{x.sub}</small><Spark s={x.spark} /></div>)}</div>
      <div className="lvleg"><span><i style={{ background: '#22c55e' }} />OEE ≥ 85 · A ≥ 90 · P ≥ 95 · Q ≥ 99</span><span><i style={{ background: '#f59e0b' }} />OEE 65–85 · A 80–90 · P 85–95 · Q 97–99</span><span><i style={{ background: '#ef4444' }} />below</span></div></section>
    <section className="card box" style={{ '--bc': '#3d8bfd' }}><header><div><h3>Production detail</h3><div className="hint">Trend lines show the selected range · Δ {b.dl}</div></div></header><div className="pd">{b.detail.map((t, i) => <Tile key={i} t={t} />)}</div></section></div>;
}
function AreaCards({ b }) {
  const { setF } = useApp(); const { onLink } = useActions(); const [open, setOpen] = React.useState(b.open);
  React.useEffect(() => setOpen(b.open), [b.open]);
  const toggle = id => { const n = open === id ? '' : id; setOpen(n); window.dispatchEvent(new CustomEvent('f360:openArea', { detail: n })); };
  return <section className="card"><header><div><h3>OEE by area</h3><div className="hint">Click an area to see its lines and machines</div></div>{open && b.items.length > 1 ? <button className="btn g s" onClick={() => toggle(open)}>Collapse</button> : null}</header>
    <div className="ac">{b.items.map(a => <button key={a.id} className={`acard ${open === a.id ? 'on' : ''}`} style={{ '--lc': a.level.c }} onClick={() => toggle(a.id)}>
      <div className="top"><Ring v={a.oee} c={a.level.c} size={74} stroke={8} /><div><h4>{a.name}</h4><span className="lvchip" style={{ '--lc': a.level.c }}>{a.level.t}</span><div className="note" style={{ marginTop: 4 }}>{a.sub}</div></div></div>
      {a.apq.map(x => <div key={x.k} className="mbar"><span>{x.k}</span><i><span style={{ width: Math.min(100, x.v) + '%', background: x.c }} /></i><span style={{ color: x.c, textAlign: 'right' }}>{x.v.toFixed(1)}%</span></div>)}<Spark s={a.spark} /></button>)}</div>
    {b.detail && open ? <div style={{ marginTop: 4 }}><h4 style={{ margin: '4px 0 8px' }}>{b.detail.title} <span className="note">click a machine for its downtime</span></h4><DataTable {...b.detail.table} onRow={onLink} /></div> : null}</section>;
}
export function PlantMap({ b }) {
  return <Card title="Plant map" hint={`All 17 machines by production line · snapshot ${b.snap} · hover a machine for how long it has been in that state`}>
    <div className="pmsum">{b.summary.map(s => <span key={s.k}><i style={{ background: s.color }} />{s.label} <b>{s.n}</b></span>)}</div>
    <div className="pl">{b.areas.map(a => <div key={a.id} className="pla"><div className="plah"><b>{a.name}</b><span>{a.sub}</span></div><div className="plls">
      {a.lines.map(l => <div key={l.id} className="pll"><div className="pllh"><b>{l.id}</b> · {l.name}<span>{l.serial ? 'serial flow' : 'parallel machines'}</span></div><div className="plm">
        {l.machines.map((m, i) => <React.Fragment key={m.id}>{i && l.serial ? <span className="arr" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 12h15M14 7l5 5-5 5" /></svg></span> : null}
          <div className={`mt st-${m.st}`} data-tip={m.tip} tabIndex={0}><div className="mi" style={{ color: m.color, background: m.color + '18', borderColor: m.color + '88' }}><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: MICON[m.icon] || '' }} /></div>
            <div className="mn">{m.name}</div><div className="mid">{m.id}</div><div className="ms"><span className="sd" style={{ background: m.color }} />{m.label}{m.dur ? ` · ${m.dur}` : ''}</div></div></React.Fragment>)}</div></div>)}</div></div>)}</div></Card>;
}

/** Product quality journey (stepper + stage logbook). */
export function Journey({ j, onStage, onApprove }) {
  const { onLink } = useActions();
  if (!j) return null;
  const ico = { pass: '✓', fail: '✕', rework: '!' };
  return <>
    <div className="kv">{[['Product code', j.order.code], ['Product name', j.order.name], ['Production order', j.order.id], ['Batch / lot', j.order.batch], ['Manufacturing date', j.order.date], ['Manufacturing area', j.order.area], ['Planned quantity', j.order.plan], ['Actual quantity', j.order.act], ['Shift', j.order.shift]].map(([l, v]) => <div key={l}><span>{l}</span><b>{v}</b></div>)}</div>
    <div className="jr">{j.stages.map(s => <button key={s.k} className={`js ${s.st} ${s.k === j.sel ? 'on' : ''}`} onClick={() => onStage?.(s.k)}><span className="nd">{ico[s.st] || s.k + 1}</span><b>{s.name}</b><small>{s.label}</small></button>)}</div>
    <Banner tone={j.banner.tone}>{j.banner.text}</Banner>
    {j.logbook ? <><h4>Digital Logbook entries for batch {j.order.batch}</h4><DataTable {...j.logbook} onRow={onLink} /></> : null}
    <h4>{j.stage.name} · inspection logbook</h4>
    {!j.stage.inspections.length ? <p className="mu">No inspection recorded yet for this gate.</p> : j.stage.inspections.map(x => <InspectionCard key={x.id} x={x} onApprove={onApprove} />)}
    {j.stage.rework ? <><h4>Rework history</h4><DataTable {...j.stage.rework} /></> : null}
  </>;
}
export function InspectionCard({ x, onApprove }) {
  return <div className="card" style={{ background: 'var(--p2)' }}><header><div><b>{x.label}</b> · {x.ts} · attempt {x.att}{x.att > 1 ? ' (re-inspection)' : ''}</div><div><Pill t={x.res} tone={x.res === 'PASS' ? 'ok' : 'no'} /> <Pill t={x.appr} tone={x.appr === 'Approved' ? 'ok' : 'wa'} /></div></header>
    <Kv items={[{ l: 'Machine / station', v: x.machine }, { l: 'Inspector', v: x.inspector }, { l: 'Shift', v: x.shift }, { l: 'Defect category', v: x.defect }]} />
    <DataTable cols={['Parameter', 'Specification / tolerance', 'Measured', 'Result']} rows={x.params.filter(Boolean).map(p => ({ cells: [p.n, p.spec, { text: p.val, bold: 1 }, { pill: p.ok ? 'PASS' : 'FAIL', tone: p.ok ? 'ok' : 'no' }] }))} size={10} />
    <div className="note">Remarks: {x.remarks}</div>{x.canApprove && onApprove ? <div><button className="btn s" onClick={() => onApprove(x.id)}>Approve inspection</button></div> : null}</div>;
}

import React from 'react';
import { useApp, useApi, filterQuery } from '../state.jsx';
import { Blocks, Boxes, PlantMap } from '../components/blocks.jsx';
import { Card, Insights } from '../components/ui.jsx';
import { Loading, ErrorBox } from './common.jsx';
export default function Exec() {
  const { F, setF, config } = useApp(); const q = filterQuery(F, 'exec'); const END = config.meta.end;
  const p = useApi('/production/exec', q), w = useApi('/weld/exec-box', q), ins = useApi('/insights/exec', q);
  if (p.error) return <ErrorBox error={p.error} retry={p.reload} />;
  if (!p.data) return <Loading />;
  const rng = [[7, 'Last week'], [30, '30 days'], [90, '90 days'], [180, '180 days'], [365, '12 months'], [0, 'All']], cur = F.to === END ? (F.from === 0 ? 0 : END - F.from + 1) : -1;
  return <div style={{ display: 'grid', gap: 16, opacity: p.loading ? .6 : 1 }}>
    <div className="rng"><span className="mu">Time range</span>{rng.map(([n, l]) => <button key={n} className={cur === n ? 'on' : ''} onClick={() => setF({ to: END, from: n ? Math.max(0, END - n + 1) : 0 })}>{l}</button>)}<span className="note">{p.data.range.label}</span></div>
    <Boxes items={[...p.data.boxes, ...(w.data ? [w.data] : [{ title: 'Welding analytics', color: '#a78bfa', note: '', tiles: [], insight: w.error ? 'Weld service unavailable.' : 'Loading…' }])]} />
    <PlantMap b={p.data.plantmap} />
    <Card title="AI insights" hint={`Calculated from the dataset for the 30 days to the selected end date vs the 30 days before`}>{ins.data ? <div className="g2" style={{ gap: 10 }}><Insights items={ins.data.left} /><Insights items={ins.data.right} /></div> : ins.error ? <div className="mu">Insights unavailable.</div> : <Loading />}</Card>
    <Blocks blocks={p.data.blocks} /></div>;
}

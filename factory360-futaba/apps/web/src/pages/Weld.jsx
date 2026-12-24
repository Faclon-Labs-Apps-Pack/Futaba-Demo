import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { BlocksPage } from './common.jsx';
export default function Weld() {
  const { tab = 'overview' } = useParams(); const [cell, setCell] = useState('');
  if (tab === 'params') return <BlocksPage path="/weld/params" page="weld" extra={cell ? { cell } : undefined}>{d => <section className="card"><header><h3>Cell</h3></header><select className="sel" value={d.cell} onChange={e => setCell(e.target.value)} style={{ maxWidth: 320 }}>{d.cells.map(c => <option key={c.v} value={c.v}>{c.l}</option>)}</select></section>}</BlocksPage>;
  const path = { overview: '/weld/overview', consumables: '/weld/consumables', downtime: '/weld/downtime', quality: '/weld/quality' }[tab] || '/weld/overview';
  return <BlocksPage path={path} page="weld" />;
}

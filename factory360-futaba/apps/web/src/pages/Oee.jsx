import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useApp, useApi, filterQuery } from '../state.jsx';
import { BlocksPage, Loading } from './common.jsx';
import { Card, Insights } from '../components/ui.jsx';
export default function Oee() {
  const { tab = 'overview' } = useParams(); const [open, setOpen] = useState('');
  useEffect(() => { const h = e => setOpen(e.detail); window.addEventListener('f360:openArea', h); return () => window.removeEventListener('f360:openArea', h); }, []);
  if (tab === 'insights') return <OeeInsights />;
  const path = { overview: '/production/oee/overview', downtime: '/production/oee/downtime', performance: '/production/oee/performance', alarms: '/production/oee/alarms' }[tab] || '/production/oee/overview';
  return <BlocksPage path={path} page="oee" extra={tab === 'overview' && open ? { open } : undefined} />;
}
function OeeInsights() {
  const { F } = useApp(); const { data } = useApi('/insights/oee', filterQuery(F, 'oee'));
  if (!data) return <Loading />;
  return <div style={{ display: 'grid', gap: 16 }}><div className="g2"><Card title="OEE & downtime insights" hint="Every statement is computed from the dataset. Percentage-point (pp) changes are used for OEE; percent (%) for relative changes."><Insights items={data.oee} /></Card><Card title="Welding insights"><Insights items={data.weld} /></Card></div>
    <Card title="Alarm insights"><Insights items={data.alarms} /></Card>
    <Card title="How the insights are calculated"><p className="mu" style={{ margin: 0, maxWidth: '90ch' }}>The engine compares the 30 days ending on the selected “To” date with the 30 days before. OEE differences are reported in percentage points; downtime, cycle-time, rejection and event changes are relative changes in percent. Correlations carry a Pearson coefficient and are not claimed as causes.</p></Card></div>;
}

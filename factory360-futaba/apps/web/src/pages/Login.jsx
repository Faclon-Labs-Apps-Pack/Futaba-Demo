import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../state.jsx';
import { homeFor } from '../components/layout.jsx';
const DEMO = [['planthead', 'Production Head'], ['operator', 'Production Operator'], ['qualitysupervisor', 'Quality Supervisor'], ['qualityinspector', 'Quality Inspector']];
export default function Login() {
  const { login } = useApp(); const nav = useNavigate();
  const [u, setU] = useState(''), [p, setP] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const submit = async e => { e.preventDefault(); setBusy(true); setErr(''); try { const user = await login(u.trim(), p); nav(homeFor(user), { replace: true }); } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  return <div id="login">
    <div className="vis"><div className="brand"><div className="logo">F360</div>Factory360 <span className="mu" style={{ fontWeight: 500 }}>for Futaba Automotive Manufacturing</span></div>
      <div><h1>Every machine, part and weld on one record.</h1><p>Plant-wide OEE, digital inspection logbooks, rework traceability and robotic weld intelligence for manifold, muffler, spinning, press and welding operations.</p>
        <svg viewBox="0 0 680 230" role="img" aria-label="Simplified plant schematic"><g fill="none" stroke="#2a3a58" strokeWidth="1.5">{[10, 180, 350, 520].map(x => <rect key={x} x={x} y="20" width="150" height="120" rx="8" />)}</g>
          <g fill="#8e9ab0" fontSize="12"><text x="22" y="40">Press Shop</text><text x="192" y="40">Spinning</text><text x="362" y="40">Manifold &amp; Muffler</text><text x="532" y="40">Robotic Welding</text></g>
          <g><rect x="30" y="60" width="34" height="26" rx="4" fill="#22c55e" /><rect x="72" y="60" width="34" height="26" rx="4" fill="#22c55e" /><rect x="114" y="60" width="34" height="26" rx="4" fill="#f59e0b" /><rect x="30" y="96" width="34" height="26" rx="4" fill="#22c55e" /><rect x="72" y="96" width="34" height="26" rx="4" fill="#22c55e" />
            <circle cx="220" cy="85" r="18" fill="none" stroke="#22c55e" strokeWidth="6" /><circle cx="270" cy="85" r="18" fill="none" stroke="#22c55e" strokeWidth="6" /><circle cx="245" cy="118" r="12" fill="none" stroke="#64748b" strokeWidth="5" />
            <rect x="362" y="70" width="126" height="10" rx="5" fill="#22c55e" /><rect x="362" y="92" width="96" height="10" rx="5" fill="#22c55e" /><ellipse cx="430" cy="122" rx="40" ry="10" fill="#22c55e" />
            <rect x="540" y="60" width="50" height="34" rx="5" fill="#22c55e" /><rect x="600" y="60" width="50" height="34" rx="5" fill="#22c55e" /><rect x="540" y="100" width="50" height="34" rx="5" fill="#ef4444" /><rect x="600" y="100" width="50" height="34" rx="5" fill="#22c55e" /></g>
          <path d="M10 185 H670" stroke="#3d8bfd" strokeOpacity=".6" strokeWidth="3" /><text x="10" y="215" fill="#e7ecf4" fontSize="12">Production order → Press → Spinning → Assembly → Weld → Final quality gate</text></svg></div>
      <p className="mu" style={{ fontSize: 13 }}>Simulated demo dataset over two years. No live PLC connectivity: the data model is built to take Factory360 data acquisition later.</p></div>
    <div className="frm"><form onSubmit={submit} autoComplete="off"><h2>Sign in</h2><p className="mu" style={{ margin: 0 }}>Use one of the four demo accounts. Password for all: Demo@123</p>
      <label>Username<input className="in" value={u} onChange={e => setU(e.target.value)} autoComplete="username" /></label>
      <label>Password<input className="in" type="password" value={p} onChange={e => setP(e.target.value)} autoComplete="current-password" /></label>
      <div className="err">{err}</div><button className="btn" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      <div className="demo">{DEMO.map(([k, l]) => <button type="button" key={k} onClick={() => { setU(k); setP('Demo@123'); setErr(''); }}><b>{l}</b><span>{k}</span></button>)}</div>
      <p className="mu" style={{ fontSize: 12, margin: 0 }}>Demo credentials only. Replace with your identity provider (SSO / OIDC) before production use.</p></form></div></div>;
}

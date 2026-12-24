// App-wide state: auth session, master config, filters (per page), modal and toast.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, getToken, setToken } from './api.js';
import { MACH, PRD, MI } from '@f360/shared';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);
export const FKEYS = ['area', 'line', 'machine', 'product', 'cat', 'po', 'shift', 'operator', 'inspector', 'defect'];
export const PAGE_FILTERS = {
  exec: ['area', 'line', 'machine', 'product', 'cat', 'shift'], oee: ['area', 'line', 'machine', 'product', 'cat', 'po', 'shift', 'operator'],
  quality: ['area', 'machine', 'product', 'cat', 'po', 'shift', 'inspector', 'defect'], rework: ['area', 'machine', 'product', 'cat', 'po', 'shift', 'operator', 'inspector', 'defect'],
  weld: ['machine', 'product', 'po', 'shift', 'operator'], logbook: ['area', 'machine', 'product', 'cat', 'shift', 'operator'], setup: [],
};

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [config, setConfig] = useState(null);
  const [F, setFState] = useState({ from: 0, to: 0, reason: '', ...Object.fromEntries(FKEYS.map(k => [k, ''])) });
  const [modal, setModal] = useState(null);
  const [toastMsg, setToastMsg] = useState('');
  const tRef = useRef(0);
  const toast = useCallback(m => { setToastMsg(m); clearTimeout(tRef.current); tRef.current = setTimeout(() => setToastMsg(''), 3200); }, []);

  const loadConfig = useCallback(async () => {
    const c = await api('/master/config');
    c.machines.forEach(x => { const t = MACH.find(z => z.id === x.id); if (t) t.n = x.name; });
    c.products.forEach(x => { const t = PRD.find(z => z.c === x.code); if (t) t.route = x.route; });
    setConfig(c); setFState(f => (f.to ? f : { ...f, to: c.meta.end }));
    return c;
  }, []);
  useEffect(() => { (async () => { if (getToken()) { try { const me = await api('/auth/me'); setUser(me); await loadConfig(); } catch { setToken(null); } } setBooting(false); })(); }, [loadConfig]);
  useEffect(() => { const h = () => { setToken(null); setUser(null); }; window.addEventListener('f360:logout', h); return () => window.removeEventListener('f360:logout', h); }, []);

  const login = useCallback(async (username, password) => { const r = await api('/auth/login', { method: 'POST', body: { username, password } }); setToken(r.token); setUser(r.user); await loadConfig(); return r.user; }, [loadConfig]);
  const logout = useCallback(() => { setToken(null); setUser(null); setConfig(null); }, []);
  const setF = useCallback(p => setFState(f => {
    const n = { ...f, ...p };
    if (p.machine) n.area = MI[p.machine]?.a || n.area;
    if ('area' in p && !p.machine) { if (n.machine && MI[n.machine]?.a !== n.area) n.machine = ''; if (n.line && n.area && !n.line.startsWith(n.area)) n.line = ''; }
    if ('line' in p && p.line && n.machine && MI[n.machine]?.l !== p.line) n.machine = '';
    if (n.from > n.to) n.from = Math.max(0, n.to - 29);
    return n;
  }), []);
  const resetF = useCallback(() => setFState(f => ({ ...f, reason: '', ...Object.fromEntries(FKEYS.map(k => [k, ''])) })), []);
  const refreshConfig = loadConfig;
  const value = useMemo(() => ({ user, booting, config, login, logout, F, setF, resetF, modal, setModal, toast, toastMsg, refreshConfig }), [user, booting, config, login, logout, F, setF, resetF, modal, toast, toastMsg, refreshConfig]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Query object for the current page's visible filters only (hidden filters never leak across pages). */
export function filterQuery(F, page, extra = {}) {
  const q = { from: F.from, to: F.to };
  for (const k of PAGE_FILTERS[page] || []) if (F[k]) q[k] = F[k];
  if (page === 'oee' && F.reason) q.reason = F.reason;
  return { ...q, ...extra };
}

/** Fetch hook bound to a path and query; refetches when either changes. */
export function useApi(path, query, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const key = path + '?' + JSON.stringify(query || {});
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return; const ac = new AbortController(); setState(s => ({ ...s, loading: true, error: null }));
    api(path, { query, signal: ac.signal }).then(d => setState({ data: d, error: null, loading: false })).catch(e => { if (e.name !== 'AbortError') setState({ data: null, error: e, loading: false }); });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick, ...deps]);
  return { ...state, reload: () => setTick(t => t + 1) };
}

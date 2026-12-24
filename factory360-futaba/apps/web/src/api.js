// Thin API client for the gateway. Token is kept in localStorage for the browser session.
const BASE = import.meta.env.VITE_API_BASE || '/api';
const KEY = 'f360_token';
export const getToken = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const setToken = t => { try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); } catch { /* storage unavailable */ } };
export class ApiError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
export async function api(path, { method = 'GET', body, query, signal } = {}) {
  const url = new URL(BASE + path, window.location.origin);
  if (query) for (const [k, v] of Object.entries(query)) if (v !== '' && v != null) url.searchParams.set(k, v);
  const headers = { 'content-type': 'application/json' }; const t = getToken(); if (t) headers.authorization = 'Bearer ' + t;
  const r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, signal });
  let data = null; try { data = await r.json(); } catch { /* empty body */ }
  if (r.status === 401 && path !== '/auth/login') window.dispatchEvent(new Event('f360:logout'));
  if (!r.ok) throw new ApiError(r.status, data?.error || `Request failed (${r.status})`);
  return data;
}

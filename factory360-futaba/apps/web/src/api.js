// Thin API client for the gateway. Token is kept in localStorage for the browser session.
// Built with `vite build --mode standalone` (static/CSR hosting), requests are answered in the browser by
// src/local/ (simulated dataset + the services' view builders) instead of going over the network.
const STANDALONE = import.meta.env.MODE === 'standalone';
const BASE = STANDALONE ? '/api' : (import.meta.env.VITE_API_BASE || '/api');
const KEY = 'f360_token';
export const getToken = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const setToken = t => { try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); } catch { /* storage unavailable */ } };
export class ApiError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

async function localFetch(url, method, body, token, signal) {
  const { localRequest } = await import('./local/server.js');
  const r = await localRequest({ method, path: url.pathname.replace(/^\/api(?=\/)/, ''), query: Object.fromEntries(url.searchParams), body, token });
  if (signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
  return r;
}

export async function api(path, { method = 'GET', body, query, signal } = {}) {
  const url = new URL(BASE + path, window.location.origin);
  if (query) for (const [k, v] of Object.entries(query)) if (v !== '' && v != null) url.searchParams.set(k, v);
  const t = getToken();
  let status, data = null;
  if (STANDALONE) {
    ({ status, data } = await localFetch(url, method, body, t, signal));
  } else {
    const headers = { 'content-type': 'application/json' }; if (t) headers.authorization = 'Bearer ' + t;
    const r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, signal });
    status = r.status;
    try { data = await r.json(); } catch { /* empty body */ }
  }
  if (status === 401 && path !== '/auth/login') window.dispatchEvent(new Event('f360:logout'));
  if (status < 200 || status >= 300) throw new ApiError(status, data?.error || `Request failed (${status})`);
  return data;
}

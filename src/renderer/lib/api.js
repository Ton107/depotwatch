/**
 * In the desktop app `window.api` comes from the preload script. In the browser demo
 * (npm run demo) the same calls go over HTTP to scripts/demo-server.js.
 */
function httpApi() {
  const call = async (method, ...args) => {
    const r = await fetch('/api/' + method, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'Fehler');
    return j.result;
  };
  const api = new Proxy({}, { get: (_t, m) => (m === 'then' ? undefined : (...a) => call(m, ...a)) });
  const listeners = [], live = [];
  const es = new EventSource('/events');
  es.addEventListener('state', (e) => { const s = JSON.parse(e.data); listeners.forEach((cb) => cb(s)); });
  es.addEventListener('live', (e) => { const p = JSON.parse(e.data); live.forEach((cb) => cb(p)); });
  return new Proxy(api, {
    get(t, m) {
      if (m === 'onState') return (cb) => { listeners.push(cb); return () => {}; };
      if (m === 'onLive') return (cb) => { live.push(cb); return () => {}; };
      if (m === 'onNavigate') return () => () => {};
      if (m === 'platform') return 'demo';
      if (m === 'demo') return true;
      return t[m];
    },
  });
}

export const api = window.api || httpApi();

/** Which keys are in use, as text: pages that depend on them load again when it changes. */
export const keysOf = (s) => `${Boolean(s.hasApiKey)}|${Boolean(s.dataSources?.providers.some((p) => p.id === 'eodhd' && p.hasKey && p.enabled))}`;

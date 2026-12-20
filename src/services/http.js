'use strict';
/**
 * Thin wrapper around fetch with a browser user agent, timeouts, retries,
 * a tiny cookie jar (Yahoo needs one for some endpoints) and a concurrency pool.
 */

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';

const jar = new Map(); // host -> Map(name -> value)

function cookieHeader(url) {
  const host = new URL(url).hostname;
  const out = [];
  for (const [domain, cookies] of jar) {
    if (host === domain || host.endsWith('.' + domain)) for (const [k, v] of cookies) out.push(`${k}=${v}`);
  }
  return out.join('; ');
}

function storeCookies(url, res) {
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  if (!list.length) return;
  const host = new URL(url).hostname;
  for (const c of list) {
    const [pair, ...attrs] = c.split(';');
    const i = pair.indexOf('=');
    if (i < 1) continue;
    const domAttr = attrs.map((a) => a.trim()).find((a) => /^domain=/i.test(a));
    const domain = (domAttr ? domAttr.split('=')[1] : host).replace(/^\./, '');
    if (!jar.has(domain)) jar.set(domain, new Map());
    jar.get(domain).set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
}

class HttpError extends Error {
  constructor(message, status, url) { super(message); this.status = status; this.url = url; }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function request(url, opts = {}) {
  const { method = 'GET', headers = {}, body, timeout = 15000, retries = 1, cookies = false, as = 'text' } = opts;
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    try {
      const h = { 'User-Agent': UA, 'Accept-Language': 'de-DE,de;q=0.9,en;q=0.8', ...headers };
      if (cookies) { const c = cookieHeader(url); if (c) h.Cookie = c; }
      const res = await fetch(url, { method, headers: h, body, signal: ctrl.signal, redirect: 'follow' });
      if (cookies) storeCookies(url, res);
      if (res.status === 429 || res.status >= 500) throw new HttpError(`HTTP ${res.status}`, res.status, url);
      const data = as === 'buffer' ? Buffer.from(await res.arrayBuffer()) : await res.text();
      return { status: res.status, ok: res.ok, data, headers: res.headers };
    } catch (e) {
      lastErr = e.name === 'AbortError' ? new HttpError('Zeitüberschreitung', 0, url) : e;
      if (attempt < retries) await sleep(600 * (attempt + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

async function getJson(url, opts = {}) {
  const r = await request(url, { ...opts, headers: { Accept: 'application/json', ...(opts.headers || {}) } });
  if (!r.ok) throw new HttpError(`HTTP ${r.status}`, r.status, url);
  try { return JSON.parse(r.data); } catch { throw new HttpError('Antwort ist kein JSON', r.status, url); }
}

/** Runs async jobs with at most n at a time; failed jobs resolve to null. */
async function pool(jobs, n = 4) {
  const out = new Array(jobs.length).fill(null);
  let i = 0;
  const workers = Array.from({ length: Math.min(n, jobs.length) }, async () => {
    while (i < jobs.length) {
      const k = i++;
      try { out[k] = await jobs[k](); } catch { out[k] = null; }
    }
  });
  await Promise.all(workers);
  return out;
}

module.exports = { request, getJson, pool, HttpError, UA };

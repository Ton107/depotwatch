'use strict';
// The two long-lived connections: live prices (WebSocket) and long answers of Claude (server-sent
// events). Both run against stand-ins on this computer.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { Live, parseTick, trading, MAX } = require('../src/services/live');
const C = require('../src/services/claude');

// ------------------------------------------------------------------ live prices

function sockets() {
  const all = [];
  class Socket {
    constructor(url) { this.url = url; this.sent = []; this.closed = false; all.push(this); }
    send(t) { this.sent.push(JSON.parse(t)); }
    close() { this.closed = true; this.onclose?.(); }
    say(m) { this.onmessage?.({ data: JSON.stringify(m) }); }
  }
  return { all, Socket };
}

test('live: messages of the four markets', () => {
  assert.deepEqual(parseTick('us', { s: 'AAPL', p: 227.31, v: 100, ms: 'extended-hours', t: 1725198451165 }), { symbol: 'AAPL', price: 227.31, t: 1725198451165, size: 100, session: 'extended-hours' });
  assert.equal(parseTick('forex', { s: 'EURUSD', a: 1.2, b: 1.1, t: 1 * 1e12 }).price.toFixed(2), '1.15');
  assert.equal(parseTick('crypto', { s: 'BTC-USD', p: '90000.5', t: 1e12 }).price, 90000.5);
  assert.equal(parseTick('us', { s: 'X', p: 5, t: 1647973245 }).t, 1647973245000, 'seconds become milliseconds');
  assert.equal(parseTick('us', { s: 'X', p: 0 }), null); assert.equal(parseTick('us', { status_code: 200 }), null);
});

test('live: subscribes, changes the list, stays within 50 values', () => {
  const { all, Socket } = sockets(); const ticks = [];
  const l = new Live({ key: () => 'k&y', onTick: (f, t) => ticks.push([f, t.symbol, t.price]), WebSocketImpl: Socket });
  l.set({ us: ['NVDA', 'AAPL', 'NVDA'], eu: ['SAP.XETRA'] });
  assert.equal(all.length, 0, 'nothing happens before the start');
  l.start();
  assert.equal(all.length, 2); assert.match(all[0].url, /\/ws\/us\?api_token=k%26y$/);
  all[0].onopen(); all[0].say({ status_code: 200, message: 'Authorized' });
  assert.deepEqual(all[0].sent, [{ action: 'subscribe', symbols: 'NVDA,AAPL' }]);
  all[0].say({ s: 'NVDA', p: 180.5, t: Date.now() }); assert.deepEqual(ticks, [['us', 'NVDA', 180.5]]);
  l.set({ us: ['NVDA', 'MSFT'], eu: ['SAP.XETRA'] });
  assert.deepEqual(all[0].sent.slice(1), [{ action: 'unsubscribe', symbols: 'AAPL' }, { action: 'subscribe', symbols: 'MSFT' }]);
  assert.equal(l.status().some, true);
  l.set({ us: Array.from({ length: 80 }, (_, i) => 'S' + i), eu: ['SAP.XETRA'] });
  assert.equal(l.feeds.us.want.size, MAX); assert.equal(l.feeds.eu.want.size, 0); assert.equal(all[1].closed, true, 'a market without values is left');
  l.stop(); assert.equal(all[0].closed, true); assert.equal(l.status().some, false);
});

test('live: a refused key waits, a dropped line comes back, waking up connects at once', () => {
  const { all, Socket } = sockets(); let now = Date.parse('2026-12-28T15:00:00Z'); // a Monday, US market open
  const l = new Live({ key: () => 'k', onTick() {}, WebSocketImpl: Socket, now: () => now });
  l.set({ us: ['NVDA'] }); l.start();
  all[0].onopen(); all[0].say({ status: 403, message: 'Server error' });
  assert.equal(l.feeds.us.state, 'waiting'); assert.equal(all[0].closed, true, 'the refusal comes after the connection is open'); assert.match(l.status().error, /Key abgelehnt/);
  l.kick(); assert.equal(all.length, 2, 'a new connection without the long pause');
  all[1].onopen(); all[1].onclose(); assert.equal(l.feeds.us.state, 'waiting'); assert.match(l.status().error, /unterbrochen/);
  l.kick(); all[2].onopen(); now += 5 * 60e3; l.check();
  assert.equal(all.length, 4, 'a silent connection is replaced');
  now = Date.parse('2026-12-27T15:00:00Z'); l.kick(); all[4].onopen(); now += 5 * 60e3; l.check(); assert.equal(all.length, 5, 'silence on a Sunday is normal');
  now += 30 * 60e3; l.check(); assert.equal(all.length, 6); l.stop();
});

test('live: trading hours by market', () => {
  const at = (feed, t) => trading(feed, Date.parse(t));
  assert.deepEqual([at('us', '2026-12-28T14:31:00Z'), at('us', '2026-12-29T00:30:00Z'), at('us', '2026-12-28T00:30:00Z'), at('us', '2026-12-26T00:30:00Z'), at('us', '2026-12-27T15:00:00Z')], [true, true, false, true, false]);
  assert.deepEqual([at('eu', '2026-12-28T08:01:00Z'), at('eu', '2026-12-28T18:00:00Z'), at('forex', '2026-12-26T12:00:00Z'), at('forex', '2026-12-27T22:00:00Z'), at('crypto', '2026-12-26T12:00:00Z')], [true, false, false, true, true]);
});

// ------------------------------------------------------------------ Claude

/** A stand-in for the API: `play(body, response, helpers)` decides what happens. */
async function withServer(play, run) {
  const seen = [];
  const srv = http.createServer((q, r) => {
    let b = ''; q.on('data', (c) => { b += c; }); q.on('end', () => {
      const body = JSON.parse(b); seen.push(body);
      const ev = (o) => r.write(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`);
      const start = () => { r.writeHead(200, { 'content-type': 'text/event-stream' }); ev({ type: 'message_start', message: { usage: { input_tokens: 1000, output_tokens: 1 } } }); };
      const fail = (status, message) => { r.writeHead(status, { 'content-type': 'application/json' }); r.end(JSON.stringify({ type: 'error', error: { type: 'x', message } })); };
      const text = (t) => { ev({ type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } }); const raw = Buffer.from(`event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: t } })}\n\n`); for (let i = 0; i < raw.length; i += 5) r.write(raw.subarray(i, i + 5)); };
      const end = (stop = 'end_turn') => { ev({ type: 'message_delta', delta: { stop_reason: stop }, usage: { output_tokens: 500 } }); ev({ type: 'message_stop' }); r.end(); };
      play(body, r, { ev, start, fail, text, end, headers: q.headers });
    });
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${srv.address().port}/`;
  try { await run((o = {}) => C.stream({ apiKey: 'k', model: 'claude-opus-5-6', prompt: 'x', url, ...o }), seen); } finally { srv.closeAllConnections?.(); srv.close(); }
}
const schema = { type: 'object', properties: { a: { type: 'string' } }, required: ['a'] };

test('Claude stream: thinking, answer in pieces, cost', () => withServer((b, r, h) => {
  h.start(); h.ev({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } }); h.text('{"a":"Größe – „gut“"}'); h.end();
}, async (ask, seen) => {
  const phases = new Set();
  const r = await ask({ schema, effort: 'max', maxTokens: 9000, onProgress: (p) => phases.add(p.phase) });
  assert.deepEqual(r.json, { a: 'Größe – „gut“' }, 'umlauts survive being cut in the middle');
  assert.deepEqual([...phases], ['denkt', 'schreibt']);
  assert.ok(Math.abs(r.cost - (1000 * 4 + 500 * 20) / 1e6) < 1e-9);
  assert.equal(seen[0].output_config.effort, 'max'); assert.equal(seen[0].output_config.format.schema.additionalProperties, false); assert.equal(seen[0].max_tokens, 9000);
}));

test('Claude stream: what a model does not take is left out step by step', () => withServer((b, r, h) => {
  if (b.max_tokens > 8192) return h.fail(400, 'max_tokens: 64000 > 8192, which is the maximum allowed number of output tokens');
  if (b.output_config?.effort) return h.fail(400, 'output_config.effort: this model does not support effort');
  h.start(); h.text('ok'); h.end();
}, async (ask, seen) => {
  const r = await ask({ effort: 'max' });
  assert.equal(r.text, 'ok'); assert.equal(seen.length, 4);
  assert.deepEqual(seen.map((b) => [b.max_tokens, b.output_config?.effort]), [[64000, 'max'], [8192, 'max'], [8192, 'high'], [8192, undefined]]);
}));

test('Claude stream: a refused answer format goes out once more as plain text with the schema', () => withServer((b, r, h) => {
  if (b.output_config?.format) return h.fail(400, 'output_config.format.schema: Schema is too complex.');
  h.start(); h.text('Hier ist das Ergebnis:\n```json\n{"a":"x"}\n```'); h.end();
}, async (ask, seen) => {
  const r = await ask({ schema, effort: 'high' });
  assert.deepEqual(r.json, { a: 'x' }); assert.equal(seen.length, 2); assert.equal(seen[1].output_config.effort, 'high'); assert.match(seen[1].messages[0].content, /JSON-Objekt nach diesem Schema/);
}));

test('Claude: a key for a whole organization names its workspace, everyone else sends nothing extra', async () => {
  const NOTE = 'This API key is not scoped to a workspace, so this request must include the anthropic-workspace-id header with the ID of the workspace to use. Add the header, or use an API key that is scoped to a workspace.';
  const play = (b, r, h) => { const w = h.headers['anthropic-workspace-id']; if (!w) return h.fail(400, NOTE); if (w !== 'wrkspc_gut') return h.fail(404, `Workspace ${w} not found.`); h.start(); h.text('ok'); return h.end(); };
  await withServer(play, async (ask, seen) => {
    await assert.rejects(ask({ schema }), /ganze Organisation.*Workspace-ID/); assert.equal(seen.length, 1, 'no second try with the same key');
    await assert.rejects(ask({ workspace: 'wrkspc_falsch' }), /passt nicht/);
    assert.equal((await ask({ workspace: 'wrkspc_gut' })).text, 'ok');
  });
  const orig = globalThis.fetch, sent = [];
  globalThis.fetch = async (u, o) => { sent.push(o.headers); return new Response(JSON.stringify(o.headers['anthropic-workspace-id'] ? { content: [{ type: 'text', text: '{"a":"x"}' }] } : { error: { type: 'invalid_request_error', message: NOTE } }), { status: o.headers['anthropic-workspace-id'] ? 200 : 400 }); };
  try {
    await assert.rejects(C.completeJson({ apiKey: 'k', prompt: 'x', schema }), /ganze Organisation/); assert.equal(sent.length, 1);
    assert.deepEqual(await C.completeJson({ apiKey: 'k', workspace: 'wrkspc_gut', prompt: 'x', schema }), { a: 'x' });
  } finally { globalThis.fetch = orig; }
});

test('Claude stream: errors in plain words, cancelling, silence, broken answers', async () => {
  const one = (play, o, check) => withServer(play, async (ask) => { await assert.rejects(ask(o), check); });
  await one((b, r, h) => h.fail(401, 'invalid x-api-key'), {}, /abgelehnt/);
  await one((b, r, h) => h.fail(400, 'Your credit balance is too low to access the API'), {}, /Guthaben/);
  await one((b, r, h) => { h.start(); h.ev({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }); r.end(); }, {}, /überlastet/);
  await one((b, r, h) => { h.start(); h.text('{"a":'); setTimeout(() => r.destroy(), 60); }, { schema }, /abgerissen/);
  await one((b, r, h) => { h.start(); h.text('{"a":"x'); h.end('max_tokens'); }, { schema }, (e) => /abgeschnitten/.test(e.message) && e.cost > 0);
  await one((b, r, h) => { h.start(); h.text('kein JSON'); h.end(); }, { schema }, (e) => e.retry === true);
  await one((b, r, h) => { h.start(); }, { silence: 150 }, /zu lange/);
  const ac = new AbortController(); setTimeout(() => ac.abort(), 80);
  await one((b, r, h) => { h.start(); }, { signal: ac.signal }, (e) => e.cancelled === true);
});

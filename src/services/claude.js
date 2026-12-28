'use strict';
/**
 * Optional: Claude via the Anthropic API, with the user's own API key.
 * Short jobs (radar, calendar notes) get one answer, long analyses run as a stream with progress.
 * Share counts and amounts are never sent; docs/datenquellen.md lists what is.
 */
const { request } = require('./http');

const API = 'https://api.anthropic.com/v1/messages';

const MODELS = [
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (schnell, günstig)' },
  { id: 'claude-sonnet-5-6', label: 'Claude Sonnet 5.6 (genauer)' },
  { id: 'claude-opus-5-6', label: 'Claude Opus 5.6 (am gründlichsten, teurer)' },
];
/** Models offered by earlier versions of Depotwatch -> their successor. */
const SUCCESSOR = { 'claude-sonnet-5-5': 'claude-sonnet-5-6' };
const modelId = (m) => SUCCESSOR[m] || m || MODELS[0].id;

/** A key for a whole organization has to name the workspace it runs in; a key for one workspace does not. */
const headersOf = (apiKey, workspace) => ({ 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', ...(workspace ? { 'anthropic-workspace-id': workspace } : {}) });

/** What went wrong, in words that say what to do. */
const friendly = (status, msg = '') => {
  if (/not scoped to a workspace/i.test(msg)) return 'Dein Claude-Key gilt für die ganze Organisation. Trag in den Einstellungen die Workspace-ID ein oder erstell einen Key für einen Workspace.';
  if (/workspace/i.test(msg) && (status === 400 || status === 404)) return 'Die Workspace-ID passt nicht zu deinem Claude-Key. Prüf sie in den Einstellungen.';
  if (status === 401) return 'Der Claude-Key wurde abgelehnt oder ist abgelaufen. Prüf ihn in den Einstellungen.';
  if (status === 402 || /credit balance|billing/i.test(msg)) return 'Dein Guthaben bei Anthropic reicht nicht. Lade es in der Claude Console auf.';
  if (status === 403) return 'Dein Claude-Key hat für dieses Modell keine Freigabe.';
  if (status === 413) return 'Die Anfrage ist zu groß.';
  if (status === 429) return 'Das Limit deines Claude-Keys ist erreicht. Versuch es in ein paar Minuten noch einmal.';
  if (status === 529 || status >= 500) return 'Claude ist gerade überlastet. Versuch es in ein paar Minuten noch einmal.';
  return `Claude-API: ${msg || 'HTTP ' + status}`;
};

async function call({ apiKey, workspace }, body) {
  if (!apiKey) throw new Error('Kein API-Key hinterlegt');
  let r;
  try {
    r = await request(API, { method: 'POST', timeout: 120000, retries: 2, headers: headersOf(apiKey, workspace), body: JSON.stringify(body) });
  } catch (e) {
    if (e.status) throw Object.assign(new Error(friendly(e.status)), { status: e.status });
    if (e.status === 0) throw e; // no answer in time
    throw new Error('Claude ist nicht erreichbar. Prüfe die Internetverbindung.', { cause: e });
  }
  let j = null;
  try { j = JSON.parse(r.data); } catch { /* handled below */ }
  if (!r.ok) {
    const detail = j?.error?.message || '';
    throw Object.assign(new Error(friendly(r.status, detail)), { status: r.status, detail });
  }
  if (!j) throw new Error('Claude-API: unlesbare Antwort');
  return j;
}

/** Free text answer. */
async function complete({ apiKey, workspace, model, prompt, maxTokens = 4000 }) {
  const j = await call({ apiKey, workspace }, { model: modelId(model), max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] });
  return (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
}

/** Structured outputs want every object closed: no keys beyond the listed ones. */
function strict(schema) {
  if (Array.isArray(schema)) return schema.map(strict);
  if (!schema || typeof schema !== 'object') return schema;
  const out = Object.fromEntries(Object.entries(schema).map(([k, v]) => [k, k === 'enum' || k === 'required' ? v : strict(v)]));
  if (out.type === 'object') out.additionalProperties = false;
  return out;
}

/**
 * Structured answer following `schema`: the API itself keeps Claude to the format
 * (structured outputs). Forcing a tool instead is refused by the Sonnet and Opus models.
 * If the format is refused, the same question goes out once more as plain text with the schema.
 * @returns {Promise<object|string>} the parsed object, or the text if it could not be parsed
 */
async function completeJson({ apiKey, workspace, model, prompt, schema, maxTokens = 8000 }) {
  const body = { model: modelId(model), max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] };
  let j;
  try {
    j = await call({ apiKey, workspace }, { ...body, output_config: { format: { type: 'json_schema', schema: strict(schema) } } });
  } catch (e) {
    if (e.status !== 400 || /workspace|credit|billing/i.test(e.detail)) throw e;
    j = await call({ apiKey, workspace }, { ...body, messages: [{ role: 'user', content: `${prompt}\n\nAntworte ausschließlich mit einem JSON-Objekt nach diesem Schema, ohne Text davor oder danach:\n${JSON.stringify(schema)}` }] });
  }
  return readAnswer(j);
}

function readAnswer(j) {
  if (j?.stop_reason === 'refusal') throw new Error('Claude hat die Anfrage abgelehnt');
  const text = (j?.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim();
  if (text) {
    try { const o = JSON.parse(text); if (o && typeof o === 'object') return o; } catch { /* the caller reads what is usable */ }
  }
  if (j?.stop_reason === 'max_tokens' && !/\}/.test(text)) throw new Error('Antwort von Claude war zu lang und wurde abgeschnitten');
  if (text) return text;
  throw new Error('Claude hat keine auswertbare Antwort geliefert');
}

// ------------------------------------------------------------------ long analyses

/** Dollars per million tokens (input, output), December 2026: platform.claude.com/docs/en/about-claude/pricing */
const PRICES = { 'claude-opus-5-6': [4, 20], 'claude-sonnet-5-6': [2, 10], 'claude-haiku-5-5': [0.1, 0.5] };
function costOf(model, usage) {
  const p = PRICES[modelId(model)];
  if (!p || !usage) return undefined;
  const input = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0);
  const k = modelId(model) === 'claude-haiku-5-5' && input > 1e5 ? 5 : 1; // long prompts cost more with Haiku
  return ((input * p[0] + (usage.output_tokens || 0) * p[1]) * k) / 1e6;
}

/** Server-sent events: calls `on(event)` for every data line of the stream. */
function sseReader(on) {
  let buf = '';
  return (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i).replace(/^\r?\n\r?\n/, '');
      const data = block.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
      if (!data) continue;
      let j; try { j = JSON.parse(data); } catch { continue; }
      on(j);
    }
  };
}

/**
 * One long answer as a stream.
 * @param {object} o
 * @param {string} o.effort   low | medium | high | xhigh | max: how long Claude thinks
 * @param {object} [o.schema]  JSON schema of the answer; without it the answer is plain text
 * @param {(p:{phase:'denkt'|'schreibt', chars:number, text:string}) => void} [o.onProgress]
 * @param {AbortSignal} [o.signal]
 * @param {number} [o.silence]  stop after this many ms without any event
 * @returns {Promise<{text:string, json:object|null, usage:object, cost:number|undefined, model:string, stop:string}>}
 */
async function stream({ apiKey, workspace, model, prompt, system, schema, effort = 'high', maxTokens = 64000, onProgress, signal, silence = 180e3, url = API }) {
  if (!apiKey) throw new Error('Kein API-Key hinterlegt');
  const id = modelId(model);
  const body = {
    model: id, max_tokens: maxTokens, stream: true, messages: [{ role: 'user', content: prompt }], ...(system ? { system } : {}),
    output_config: { effort, ...(schema ? { format: { type: 'json_schema', schema: strict(schema) } } : {}) },
  };
  /** What a model refuses with "400" is changed step by step: a too long answer, the thinking depth, the format. */
  const soften = (msg) => {
    const max = /max_tokens[^0-9]*\d+\s*>\s*(\d+)/.exec(msg);
    if (max && Number(max[1]) >= 4000 && Number(max[1]) < body.max_tokens) { body.max_tokens = Number(max[1]); return true; }
    const o = body.output_config || {};
    if (/effort/i.test(msg) && o.effort) { if (['xhigh', 'max'].includes(o.effort)) o.effort = 'high'; else delete o.effort; } else if (/schema|format|grammar/i.test(msg) && o.format) {
      delete o.format;
      body.messages = [{ role: 'user', content: `${prompt}\n\nAntworte ausschließlich mit einem JSON-Objekt nach diesem Schema, ohne Text davor oder danach:\n${JSON.stringify(schema)}` }];
    } else return false;
    if (!Object.keys(o).length) delete body.output_config;
    return true;
  };
  const ctrl = new AbortController();
  const cancel = () => ctrl.abort(new Error('abgebrochen'));
  if (signal?.aborted) cancel(); else signal?.addEventListener('abort', cancel, { once: true });
  let timer;
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => ctrl.abort(new Error('still')), silence); };
  const usage = {};
  let text = '', stop = '', phase = 'denkt', failure = null, started = false;
  try {
    alive();
    let res;
    for (let attempt = 0; ; attempt++) {
      res = await fetch(url, { method: 'POST', signal: ctrl.signal, headers: headersOf(apiKey, workspace), body: JSON.stringify(body) });
      if (res.ok) break;
      const t = await res.text();
      let msg = ''; try { msg = JSON.parse(t)?.error?.message || ''; } catch { /* no JSON */ }
      if (res.status === 400 && attempt < 4 && soften(msg)) continue;
      throw Object.assign(new Error(friendly(res.status, msg)), { status: res.status, detail: msg });
    }
    const read = sseReader((e) => {
      if (e.type === 'message_start') { started = true; Object.assign(usage, e.message?.usage || {}); } else if (e.type === 'content_block_start') {
        // the answer is the last text block; anything written before it is a preamble
        if (e.content_block?.type === 'text') { text = e.content_block.text || ''; phase = 'schreibt'; } else if (e.content_block?.type === 'thinking') phase = 'denkt';
      } else if (e.type === 'content_block_delta') { if (e.delta?.type === 'text_delta') text += e.delta.text || ''; } else if (e.type === 'message_delta') {
        stop = e.delta?.stop_reason || stop;
        Object.assign(usage, e.usage || {});
      } else if (e.type === 'error') failure = Object.assign(new Error(friendly(e.error?.type === 'overloaded_error' ? 529 : e.error?.type === 'rate_limit_error' ? 429 : 0, e.error?.message)), { status: e.error?.type === 'overloaded_error' ? 529 : 0 });
      onProgress?.({ phase, chars: text.length, text });
    });
    const dec = new TextDecoder();
    for await (const chunk of res.body) { alive(); read(dec.decode(chunk, { stream: true })); if (failure) throw failure; }
    read('\n\n');
    if (failure) throw failure;
  } catch (e) {
    if (ctrl.signal.aborted) {
      const quiet = ctrl.signal.reason?.message === 'still';
      throw Object.assign(new Error(quiet ? 'Claude hat zu lange nicht geantwortet. Versuch es noch einmal.' : 'Abgebrochen'), { cancelled: !quiet, usage, cost: costOf(id, usage) });
    }
    if (e.status !== undefined) throw e;
    throw Object.assign(new Error(started ? 'Die Verbindung zu Claude ist abgerissen. Versuch es noch einmal.' : 'Claude ist nicht erreichbar. Prüfe die Internetverbindung.'), { cause: e });
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', cancel); }
  const done = { text: text.trim(), json: null, usage, cost: costOf(id, usage), model: id, stop };
  const bad = (msg, extra) => Object.assign(new Error(msg), { usage, cost: done.cost, ...extra });
  if (stop === 'refusal') throw bad('Claude hat die Anfrage abgelehnt.');
  if (stop === 'schema_enforcement_failed') throw bad('Claude hat das Format der Antwort nicht getroffen.', { retry: true });
  if (stop === 'max_tokens' || stop === 'model_context_window_exceeded') throw bad('Die Antwort wurde zu lang und ist abgeschnitten. Wähl eine geringere Denktiefe.');
  if (!done.text) throw bad('Claude hat keine Antwort geliefert.');
  if (schema) {
    const from = done.text.indexOf('{'), to = done.text.lastIndexOf('}');
    for (const t of [done.text, from >= 0 ? done.text.slice(from, to + 1) : '']) { try { const j = JSON.parse(t); if (j && typeof j === 'object') { done.json = j; break; } } catch { /* next try */ } }
    if (!done.json) throw bad('Claude hat eine unlesbare Antwort geliefert.', { retry: true });
  }
  return done;
}

module.exports = { complete, completeJson, stream, sseReader, costOf, PRICES, readAnswer, strict, modelId, MODELS };

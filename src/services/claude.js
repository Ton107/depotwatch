'use strict';
/**
 * Optional: Claude via the Anthropic API, with the user's own API key.
 * Used only to tag news headlines and to write short calendar notes.
 * Only headlines, instrument names and calendar entries are sent — never holdings sizes,
 * amounts or personal data.
 */
const { request } = require('./http');

const MODELS = [
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (schnell, günstig)' },
  { id: 'claude-sonnet-5-6', label: 'Claude Sonnet 5.6 (genauer)' },
  { id: 'claude-opus-5-6', label: 'Claude Opus 5.6 (am gründlichsten, teurer)' },
];
/** Models offered by earlier versions of Depotwatch -> their successor. */
const SUCCESSOR = { 'claude-sonnet-5-5': 'claude-sonnet-5-6' };
const modelId = (m) => SUCCESSOR[m] || m || MODELS[0].id;

async function call(apiKey, body) {
  if (!apiKey) throw new Error('Kein API-Key hinterlegt');
  let r;
  try {
    r = await request('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      timeout: 120000,
      retries: 2,
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
    });
  } catch (e) {
    if (e.status === 429) throw new Error('Das API-Limit ist erreicht. Später erneut versuchen.');
    if (e.status === 529 || e.status >= 500) throw new Error('Claude ist gerade überlastet. Später erneut versuchen.');
    throw e;
  }
  let j = null;
  try { j = JSON.parse(r.data); } catch { /* handled below */ }
  if (!r.ok) {
    const msg = j?.error?.message || `HTTP ${r.status}`;
    if (r.status === 401) throw new Error('Der API-Key wurde abgelehnt. Prüfe ihn in den Einstellungen.');
    throw Object.assign(new Error('Claude-API: ' + msg), { status: r.status });
  }
  if (!j) throw new Error('Claude-API: unlesbare Antwort');
  return j;
}

/** Free text answer. */
async function complete({ apiKey, model, prompt, maxTokens = 4000 }) {
  const j = await call(apiKey, { model: modelId(model), max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] });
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
async function completeJson({ apiKey, model, prompt, schema, maxTokens = 8000 }) {
  const body = { model: modelId(model), max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] };
  let j;
  try {
    j = await call(apiKey, { ...body, output_config: { format: { type: 'json_schema', schema: strict(schema) } } });
  } catch (e) {
    if (e.status !== 400) throw e;
    j = await call(apiKey, { ...body, messages: [{ role: 'user', content: `${prompt}\n\nAntworte ausschließlich mit einem JSON-Objekt nach diesem Schema, ohne Text davor oder danach:\n${JSON.stringify(schema)}` }] });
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

module.exports = { complete, completeJson, readAnswer, strict, modelId, MODELS };

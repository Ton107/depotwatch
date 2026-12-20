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
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (genauer)' },
];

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
    throw new Error('Claude-API: ' + msg);
  }
  if (!j) throw new Error('Claude-API: unlesbare Antwort');
  return j;
}

/** Free text answer. */
async function complete({ apiKey, model, prompt, maxTokens = 4000 }) {
  const j = await call(apiKey, { model: model || MODELS[0].id, max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] });
  return (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
}

/**
 * Structured answer. Claude has to answer through a tool whose input follows `schema`,
 * so the API hands back parsed JSON instead of text that might be malformed.
 */
async function completeJson({ apiKey, model, prompt, schema, maxTokens = 4000 }) {
  const j = await call(apiKey, {
    model: model || MODELS[0].id,
    max_tokens: maxTokens,
    tools: [{ name: 'antwort', description: 'Gibt das Ergebnis in der verlangten Struktur zurück.', input_schema: schema }],
    tool_choice: { type: 'tool', name: 'antwort' },
    messages: [{ role: 'user', content: prompt }],
  });
  return readToolAnswer(j);
}

function readToolAnswer(j) {
  if (j?.stop_reason === 'max_tokens') throw new Error('Antwort von Claude war zu lang und wurde abgeschnitten');
  const use = (j?.content || []).find((c) => c.type === 'tool_use');
  if (use && use.input && typeof use.input === 'object') return use.input;
  const text = (j?.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
  if (text) return text; // caller parses it tolerantly
  throw new Error('Claude hat keine auswertbare Antwort geliefert');
}

module.exports = { complete, completeJson, readToolAnswer, MODELS };

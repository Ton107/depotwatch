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

async function complete({ apiKey, model, prompt, maxTokens = 4000 }) {
  if (!apiKey) throw new Error('Kein API-Key hinterlegt');
  const r = await request('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    timeout: 90000,
    retries: 1,
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({ model: model || MODELS[0].id, max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] }),
  });
  let j = null;
  try { j = JSON.parse(r.data); } catch { /* handled below */ }
  if (!r.ok) {
    const msg = j?.error?.message || `HTTP ${r.status}`;
    if (r.status === 401) throw new Error('Der API-Key wurde abgelehnt. Prüfe ihn in den Einstellungen.');
    if (r.status === 429) throw new Error('Das API-Limit ist erreicht. Später erneut versuchen.');
    throw new Error('Claude-API: ' + msg);
  }
  return (j?.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
}

module.exports = { complete, MODELS };

'use strict';
/**
 * Company logos via the public favicon service of Google (from the company's own website).
 * Returned as data URLs so the renderer never loads remote images.
 */
const { request } = require('./http');

const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;

async function logo(domain) {
  const d = String(domain || '').toLowerCase().trim();
  if (!DOMAIN.test(d)) return '';
  const r = await request(`https://www.google.com/s2/favicons?domain=${d}&sz=128`, { as: 'buffer', timeout: 10000, retries: 0 });
  if (!r.ok || !r.data || r.data.length < 120 || r.data.length > 200000) return '';
  const type = (r.headers.get('content-type') || 'image/png').split(';')[0];
  if (!/^image\/(png|x-icon|vnd\.microsoft\.icon|jpeg|gif|webp)$/.test(type)) return '';
  return `data:${type};base64,${r.data.toString('base64')}`;
}

module.exports = { logo, DOMAIN };

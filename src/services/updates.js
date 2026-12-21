'use strict';
/** The latest published release on GitHub (public API, no account needed). */
const { getJson } = require('./http');

async function latestRelease(repo) {
  const j = await getJson(`https://api.github.com/repos/${repo}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, timeout: 12000 });
  if (!j || !j.tag_name) throw new Error('Keine Veröffentlichung gefunden');
  return {
    tag: String(j.tag_name), name: String(j.name || ''), url: String(j.html_url || ''), notes: String(j.body || '').slice(0, 8000),
    publishedAt: j.published_at || '',
    assets: (Array.isArray(j.assets) ? j.assets : []).map((a) => ({ name: String(a.name || ''), url: String(a.browser_download_url || ''), size: Number(a.size) || 0 })),
  };
}

module.exports = { latestRelease };

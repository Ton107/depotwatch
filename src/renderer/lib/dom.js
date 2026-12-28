/**
 * Minimal DOM helpers. Text is always set as text (never parsed as HTML), so data from
 * imports, news feeds or market data cannot inject markup.
 */
export function h(tag, attrs, ...kids) {
  const el = tag.startsWith('svg:') ? document.createElementNS('http://www.w3.org/2000/svg', tag.slice(4)) : document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v === null || v === undefined) continue;
      if (k === 'class') el.setAttribute('class', v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value' && 'value' in el && !tag.startsWith('svg:')) el.value = v;
      else if (k === 'checked' || k === 'selected' || k === 'disabled' || k === 'open' || k === 'hidden') el[k] = Boolean(v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, kids);
  return el;
}

/** Numbers stay on one line with their unit: "4,7 %", "163,7 Mrd. $". */
export const nb = (text) => String(text).replace(/(\d) (?=(%|€|\$|£|CHF|Mrd|Mio|Bio|Punkte|Pkt|Stück|US-Cent|Uhr|Min|Std|Tage|Jahre?\b|von \d))/g, '$1\u00a0').replace(/(Mrd\.|Mio\.|Bio\.) (?=[€$£])/g, '$1\u00a0');

function append(el, kids) {
  for (const k of kids) {
    if (k === null || k === undefined || k === false || k === true) continue;
    if (Array.isArray(k)) append(el, k);
    else el.append(k instanceof Node ? k : nb(k));
  }
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function clear(el) { while (el.firstChild) el.firstChild.remove(); return el; }

/** Appends children like h() does: arrays are flattened, null/false are skipped. */
export function add(el, ...kids) { append(el, kids); return el; }

/** Replaces all children (see add). */
export function fill(el, ...kids) { return add(clear(el), ...kids); }

/** Only http(s) links leave the app; everything else becomes plain text. */
export function safeUrl(u) {
  return typeof u === 'string' && /^https?:\/\//i.test(u) ? u : null;
}

export function link(url, text, attrs = {}) {
  const u = safeUrl(url);
  return u ? h('a', { href: u, target: '_blank', rel: 'noopener noreferrer', ...attrs }, text) : h('span', null, text);
}

/** SVG icons used in the navigation (stroke only, 24×24). */
const ICONS = {
  overview: 'M3 13h4v8H3zM10 9h4v12h-4zM17 4h4v17h-4z',
  radar: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M12 12m-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0M12 12l6-6',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  watchlist: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
  analysis: 'M12 3v9h9M12 3a9 9 0 1 0 9 9',
  taxes: 'M7 3h10l3 3v15H4V3zM8 9h8M8 13h8M8 17h5',
  journal: 'M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zM9 8h6M9 12h6',
  data: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  refresh: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
  allocation: 'M12 3a9 9 0 1 0 9 9h-9zM15 2.6A9 9 0 0 1 21.4 9H15z',
  week: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8.5 15.5l2.5 2.5 4.5-5',
  report: 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7',
  search: 'M11 11m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0M20 20l-4-4',
  check: 'M4 12.5l5 5L20 6.5',
  plan: 'M4 20h16M6 17v-3M10 17v-6M14 17V8M18 17V5',
  devil: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM6 6L4 2.5M18 6l2-3.5M9 12h.01M15 12h.01M9.5 16c1.5 1 3.5 1 5 0',
  setup: 'M4 20l10-10M14 10l2-2M17 3v3M20 6h-3M19 11v2M20 12h-2M10 3v2M11 4H9',
  back: 'M15 18l-6-6 6-6',
  companies: 'M4 20V9l5-3v14M9 20V4l6 3v13M15 20v-9l5 2v7M2 20h20',
  ideas: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.8 10.6c.7.6 1 1.3 1 2.1V16h5.6v-.3c0-.8.3-1.5 1-2.1A6 6 0 0 0 12 3z',
  macro: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9s1.2-6.4 3.7-9z',
  claude: 'M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9',
};
export function icon(name) {
  const svg = h('svg:svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  svg.append(h('svg:path', { d: ICONS[name] || '' }));
  return svg;
}

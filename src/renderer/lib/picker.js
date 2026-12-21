import { h, clear } from './dom.js';
import { logo } from './ui.js';

const CLASS = { STOCK: 'Aktie', FUND: 'ETF/Fonds', CRYPTO: 'Krypto', BOND: 'Anleihe', DERIVATIVE: 'Derivat' };

/**
 * Search field with a suggestion list: own positions and watchlist, the built-in list and,
 * after a short pause, the online search. Arrow keys, Enter and Escape work as expected.
 *
 * @param {object} o
 * @param {object} o.ctx
 * @param {string} [o.value]        text shown in the field
 * @param {string} [o.placeholder]
 * @param {(text: string) => void} [o.onInput]   every keystroke (for free text)
 * @param {(item: object) => void} o.onPick
 */
export function securityPicker({ ctx, value = '', placeholder = 'Name, ISIN, WKN oder Ticker', label = 'Wertpapier suchen', onInput, onPick }) {
  let items = [];
  let active = -1;
  let seq = 0;
  let timer = 0;
  const list = h('div', { class: 'picker-list', role: 'listbox', hidden: true });
  const input = h('input', {
    type: 'search', value, placeholder, 'aria-label': label, autocomplete: 'off', spellcheck: 'false',
    role: 'combobox', 'aria-expanded': 'false', 'aria-autocomplete': 'list',
  });
  const wrap = h('div', { class: 'picker' }, input, list);

  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; };
  const pick = (it) => { close(); input.value = it.name; onInput?.(it.name); onPick(it); };
  const mark = () => [...list.querySelectorAll('.picker-item')].forEach((el, i) => {
    el.classList.toggle('on', i === active);
    if (i === active) el.scrollIntoView({ block: 'nearest' });
  });

  const draw = (loading) => {
    clear(list);
    if (!items.length) {
      list.append(h('div', { class: 'picker-empty' }, loading ? 'Suche …' : 'Nichts gefunden. Du kannst die ISIN oder das Kurssymbol auch direkt eintragen.'));
    }
    items.forEach((it, i) => {
      const meta = [it.isin, it.wkn && `WKN ${it.wkn}`, it.symbol, it.exchange, CLASS[it.assetClass]].filter(Boolean).join(' · ');
      list.append(h('button', {
        type: 'button', class: 'picker-item', role: 'option', tabindex: -1,
        onmousedown: (e) => e.preventDefault(), // keep the focus in the field until the click
        onclick: () => pick(it),
      },
      logo(it),
      h('span', { class: 'picker-text' }, h('b', null, it.name), h('span', { class: 'sub' }, meta)),
      h('span', { class: 'picker-src' + (it.source === 'Im Depot' ? ' own' : '') }, it.source)));
    });
    if (loading && items.length) list.append(h('div', { class: 'picker-empty' }, 'Suche online weiter …'));
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    mark();
  };

  const run = async (q) => {
    const my = ++seq;
    clearTimeout(timer);
    if (q.trim().length < 2) { items = []; close(); return; }
    try {
      const local = await ctx.api.suggestSecurities(q, { online: false });
      if (my !== seq) return;
      items = local || [];
      active = items.length ? 0 : -1;
      draw(true);
    } catch { /* online below */ }
    timer = setTimeout(async () => {
      try {
        const all = await ctx.api.suggestSecurities(q, { online: true });
        if (my !== seq) return;
        items = all || [];
        if (active >= items.length) active = items.length - 1;
        if (active < 0 && items.length) active = 0;
      } catch { /* keep the local results */ }
      if (my === seq && document.activeElement === input) draw(false);
    }, 380);
  };

  input.addEventListener('input', (e) => { onInput?.(e.target.value); run(e.target.value); });
  input.addEventListener('focus', () => { if (input.value.trim().length >= 2 && !items.length) run(input.value); else if (items.length) draw(false); });
  input.addEventListener('blur', () => setTimeout(close, 120));
  input.addEventListener('keydown', (e) => {
    if (list.hidden && e.key === 'ArrowDown') { run(input.value); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(items.length - 1, active + 1); mark(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); mark(); }
    else if (e.key === 'Enter' && !list.hidden && items[active]) { e.preventDefault(); pick(items[active]); }
    else if (e.key === 'Escape') { close(); }
  });
  return wrap;
}

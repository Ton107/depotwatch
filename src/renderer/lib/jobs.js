import { h, clear } from './dom.js';
import { spinner, attempt } from './ui.js';
import { api } from './api.js';

/**
 * Long Claude jobs in the window: one per id, with progress, cancel and the answer for whoever is
 * looking at that moment. The work itself runs in the main process and goes on when the page changes.
 */
const jobs = new Map();
const clean = (e) => String(e?.message || e).replace(/^Error invoking remote method 'api': (Error: )?/, '');

export const jobOf = (id) => jobs.get(id);
export const running = (id) => Boolean(jobs.get(id)?.running);

/** Starts a job, or joins the running one. `done(result)` is called once. */
export function start(id, work, done) {
  const old = jobs.get(id);
  if (old?.running) return old;
  const j = { id, running: true, phase: 'startet', seconds: 0, chars: 0, error: '', cost: undefined, els: new Set() };
  jobs.set(id, j);
  const poll = setInterval(async () => {
    const list = await api.claudeJobs().catch(() => []);
    const me = list.find((x) => x.id === id && x.state === 'running');
    if (me && j.running) { Object.assign(j, { phase: me.phase, seconds: me.seconds, chars: me.chars }); paint(j); }
  }, 700);
  const end = async (patch) => {
    clearInterval(poll);
    Object.assign(j, { running: false }, patch);
    if (j.error) { const me = (await api.claudeJobs().catch(() => [])).find((x) => x.id === id); if (me) { j.cost = me.cost; if (me.state === 'cancelled') j.error = ''; } }
  };
  work().then(async (r) => { await end({ result: r }); done?.(r); }, async (e) => { await end({ error: clean(e) }); done?.(null, j.error); }).finally(() => paint(j));
  paint(j);
  return j;
}

function paint(j) {
  for (const el of [...j.els]) {
    if (!el.isConnected && !j.running) { j.els.delete(el); continue; }
    fillLine(el, j);
  }
}

function fillLine(el, j) {
  clear(el);
  if (j.running) {
    const min = Math.floor(j.seconds / 60), sec = String(j.seconds % 60).padStart(2, '0');
    el.className = 'job on';
    el.append(spinner(), h('span', { class: 'job-t' }, h('b', null, 'Claude '), j.phase), h('span', { class: 'mute num' }, `${min}:${sec}`),
      h('button', { class: 'link small', type: 'button', onclick: () => attempt(() => api.claudeCancel(j.id)) }, 'Abbrechen'));
  } else if (j.error) {
    el.className = 'job bad';
    el.append(h('span', { class: 'job-t' }, j.error, j.cost ? ` (Kosten bis dahin: ${costText(j.cost)})` : ''));
  } else el.className = 'job';
}

/** A line that shows the progress of a job while it runs, and its error afterwards. */
export function jobLine(id) {
  const el = h('div', { class: 'job', role: 'status', 'aria-live': 'polite' });
  const j = jobs.get(id);
  if (j) { j.els.add(el); fillLine(el, j); }
  return el;
}
export const forget = (id) => { if (!jobs.get(id)?.running) jobs.delete(id); };

export const costText = (c) => (typeof c === 'number' ? (c < 0.01 ? 'unter 1 Cent' : `${(c * 100).toLocaleString('de-DE', { maximumFractionDigits: c < 0.1 ? 1 : 0 })} US-Cent`) : '');

/** Text with the numbers marked that are not in the data Claude was given. */
export function marked(text, marks) {
  if (!marks?.length) return text;
  const out = [];
  let at = 0;
  for (const [a, b] of [...marks].sort((x, y) => x[0] - y[0])) {
    if (a < at || b > text.length) continue;
    out.push(text.slice(at, a), h('mark', { class: 'unsure', title: 'Diese Zahl steht so nicht in den Daten, die Claude bekommen hat. Prüf sie, bevor du dich darauf verlässt.' }, text.slice(a, b)));
    at = b;
  }
  out.push(text.slice(at));
  return out;
}

/** What the number check of an answer found, in one line. */
export function auditLine(a) {
  if (!a?.total) return null;
  const text = a.open ? `${a.open} von ${a.total} ${a.total === 1 ? 'Zahl' : 'Zahlen'} im Text ${a.open === 1 ? 'steht' : 'stehen'} so nicht in den Daten und ${a.open === 1 ? 'ist' : 'sind'} unterstrichen.`
    : a.total === 1 ? 'Geprüft: Die einzige Zahl im Text stammt aus den Daten.' : `Geprüft: Alle ${a.total} Zahlen im Text stammen aus den Daten.`;
  return h('p', { class: 'an-audit small ' + (a.open ? 'warn-t' : 'mute') }, text);
}

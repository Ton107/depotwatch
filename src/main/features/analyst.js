'use strict';
/**
 * Engine methods for the long Claude jobs: analysis of a company, questions about its figures,
 * wording of a journal entry, comparison, check of the whole depot and macro briefing.
 * Every job runs in the background with progress, can be cancelled, shows its cost, and its
 * numbers are checked against the data Claude was given. Mixed into Engine.prototype.
 */
const A = require('../../core/analyst');
const Q = require('../../core/quality');
const V = require('../../core/verify');
const cal = require('../../core/calendar');
const { modelId, MODELS, costOf } = require('../../services/claude');

/** How long Claude thinks; tokens for thinking count towards the limit. */
const DEPTHS = {
  schnell: { label: 'Schnell', effort: 'medium', maxTokens: 32000 },
  gruendlich: { label: 'Gründlich', effort: 'high', maxTokens: 64000 },
  maximal: { label: 'Maximal', effort: 'max', maxTokens: 120000 },
};
const KEEP = 12;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const de = (day) => String(day || '').slice(0, 10).split('-').reverse().join('.');

module.exports = {
  // ------------------------------------------------------------------ jobs
  /** Key and, for a key of a whole organization, the workspace: goes along with every request to Claude. */
  claudeAuth() { const w = String(this.settings.claude?.workspace || ''); return { apiKey: this.secrets.getApiKey(), workspace: /^[\w-]{6,80}$/.test(w) ? w : '' }; },
  deepModel() { return modelId(this.settings.claude?.deepModel || 'claude-opus-5-6'); },
  depthOf(d) { return DEPTHS[d] ? d : DEPTHS[this.settings.claude?.depth] ? this.settings.claude.depth : 'gruendlich'; },

  /**
   * Runs one job; a second start of the same job returns the running one.
   * @param {string} id     e.g. "analyse|US67066G1040"
   * @param {object} info   { title, view, key } for the notification
   * @param {(tell, signal) => Promise<any>} work
   */
  runJob(id, info, work) {
    this._jobs ||= new Map();
    const old = this._jobs.get(id);
    if (old?.state === 'running') return old.promise;
    const ctrl = new AbortController();
    const job = { id, ...info, state: 'running', startedAt: Date.now(), phase: 'sammelt Daten', chars: 0, ctrl };
    const tell = (p) => { Object.assign(job, p); };
    job.promise = (async () => {
      try {
        const r = await work(tell, ctrl.signal);
        Object.assign(job, { state: 'done', endedAt: Date.now() });
        this.health.claude = { ok: true, at: Date.now(), msg: info.title };
        if (info.notify !== false && Date.now() - job.startedAt > 20e3) this.notify('Claude ist fertig', info.title, { view: info.view || 'companies', key: info.key });
        return r;
      } catch (e) {
        Object.assign(job, { state: e.cancelled ? 'cancelled' : 'error', endedAt: Date.now(), error: String(e.message || e), cost: e.cost ?? job.cost });
        if (!e.cancelled) this.health.claude = { ok: false, at: Date.now(), msg: job.error };
        throw e;
      } finally { delete job.ctrl; this.changed(); }
    })();
    job.promise.catch(() => {});
    this._jobs.set(id, job);
    if (this._jobs.size > 30) for (const [k, j] of this._jobs) { if (j.state !== 'running') { this._jobs.delete(k); break; } }
    this.changed();
    return job.promise;
  },

  claudeJobs() { return [...(this._jobs?.values() || [])].map(({ promise, ctrl, ...j }) => ({ ...j, seconds: Math.round(((j.endedAt || Date.now()) - j.startedAt) / 1000) })); },
  claudeCancel(id) { this._jobs?.get(String(id))?.ctrl?.abort(); return true; },
  /** `max` = the most one answer can cost in dollars: a long prompt and the whole token limit. */
  claudeOptions() { return { models: MODELS, depths: Object.entries(DEPTHS).map(([id, d]) => ({ id, label: d.label, max: costOf(this.deepModel(), { input_tokens: 25000, output_tokens: d.maxTokens }) })), model: this.deepModel(), depth: this.depthOf(), hasKey: Boolean(this.secrets.getApiKey()) }; },

  /** One long answer; asks once more when the format of the answer was broken. */
  async askClaude({ prompt, schema, depth, tell, signal }) {
    if (!this.secrets.getApiKey()) throw new Error('Dafür braucht Depotwatch deinen Claude-API-Key (Einstellungen).');
    const D = DEPTHS[this.depthOf(depth)];
    let spent = 0;
    for (let round = 0; ; round++) {
      try {
        tell?.({ phase: 'denkt nach', chars: 0 });
        const r = await this.svc.claude.stream({
          ...this.claudeAuth(), model: this.deepModel(), prompt, schema, effort: D.effort, maxTokens: D.maxTokens, signal,
          onProgress: (p) => tell?.({ phase: p.phase === 'denkt' ? 'denkt nach' : schema ? `schreibt: ${A.writing(p.text) || 'Antwort'}` : 'schreibt', chars: p.chars }),
        });
        return { ...r, cost: r.cost === undefined ? undefined : r.cost + spent };
      } catch (e) {
        spent += e.cost || 0;
        if (!e.retry || round >= 1) { if (spent) e.cost = spent; throw e; }
      }
    }
  },

  /** Context of a company for a prompt, with news texts and filings where the plan has them. */
  async companyContext(sub, tell) {
    tell?.({ phase: 'sammelt Zahlen' });
    const c = await this.insight(sub, { picture: true });
    tell?.({ phase: 'liest Nachrichten' });
    const x = await this.companyExtras(sub.id, { texts: true }).catch(() => ({}));
    return {
      c, x: {
        id: sub.id, name: sub.name, quote: c.meta.quote, held: sub.held, thesis: this.theses[sub.id] || null,
        news: x.texts?.news?.length ? x.texts.news : x.news?.data || [], filings: x.texts?.filings || [], segments: x.segments?.data, sentiment: x.sentiment?.data, insiders: x.insiders?.data, congress: x.congress?.data,
      },
    };
  },

  // ------------------------------------------------------------------ company
  companyAnalyse(id, { depth } = {}) {
    const sub = this.subject(id);
    const d = this.depthOf(depth);
    return this.runJob(`analyse|${sub.id}`, { title: `Analyse ${sub.name}`, view: sub.key ? 'position' : 'company', key: sub.id }, async (tell, signal) => {
      const { c, x } = await this.companyContext(sub, tell);
      const n = this.notesOf(sub.id);
      const last = n.analyses?.[0];
      if (last) x.previous = { day: new Date(last.at).toISOString().slice(0, 10), kurzfazit: last.answer.kurzfazit, then: last.figures ? Object.entries(last.figures.m).map(([k, v]) => `${Q.FIGURES[k]?.label}: ${Q.show(k, v, last.figures)}`).join('; ') : '' };
      const prompt = A.analysisPrompt(c, x);
      const r = await this.askClaude({ prompt, schema: A.SCHEMA, depth: d, tell, signal });
      const answer = A.cleanAnalysis(r.json);
      if (!answer) throw Object.assign(new Error('Claude hat keine verwertbare Analyse geliefert.'), { cost: r.cost });
      const audit = V.audit(answer, A.evidence(prompt), { skip: ['szenarien', 'kill'] });
      const item = {
        id: uid(), at: Date.now(), model: r.model, depth: d, cost: r.cost, usage: { in: r.usage.input_tokens, out: r.usage.output_tokens }, figures: Q.snapshot(c.figures, c.meta), answer, audit,
        sources: { statements: c.d.sources?.statements || '', news: x.news.length, filings: x.filings.length, end: c.meta.end },
      };
      n.analyses = [item, ...(n.analyses || [])].slice(0, KEEP);
      this.saveNotes();
      return item;
    });
  },

  companyAsk(id, question, { depth } = {}) {
    const sub = this.subject(id);
    const q = String(question || '').trim().slice(0, 1200);
    if (q.length < 3) throw new Error('Schreib eine Frage.');
    return this.runJob(`frage|${sub.id}`, { title: `Frage zu ${sub.name}`, view: sub.key ? 'position' : 'company', key: sub.id }, async (tell, signal) => {
      const { c, x } = await this.companyContext(sub, tell);
      const n = this.notesOf(sub.id);
      const prompt = A.questionPrompt(c, x, q, (n.questions || []).slice(0, 4).reverse());
      const r = await this.askClaude({ prompt, depth: depth || 'schnell', tell, signal });
      const item = { at: Date.now(), q, a: r.text.slice(0, 6000), cost: r.cost, model: r.model, marks: V.unsupported(r.text.slice(0, 6000), V.numbers(`${A.evidence(prompt)}\n${q}`)).map((m) => [m.start, m.end]) };
      n.questions = [item, ...(n.questions || [])].slice(0, 30);
      this.saveNotes();
      return item;
    });
  },

  /** Comparison of two to four companies. */
  companyCompare(ids, { depth } = {}) {
    const subs = [...new Set((Array.isArray(ids) ? ids : []).map((i) => this.subject(i).id))].slice(0, 4).map((i) => this.subject(i));
    if (subs.length < 2) throw new Error('Wähl mindestens zwei Aktien aus.');
    const key = subs.map((s) => s.id).sort().join('+');
    return this.runJob(`vergleich|${key}`, { title: `Vergleich ${subs.map((s) => s.name).join(', ')}`, view: 'companies' }, async (tell, signal) => {
      const items = [];
      for (const s of subs) { tell({ phase: `sammelt Zahlen: ${s.name}` }); const c = await this.insight(s); const x = await this.companyExtras(s.id).catch(() => ({})); items.push({ name: s.name, c, quote: c.meta.quote, segments: x.segments?.data }); }
      const prompt = A.comparePrompt(items);
      const r = await this.askClaude({ prompt, schema: A.COMPARE_SCHEMA, depth, tell, signal });
      const answer = A.cleanBy(A.COMPARE_SCHEMA, r.json);
      const n = this.companyNotes();
      const item = { id: uid(), at: Date.now(), key, ids: subs.map((s) => s.id), names: subs.map((s) => s.name), answer, audit: V.audit(answer, A.evidence(prompt)), cost: r.cost, model: r.model };
      n.compare = [item, ...n.compare].slice(0, 10);
      this.saveNotes();
      return item;
    });
  },

  // ------------------------------------------------------------------ journal
  /** What the app itself knows for an entry: figures, changes since the last one, rules, kill criteria. */
  async journalFacts(id) {
    const sub = this.subject(id);
    const out = { id: sub.id, name: sub.name, lines: [], changes: [], figures: null, last: null, kills: [], results: null };
    const mine = this.journal.filter((j) => j.key === sub.id).sort((a, b) => b.date.localeCompare(a.date));
    out.last = mine[0] ? { id: mine[0].id, date: mine[0].date, text: mine[0].text.slice(0, 160) } : null;
    const t = this.theses[sub.id];
    if (t?.autoKill?.results) out.kills = Object.entries(t.autoKill.results).map(([c, r]) => ({ c, status: r.status, text: r.text }));
    if (sub.assetClass !== 'STOCK' || !sub.symbol) return out;
    let c;
    try { c = await this.insight(sub); } catch (e) { return { ...out, error: String(e.message || e) }; }
    out.figures = Q.snapshot(c.figures, c.meta);
    const f = c.figures, show = (k) => Q.show(k, f[k], c.meta);
    const has = (...k) => k.every((x) => f[x] !== undefined);
    if (has('price')) out.lines.push(`Kurs ${show('price')}${has('fromHigh') ? `, ${show('fromHigh')} vom 52-Wochen-Hoch` : ''}.`);
    if (c.sentences[0]) out.lines.push(c.sentences[0]);
    if (has('revenueGrowth')) out.lines.push(`Umsatz ${show('revenueGrowth')} in zwölf Monaten${has('revenueGrowthQ') ? `, zuletzt ${show('revenueGrowthQ')}` : ''}${has('grossMargin') ? `, Bruttomarge ${show('grossMargin')}` : ''}${has('operatingMargin') ? `, operative Marge ${show('operatingMargin')}` : ''}.`);
    if (has('fcf')) out.lines.push(`Freier Cashflow ${show('fcf')}${has('fcfYield') ? ` (${show('fcfYield')} des Börsenwerts)` : ''}.`);
    out.lines.push(`Fundamental-Check: ${c.check.good} von ${c.check.total} Punkten gut${c.check.weaknesses[0] ? `. Auffällig: ${c.check.weaknesses.slice(0, 2).map((w) => w.text).join(' ')}` : '.'}`);
    const prev = mine.find((j) => j.figures);
    if (prev) {
      out.since = prev.date.slice(0, 10);
      out.changes = Q.compareSnapshots(prev.figures, f).filter((r) => r.better !== null || (r.id === 'price' && Math.abs(r.delta) >= 2)).slice(0, 8)
        .map((r) => ({ id: r.id, label: r.label, then: Q.show(r.id, r.then, prev.figures), now: Q.show(r.id, r.now, c.meta), better: r.better }));
    }
    const e = this.earningsOf(sub.symbol);
    const h = (c.a.epsHistory || [])[0], q = c.a.quarters?.[0];
    if (q) out.results = { label: q.label, day: h?.report || (e?.last ? cal.localDay(e.last) : ''), revenue: q.revenue, revenueYoY: q.revenueYoY, eps: h?.eps, est: h?.est, currency: c.d.currency, text: `${q.label}: Umsatz ${Q.show('revenue', q.revenue, c.meta)}${Number.isFinite(q.revenueYoY) ? ` (${Q.show('revenueGrowth', q.revenueYoY)})` : ''}${Number.isFinite(h?.eps) ? `, Gewinn je Aktie ${Q.show('eps', h.eps, c.meta)}${Number.isFinite(h.est) ? ` bei erwarteten ${Q.show('eps', h.est, c.meta)}` : ''}` : ''}.` };
    return out;
  },

  /** Claude words an entry from the figures and the user's notes. Nothing is saved here. */
  journalWrite(id, { occasion = 'Notiz', note = '' } = {}) {
    const sub = this.subject(id);
    return this.runJob(`journal|${sub.id}`, { title: `Journal ${sub.name}`, view: 'journal', notify: false }, async (tell, signal) => {
      const f = await this.journalFacts(sub.id);
      const { c, x } = await this.companyContext(sub, tell);
      const draft = [...f.lines, f.changes.length ? `Seit dem Eintrag vom ${de(f.since)}: ${f.changes.map((r) => `${r.label} ${r.then} → ${r.now}`).join('; ')}` : '', f.kills.length ? `Kill-Kriterien: ${f.kills.map((k) => k.text).join('; ')}` : '', f.results?.text || ''].filter(Boolean).join('\n');
      const prompt = A.journalPrompt(c, x, { occasion: String(occasion).slice(0, 60), draft, note: String(note || '') });
      const r = await this.askClaude({ prompt, schema: A.JOURNAL_SCHEMA, depth: 'schnell', tell, signal });
      const j = A.cleanBy(A.JOURNAL_SCHEMA, r.json);
      return { ...j, cost: r.cost, marks: V.unsupported(j.text, V.numbers(A.evidence(prompt))).map((m) => [m.start, m.end]) };
    });
  },

  // ------------------------------------------------------------------ the whole depot
  depotCheck({ depth } = {}) {
    if (!this.ledger.open.length) throw new Error('Dein Depot ist leer.');
    return this.runJob('depot', { title: 'Depot-Prüfung', view: 'companies' }, async (tell, signal) => {
      const rows = this.positionRows().filter((r) => r.weight > 0).sort((a, b) => b.weight - a.weight).slice(0, 40);
      const list = [];
      for (const r of rows) {
        const sub = this.subject(r.key);
        tell({ phase: `sammelt Zahlen: ${r.name}` });
        const t = this.theses[r.key];
        const item = { name: r.name, weight: r.weight, thesis: t?.thesis || '', kill: Object.values(t?.autoKill?.results || {}).map((k) => k.text).join('; ') || (t?.kill || []).join('; ') };
        if (sub.assetClass === 'STOCK') {
          const c = await this.insight(sub).catch(() => null);
          if (c) {
            const pick = ['revenueGrowth', 'estGrowth', 'operatingMargin', 'roic', 'roe', 'fcfYield', 'leverage', 'pe', 'peForward', 'rank', 'implied', 'fromHigh'].filter((k) => c.figures[k] !== undefined);
            item.line = `${[c.d.profile?.sector, c.d.profile?.country].filter(Boolean).join(', ')}, Bilanz in ${c.d.currency}. ${pick.map((k) => `${Q.FIGURES[k].short || Q.FIGURES[k].label} ${Q.show(k, c.figures[k], c.meta)}`).join('; ')}.`;
            item.check = `Fundamental-Check: ${c.check.good} von ${c.check.total} gut. ${c.check.weaknesses.slice(0, 3).map((w) => w.text).join(' ')}`;
          } else item.line = 'Keine Geschäftszahlen verfügbar.';
        } else item.line = { FUND: 'Fonds oder ETF', CRYPTO: 'Kryptowährung', DERIVATIVE: 'Derivat' }[sub.assetClass] || sub.assetClass;
        list.push(item);
      }
      tell({ phase: 'schaut in die Fonds' });
      const look = this.hasEodhd() ? await this.lookThrough().catch(() => null) : null;
      const macro = await this.macroSheet().catch(() => '');
      const R = this.settings.rules || {}, T = this.settings.targets || {};
      const rules = [`Höchstens ${this.settings.concentrationLimit} % in einem Einzelwert.`, R.knifeDropPct ? `Nach ${R.knifeDropPct} % Verlust in ${R.knifeDays} Tagen erst abwarten.` : '', T.tolerance ? `Zielaufteilung mit ${T.tolerance} Punkten Spielraum.` : ''].filter(Boolean).join(' ');
      const pct = (l) => l.map((h) => `${h.name} ${h.pct.toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`).join(', ');
      const prompt = A.depotPrompt({ rows: list, etfs: look?.funds.map((f) => ({ name: f.name, weight: f.weight, top: pct(f.top), sectors: pct(f.sectors) })), look: look?.stocks.filter((s) => s.via > 0.05 && s.direct > 0).slice(0, 12), macro, rules });
      const r = await this.askClaude({ prompt, schema: A.DEPOT_SCHEMA, depth, tell, signal });
      const answer = A.cleanBy(A.DEPOT_SCHEMA, r.json);
      const n = this.companyNotes();
      const item = { id: uid(), at: Date.now(), answer, audit: V.audit(answer, A.evidence(prompt)), cost: r.cost, model: r.model };
      n.depot = [item, ...n.depot].slice(0, 6);
      this.saveNotes();
      return item;
    });
  },
};

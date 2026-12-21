'use strict';
/**
 * News radar for long-term investors.
 *
 * Every headline gets four fixed tags:
 *   typ       zahlen | prognose | regulierung | recht | management | uebernahme | kapital |
 *             auftrag | produkt | analyst | kurs | markt | sonstiges
 *   bezug     direkt (about the company itself) | indirekt (sector, peers, market)
 *   faktisch  true = confirmed event, false = preview, rumour, opinion
 *   gewicht   hoch (can break a 2+ year thesis) | normal (routine)
 *
 * Tags come from Claude (if an API key is set) or from the offline keyword tagger below.
 * The traffic light is then computed by fixed rules, so the same headlines always give
 * the same result, and tagged headlines are cached so they are never re-judged.
 */

const FUND = ['zahlen', 'prognose', 'regulierung', 'recht', 'management', 'uebernahme', 'kapital', 'auftrag', 'produkt'];
const TYPS = [...FUND, 'analyst', 'kurs', 'markt', 'sonstiges'];
const STATUS = ['betroffen', 'beobachten', 'rauschen', 'ruhig', 'offen'];

/** Google News appends " - Source" to titles; source names may contain hyphens themselves. */
function stripSource(t) {
  const s = String(t || '').trim();
  const m = s.match(/^(.*\S)\s+[-–|]\s+(\S.{0,58})$/);
  return m && m[1].length >= 12 && !/\s[-–|]\s/.test(m[2]) ? m[1].trim() : s;
}
const headlineKey = (t) => stripSource(t).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9ß]+/g, ' ').trim().slice(0, 160);

/** Fixed rules: the status follows from the headline tags alone. */
function classify(heads, tags) {
  const tagged = heads.map((h) => ({ ...h, tag: tags[headlineKey(h.title)] })).filter((h) => h.tag);
  const fund = (x) => FUND.includes(x.tag.typ);
  const direct = (x) => x.tag.bezug === 'direkt';
  const fact = (x) => x.tag.faktisch === true;
  const severe = (x) => x.tag.gewicht === 'hoch';
  let status = 'ruhig';
  let rule = heads.length ? 'routine-none' : 'no-news';
  let key = null;
  let x;
  if ((x = tagged.find((h) => fund(h) && direct(h) && fact(h) && severe(h)))) { status = 'betroffen'; rule = 'severe-confirmed'; key = x; }
  else if ((x = tagged.find((h) => fund(h) && direct(h) && !fact(h) && severe(h)))) { status = 'beobachten'; rule = 'severe-open'; key = x; }
  else if ((x = tagged.find((h) => fund(h) && !direct(h) && fact(h) && severe(h)))) { status = 'beobachten'; rule = 'severe-sector'; key = x; }
  else if ((x = tagged.find((h) => ['kurs', 'markt', 'analyst'].includes(h.tag.typ)))) { status = 'rauschen'; rule = 'noise'; key = x; }
  else if ((x = tagged.find((h) => fund(h)))) { rule = 'routine'; key = x; }
  return {
    status,
    rule,
    keyType: key ? key.tag.typ : null,
    title: key ? stripSource(key.title).slice(0, 160) : '',
    heads: tagged.map((h) => ({
      title: h.title, url: h.url, date: h.date, source: h.source,
      ...h.tag, key: h === key,
    })),
  };
}

// ---------------------------------------------------------------------------
// Offline keyword tagger (German + English). Deliberately conservative: "hoch" only
// for unmistakable red flags, so without an API key the radar errs towards "ruhig".

const KW = {
  zahlen: /\b(quartalszahlen|quartalsergebnis|jahreszahlen|bilanz(?!skandal)|umsatz|gewinn steigt|gewinn sinkt|ergebnis|results|earnings|revenue|quarterly|q[1-4] (results|earnings)|eps)\b/i,
  prognose: /\b(prognose|ausblick|guidance|outlook|forecast|gewinnwarnung|profit warning|jahresziel)\b/i,
  regulierung: /\b(regulier|kartell|antitrust|eu-kommission|sec\b|fda|bafin|zoll|zölle|tariff|exportverbot|exportkontroll|export ban|export control|sanktion|sanction|verbot|ban\b)/i,
  recht: /\b(klage|verklagt|gericht|urteil|strafe|bußgeld|ermittl|staatsanwalt|lawsuit|sued|court|fine[ds]?\b|probe|investigation|settlement|vergleich)\b/i,
  management: /\b(ceo|cfo|vorstand|vorstandschef|chef\b|aufsichtsrat|rücktritt|tritt zurück|steps down|resign|appoint|ernennt|nachfolger|successor)\b/i,
  uebernahme: /\b(übernahme|übernimmt|fusion|merger|acquisition|acquire|takeover|bid for|kauft .{0,30}für|beteiligung|stake|abspaltung|spin-?off|zerschlag)\b/i,
  kapital: /\b(kapitalerhöhung|aktienrückkauf|rückkauf|buyback|dividende|dividend|anleihe|bond issue|platzierung|offering|verwässer|dilut)\b/i,
  auftrag: /\b(auftrag|großauftrag|order\b|contract|deal with|partnerschaft|partnership|kooperation|kunde|customer)\b/i,
  produkt: /\b(produkt|launch|startet|zulassung|approval|approved|studie|trial|phase [123i]+|rückruf|recall|chip\b|modell|model\b)\b/i,
  analyst: /\b(analyst|kursziel|price target|rating|upgrade|downgrade|hochgestuft|abgestuft|kaufempfehlung|einstufung|overweight|underweight|buy rating|sell rating)\b/i,
  kurs: /\b(aktie (steigt|fällt|springt|bricht ein|legt zu|verliert|gibt nach)|kurssprung|kursrutsch|rally|plunge|soar|slump|shares (rise|fall|jump|drop|surge|tumble)|stock (rises|falls|jumps|drops|surges|tumbles)|chartanalyse|charttechnik|allzeithoch|rekordhoch|52-week)\b/i,
  markt: /\b(dax|nasdaq|s&p|dow|börse|markt|märkte|market|zinsen|fed\b|ezb|inflation|konjunktur|rezession|sektor|branche)\b/i,
};
const ORDER = ['prognose', 'recht', 'regulierung', 'uebernahme', 'management', 'kapital', 'zahlen', 'produkt', 'auftrag', 'analyst', 'kurs', 'markt'];

const SEVERE = [
  /gewinnwarnung|profit warning/i,
  /(senkt|kappt|kassiert|streicht|zieht).{0,25}(prognose|ausblick|ziel)/i,
  /(cuts?|slashes?|lowers?|withdraws?|pulls?).{0,25}(guidance|outlook|forecast)/i,
  /(insolvenz|bankrott|zahlungsunfähig|bankrupt|chapter 11|going concern)/i,
  /(bilanzskandal|bilanzbetrug|betrug|fraud|accounting (scandal|irregularit)|short seller report|leerverkäufer-?bericht)/i,
  /(ermittlungen|staatsanwalt|razzia|raid|indicted|anklage|criminal (probe|investigation)|doj (probe|investigation))/i,
  /(ceo|cfo|vorstandschef|finanzchef).{0,30}(tritt zurück|rücktritt|abgang|verlässt|gefeuert|entlassen|steps down|resigns|ousted|fired|departs)/i,
  /(übernahmeangebot|übernahmeofferte|takeover (bid|offer)|to be acquired|agrees to be (bought|acquired)|will übernehmen|wird übernommen)/i,
  /(zerschlagung|aufspaltung|break ?up)/i,
  /(kapitalerhöhung|capital increase|rights issue|massive verwässerung|heavy dilution)/i,
  /(dividende (gestrichen|ausgesetzt|gekürzt)|(streicht|kürzt|setzt).{0,15}dividende|(suspends|cuts|eliminates) (its )?dividend)/i,
  /(exportverbot|export ban|verbot .{0,20}(verkauf|vertrieb|export)|ban on (sales|exports))/i,
  /(rückruf|recall).{0,30}(gesamte|alle|weltweit|massive|all)/i,
  /(zulassung (verweigert|abgelehnt)|(fda|ema) (rejects|declines|refuses)|complete response letter|studie (gescheitert|abgebrochen)|trial (fails|failed|halted))/i,
  /(verliert .{0,20}(großkunden|hauptkunden|wichtigsten kunden)|loses .{0,20}(biggest|largest|key|major) customer)/i,
  /(milliardenstrafe|billion[- ]dollar fine|rekordstrafe|record fine)/i,
];
const SPECULATIVE = /(\?|\bkönnte\b|\bkönnten\b|\bsoll\b|\bsollen\b|\bplant\b|\berwägt\b|\bprüft\b|\bdroht\b|\bmöglich|\berwartet\b|\bvorschau\b|\bgerücht|\bberichten zufolge|\bkreise\b|\bcould\b|\bmay\b|\bmight\b|\bplans?\b|\bconsider|\bweighs\b|\breportedly\b|\brumou?r|\bexpected\b|\bpreview\b|\bwhat to expect\b|\bwill\b|\bwird\b|\bwerden\b)/i;

function nameVariants(name) {
  const n = String(name || '').toLowerCase()
    .replace(/\b(inc|corp|corporation|ag|se|plc|nv|sa|ltd|holdings?|group|co|na|vz|adr|cl\.?[abc]|a|b|c)\b\.?/g, ' ')
    .replace(/[()\.,]/g, ' ').replace(/\s+/g, ' ').trim();
  const parts = n.split(' ').filter((w) => w.length > 2);
  const v = new Set([n]);
  if (parts[0]) v.add(parts[0]);
  if (parts.length > 1) v.add(parts.slice(0, 2).join(' '));
  return [...v].filter((x) => x.length > 2);
}

function keywordTag(title, instrumentName) {
  const t = stripSource(title);
  const lower = t.toLowerCase();
  let typ = 'sonstiges';
  for (const k of ORDER) if (KW[k].test(t)) { typ = k; break; }
  const direct = nameVariants(instrumentName).some((v) => lower.includes(v));
  const severe = FUND.includes(typ) && SEVERE.some((re) => re.test(t));
  const faktisch = !SPECULATIVE.test(t) && typ !== 'analyst';
  return { typ, bezug: direct ? 'direkt' : 'indirekt', faktisch, gewicht: severe ? 'hoch' : 'normal', by: 'keywords' };
}

// ---------------------------------------------------------------------------
// Claude prompt for tagging and parsing of its answer

function buildTagPrompt(items, lang = 'de') {
  const list = items.map((it) => `[${it.id}] Depotwert: ${it.instrument} · Schlagzeile: ${stripSource(it.title)}`).join('\n');
  return `Ordne jede Schlagzeile genau einer festen Kategorie zu. Bewerte nicht, ob sie gut oder schlecht ist, und gib keine Empfehlung.
Felder:
- "typ": genau einer von
  zahlen (veröffentlichte Quartals- oder Jahreszahlen), prognose (Ausblick oder Guidance des Unternehmens selbst),
  regulierung (Behörden, Gesetze, Exportkontrollen, Zölle), recht (Klagen, Strafen, Ermittlungen),
  management (Vorstand, CEO, Aufsichtsrat), uebernahme (Übernahme, Fusion, Beteiligung, Spartenverkauf),
  kapital (Kapitalerhöhung, Aktienrückkauf, Dividende, Anleihe), auftrag (Großauftrag, Kundengewinn oder -verlust, Partnerschaft),
  produkt (Produktstart, Zulassung, Studienergebnis, Rückruf), analyst (Kursziel, Rating, Analysten- oder Expertenmeinung),
  kurs (Kursbewegung oder Chartanalyse ohne neuen Unternehmensanlass), markt (allgemeine Markt-, Sektor- oder Konjunkturlage), sonstiges.
- "bezug": "direkt", wenn die Schlagzeile hauptsächlich das genannte Depotunternehmen betrifft (bei ETFs den ETF oder Index selbst, bei Kryptowährungen die Währung selbst); sonst "indirekt".
- "faktisch": true nur, wenn ein Ereignis bereits eingetreten und bestätigt ist. false bei Vorschau, Erwartung, Gerücht, Meinung, Frage, „könnte“, „soll“, „plant“.
- "gewicht": Maßstab ist ein langfristiger Anleger mit 2+ Jahren Haltedauer. "hoch" NUR, wenn die Meldung die langfristige Investmentthese grundlegend gefährden oder verändern kann, also nur bei:
  deutlich gesenkter oder zurückgezogener Prognose bzw. strukturellem Einbruch (nicht ein einzelnes schwaches Quartal);
  Verlust eines Großkunden oder Kernmarkts; Verbot, Exportstopp oder Regulierung, die einen wesentlichen Umsatzanteil trifft;
  Bilanzskandal, Betrugsvorwurf, Ermittlungen gegen das Unternehmen, Strafe oder Klage in geschäftsgefährdender Größe;
  unerwartetem Abgang von CEO oder CFO; Übernahmeangebot für das Unternehmen, Zerschlagung oder eine das Geschäft verändernde Übernahme;
  stark verwässernder Kapitalerhöhung, gestrichener Dividende, Liquiditäts- oder Insolvenzrisiko;
  Scheitern, Rückruf oder verweigerter Zulassung eines Kernprodukts; grundlegender Bedrohung der Wettbewerbsposition.
  Bei ETFs nur bei Schließung oder Verschmelzung, bei Kryptowährungen nur bei Verbot in einem großen Markt oder Zusammenbruch wichtiger Infrastruktur.
  Alles andere ist "normal": Zahlen im Rahmen der Erwartungen, Kursziele, kleinere Aufträge, Partnerschaften, Produktneuheiten, übliche Dividenden, Rückkäufe, Kursschwankungen.
Bei Unsicherheit: typ "sonstiges", faktisch false, gewicht "normal".
${lang === 'en' ? 'The headlines may be English or German; the field values stay as listed above.\n' : ''}
${list}

Gib für jede Schlagzeile genau einen Eintrag zurück, in dieser Form:
{"tags":[{"id":"A1","typ":"zahlen","bezug":"direkt","faktisch":true,"gewicht":"normal"}]}`;
}

/** First complete {...} starting at `from`, respecting strings; '' if it never closes. */
function balancedObject(s, from) {
  let depth = 0, inStr = false, esc = false;
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return s.slice(from, i + 1);
  }
  return '';
}

/** Every flat {...} object that parses on its own, for answers whose outer JSON is broken. */
function salvageObjects(text) {
  const out = [];
  for (const m of String(text || '').match(/\{[^{}]*\}/g) || []) {
    try { const o = JSON.parse(m); if (o && typeof o === 'object') out.push(o); } catch { /* skip this one */ }
  }
  return out;
}

/** JSON object from a model answer: tolerates code fences, text around it and trailing extras. */
function extractJson(text) {
  if (text && typeof text === 'object') return text;
  const s = String(text || '').replace(/```(?:json)?/gi, ' ');
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('Antwort enthält kein JSON');
  try {
    return JSON.parse(s.slice(start, end + 1));
  } catch (e) {
    const first = balancedObject(s, start);
    if (first) { try { return JSON.parse(first); } catch { /* fall through */ } }
    throw new Error('Antwort von Claude war kein gültiges JSON (' + e.message.replace(/ in JSON.*$/, '') + ')');
  }
}

const TAG_SCHEMA = {
  type: 'object',
  properties: {
    tags: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          typ: { type: 'string', enum: TYPS },
          bezug: { type: 'string', enum: ['direkt', 'indirekt'] },
          faktisch: { type: 'boolean' },
          gewicht: { type: 'string', enum: ['hoch', 'normal'] },
        },
        required: ['id', 'typ', 'bezug', 'faktisch', 'gewicht'],
      },
    },
  },
  required: ['tags'],
};

/** Accepts the parsed tool answer or plain text; a broken text answer is salvaged item by item. */
function parseTagAnswer(answer, ids) {
  let j;
  try {
    j = extractJson(answer);
  } catch (e) {
    const items = salvageObjects(answer).filter((o) => o.id);
    if (!items.length) throw e;
    j = { tags: items };
  }
  const low = (x) => String(x || '').toLowerCase(); // values can come back capitalised
  const out = {};
  for (const g of Array.isArray(j.tags) ? j.tags : []) {
    const id = String(g?.id || '');
    if (!ids.includes(id)) continue;
    out[id] = {
      typ: TYPS.includes(low(g.typ)) ? low(g.typ) : 'sonstiges',
      bezug: low(g.bezug) === 'direkt' ? 'direkt' : 'indirekt',
      faktisch: g.faktisch === true,
      gewicht: low(g.gewicht) === 'hoch' ? 'hoch' : 'normal',
      by: 'claude',
    };
  }
  return out;
}

module.exports = { FUND, TYPS, STATUS, TAG_SCHEMA, classify, keywordTag, buildTagPrompt, parseTagAnswer, extractJson, salvageObjects, headlineKey, stripSource, nameVariants };

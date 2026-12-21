'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { classify, keywordTag, parseTagAnswer, headlineKey, buildTagPrompt } = require('../src/core/radar');
const { fromTradingView, toIcs, earningsEntry, nextImportant } = require('../src/core/calendar');

const H = (title) => ({ title, url: 'https://example.com/' + encodeURIComponent(title), date: '2026-12-18T10:00:00Z', source: 'Test' });

test('rules: only severe confirmed company news means "re-evaluate"', () => {
  const heads = [H('Nvidia meldet Rekordumsatz - Handelsblatt'), H('Nvidia-Aktie fällt - finanzen.net')];
  const tags = {
    [headlineKey(heads[0].title)]: { typ: 'zahlen', bezug: 'direkt', faktisch: true, gewicht: 'normal' },
    [headlineKey(heads[1].title)]: { typ: 'kurs', bezug: 'direkt', faktisch: true, gewicht: 'normal' },
  };
  assert.equal(classify(heads, tags).status, 'rauschen');
  tags[headlineKey(heads[0].title)].gewicht = 'hoch';
  const r = classify(heads, tags);
  assert.equal(r.status, 'betroffen');
  assert.equal(r.rule, 'severe-confirmed');
  assert.equal(r.title, 'Nvidia meldet Rekordumsatz');
  tags[headlineKey(heads[0].title)].faktisch = false;
  assert.equal(classify(heads, tags).status, 'beobachten');
  delete tags[headlineKey(heads[1].title)];
  tags[headlineKey(heads[0].title)] = { typ: 'auftrag', bezug: 'direkt', faktisch: true, gewicht: 'normal' };
  const routine = classify(heads, tags);
  assert.equal(routine.status, 'ruhig');
  assert.equal(routine.rule, 'routine');
  assert.equal(classify([], {}).rule, 'no-news');
});

test('same tags always give the same result', () => {
  const heads = [H('Allianz hebt Prognose an'), H('Analyst sieht Kursziel bei 400 Euro')];
  const tags = Object.fromEntries(heads.map((h) => [headlineKey(h.title), keywordTag(h.title, 'Allianz')]));
  const a = JSON.stringify(classify(heads, tags));
  for (let i = 0; i < 5; i++) assert.equal(JSON.stringify(classify(heads, tags)), a);
});

test('keyword tagger: conservative severity', () => {
  assert.equal(keywordTag('Siemens Healthineers senkt Prognose für das Gesamtjahr', 'Siemens Healthineers AG').gewicht, 'hoch');
  assert.equal(keywordTag('Siemens Healthineers senkt Prognose für das Gesamtjahr', 'Siemens Healthineers AG').bezug, 'direkt');
  assert.equal(keywordTag('Nvidia CEO steps down unexpectedly', 'NVIDIA Corp').gewicht, 'hoch');
  assert.equal(keywordTag('Analyst hebt Kursziel für Allianz', 'Allianz').typ, 'analyst');
  assert.equal(keywordTag('Allianz: Quartalszahlen über Erwartungen', 'Allianz').gewicht, 'normal');
  const rumour = keywordTag('Könnte BioNTech übernommen werden?', 'BioNTech SE');
  assert.equal(rumour.faktisch, false);
  assert.equal(keywordTag('DAX schließt im Plus', 'Allianz').bezug, 'indirekt');
});

test('Claude answer parsing ignores unknown ids and bad values', () => {
  const out = parseTagAnswer('Hier: {"tags":[{"id":"A1","typ":"zahlen","bezug":"direkt","faktisch":true,"gewicht":"hoch"},{"id":"Z9","typ":"x"},{"id":"A2","typ":"quatsch","bezug":"?","faktisch":"yes","gewicht":"sehr"}]}', ['A1', 'A2']);
  assert.deepEqual(Object.keys(out), ['A1', 'A2']);
  assert.equal(out.A1.gewicht, 'hoch');
  assert.equal(out.A2.typ, 'sonstiges');
  assert.equal(out.A2.faktisch, false);
  assert.match(buildTagPrompt([{ id: 'A1', instrument: 'NVIDIA', title: 'x - y' }]), /\[A1\] Depotwert: NVIDIA/);
});

test('calendar: TradingView mapping, next event, iCalendar export', () => {
  const now = Date.parse('2026-12-20T10:00:00Z');
  const ev = fromTradingView([
    { id: 1, title: 'Core PCE Price Index MoM', country: 'US', importance: 1, date: '2026-12-23T13:30:00.000Z', forecast: 0.2, previous: 0.3, unit: '%' },
    { id: 2, title: 'Small thing', country: 'JP', importance: 0, date: '2026-12-22T00:00:00.000Z' },
    { id: 3, title: 'Not my country', country: 'BR', importance: 1, date: '2026-12-22T00:00:00.000Z' },
  ]);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].importance, 3);
  assert.equal(ev[0].forecast, '0.2%');
  const all = [...ev, earningsEntry('X', 'Muster AG', Date.parse('2026-12-21T00:00:00Z'))];
  assert.equal(nextImportant(all, now).title, 'Kern-PCE-Inflation (ggü. Vormonat)');
  const ics = toIcs(all);
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /DTSTART:20261223T133000Z/);
  assert.match(ics, /DTSTART;VALUE=DATE:2026122/);
  assert.match(ics, /SUMMARY:★ Kern-PCE/);
});

test('parseTagAnswer: a broken answer is salvaged item by item instead of failing the radar', () => {
  const ok = (id) => `{"id":"${id}","typ":"kurs","bezug":"direkt","faktisch":true,"gewicht":"normal"}`;
  // missing comma between two elements: "Expected ',' or ']' after array element"
  const broken = `{"tags":[${ok('A1')},${ok('A2')} ${ok('A3')}]}`;
  assert.throws(() => JSON.parse(broken));
  assert.deepEqual(Object.keys(parseTagAnswer(broken, ['A1', 'A2', 'A3'])).sort(), ['A1', 'A2', 'A3']);
  // cut off in the middle of the last element
  const cut = `{"tags":[${ok('A1')},${ok('A2')},{"id":"A3","typ":"ku`;
  assert.deepEqual(Object.keys(parseTagAnswer(cut, ['A1', 'A2', 'A3'])).sort(), ['A1', 'A2']);
  // code fence and a second object after the answer
  assert.ok(parseTagAnswer('```json\n{"tags":[' + ok('A1') + ']}\n```\nHinweis: {"x":1}', ['A1']).A1);
  // the structured (tool) answer arrives already parsed
  assert.equal(parseTagAnswer({ tags: [JSON.parse(ok('A7'))] }, ['A7']).A7.typ, 'kurs');
  assert.throws(() => parseTagAnswer('kein JSON hier', ['A1']), /kein JSON/);
});

test('claude service: structured answer, format refused, old model names', async () => {
  const claude = require('../src/services/claude');
  assert.deepEqual(claude.readAnswer({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '{"tags":[]}' }] }), { tags: [] });
  assert.throws(() => claude.readAnswer({ stop_reason: 'max_tokens', content: [] }), /abgeschnitten/);
  assert.throws(() => claude.readAnswer({ stop_reason: 'refusal', content: [] }), /abgelehnt/);
  assert.equal(typeof claude.readAnswer({ stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"tags":[{"id":"A1"},{"id"' }] }), 'string', 'usable parts are left to the caller');
  assert.equal(claude.strict({ type: 'object', properties: { a: { type: 'array', items: { type: 'object', properties: {} } } } }).properties.a.items.additionalProperties, false);
  assert.equal(claude.modelId('claude-sonnet-5-5'), 'claude-sonnet-5-6');
  assert.ok(claude.MODELS.some((m) => m.id === claude.modelId()));

  // what really goes over the wire: no forced tool, and a plain retry when the format is refused
  const seen = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    const body = JSON.parse(opts.body);
    seen.push(body);
    const bad = Boolean(body.output_config);
    const data = bad ? { error: { message: 'output_config: not supported' } } : { stop_reason: 'end_turn', content: [{ type: 'text', text: '```json\n{"ok":true}\n```' }] };
    return new Response(JSON.stringify(data), { status: bad ? 400 : 200 });
  };
  try {
    const r = await claude.completeJson({ apiKey: 'k', model: 'claude-sonnet-5-6', prompt: 'x', schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] } });
    assert.match(typeof r === 'string' ? r : JSON.stringify(r), /"ok":true/);
    assert.equal(seen.length, 2);
    assert.equal(seen[0].output_config.format.type, 'json_schema');
    assert.ok(seen.every((b) => !b.tool_choice));
  } finally { globalThis.fetch = orig; }
});

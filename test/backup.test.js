'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const B = require('../src/main/autobackup');
const { Store } = require('../src/main/store');
const { Engine } = require('../src/main/engine');
const fake = require('../src/demo/fake-services');

const DAY = 864e5;
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'dw-b-'));
const CSV = fs.readFileSync(path.join(__dirname, 'fixtures/traderepublic-sample.csv'), 'utf8');
function makeEngine({ cloud = true, data = true, platform = 'darwin' } = {}) {
  const home = temp(), notes = [];
  fs.mkdirSync(path.join(home, 'Documents'));
  if (cloud) fs.mkdirSync(path.join(home, 'Library', 'Mobile Documents', 'com~apple~CloudDocs'), { recursive: true });
  const engine = new Engine({ store: new Store(temp()), services: fake, notify: (t, b, go) => notes.push([t, b, go]) });
  engine.backupEnv = { home, platform, vars: {} };
  if (data) engine.importText('s.csv', CSV);
  return { engine, home, notes };
}
const copy = (n, extra = {}) => JSON.stringify({ app: 'depotwatch', transactions: Array.from({ length: n }, (_, i) => ({ id: String(i) })), ...extra });

test('backup: suggests a folder that survives a broken computer and names it in plain words', () => {
  const home = temp();
  assert.deepEqual(B.suggestFolder({ home, platform: 'darwin', vars: {} }), { folder: path.join(home, 'Documents', 'Depotwatch'), cloud: '' });
  const icloud = path.join(home, 'Library', 'Mobile Documents', 'com~apple~CloudDocs');
  fs.mkdirSync(icloud, { recursive: true });
  const s = B.suggestFolder({ home, platform: 'darwin', vars: {} });
  assert.deepEqual(s, { folder: path.join(icloud, 'Depotwatch'), cloud: 'iCloud Drive' });
  assert.equal(B.showFolder(s.folder, { home, vars: {} }), 'iCloud Drive → Depotwatch');
  assert.equal(B.showFolder(path.join(home, 'Documents', 'Geld', 'Kopien'), { home, vars: {} }), 'Dokumente → Geld → Kopien');
  assert.equal(B.showFolder('/Volumes/Stick', { home, vars: {} }), '/Volumes/Stick');
  const one = path.join(home, 'OneDrive');
  fs.mkdirSync(one);
  assert.deepEqual(B.suggestFolder({ home, platform: 'win32', vars: { OneDrive: one } }), { folder: path.join(one, 'Depotwatch'), cloud: 'OneDrive' });
  assert.equal(B.suggestFolder({ home, platform: 'linux', vars: {}, documents: path.join(home, 'Dokumente') }).folder, path.join(home, 'Dokumente', 'Depotwatch'));
});

test('backup: one copy a week, read back, old copies tidied up, other files untouched', async () => {
  const folder = path.join(temp(), 'Depotwatch');
  const start = Date.parse('2026-01-05T09:00:00');
  for (let w = 0; w < 15; w++) await B.write({ folder, text: copy(20 + w), before: 20 + w - 1, now: start + w * 7 * DAY });
  fs.writeFileSync(path.join(folder, 'Steuer 2025.pdf'), 'x');
  fs.writeFileSync(path.join(folder, '.Depotwatch-Sicherung-2025-01-05.json.icloud'), 'x'); // an old copy that only lies in iCloud
  const r = await B.write({ folder, text: copy(40), before: 34, now: start + 15 * 7 * DAY });
  assert.equal(r.kept, 12);
  const names = fs.readdirSync(folder).sort();
  assert.equal(names.length, 13);
  assert.ok(names.includes('Steuer 2025.pdf'));
  assert.ok(!names.some((n) => n.includes('2025-01-05') || n.endsWith('.tmp')));
  const [newest] = await B.list(folder);
  assert.equal(newest.day, '2026-04-20');
  assert.equal(JSON.parse(fs.readFileSync(path.join(folder, newest.name), 'utf8')).transactions.length, 40);
  // due after a week, also when the clock was wrong before
  const now = Date.parse('2026-05-01T12:00:00');
  assert.ok(B.due(0, now) && B.due(undefined, now) && B.due(now - 7 * DAY, now) && B.due(now + 40 * DAY, now));
  assert.ok(!B.due(now - 6 * DAY, now));
});

test('backup: a nearly empty copy replaces nothing and removes nothing', async () => {
  const folder = path.join(temp(), 'Depotwatch'), now = Date.parse('2026-03-02T10:00:00');
  for (let w = 0; w < 12; w++) await B.write({ folder, text: copy(200), before: 200, now: now - (12 - w) * 7 * DAY });
  await B.write({ folder, text: copy(210), before: 200, now });
  const before = fs.readdirSync(folder).length;
  const r = await B.write({ folder, text: copy(1), before: 0, now }); // same day, everything deleted or a new computer
  assert.match(r.file, /2026-03-02-2\.json$/);
  assert.equal(fs.readdirSync(folder).length, before + 1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(folder, 'Depotwatch-Sicherung-2026-03-02.json'), 'utf8')).transactions.length, 210);
  // the same day with full data again: today's copy is brought up to date
  const again = await B.write({ folder, text: copy(212), before: 1, now });
  assert.match(again.file, /2026-03-02\.json$/);
});

test('backup: what cannot be written says why and leaves no half file', async () => {
  const gone = path.join(temp(), 'Stick', 'Depotwatch');
  await assert.rejects(B.write({ folder: gone, text: copy(3) }), { code: 'ENOENT' });
  assert.ok(!fs.existsSync(path.dirname(gone)));
  const folder = temp();
  await assert.rejects(B.write({ folder, text: '{"app":"other"}' }));
  assert.deepEqual(fs.readdirSync(folder), []);
  assert.match(B.explain({ code: 'ENOENT' }), /nicht erreichbar/);
  assert.match(B.explain({ code: 'EPERM' }, { platform: 'darwin' }), /Datenschutz & Sicherheit/);
  assert.doesNotMatch(B.explain({ code: 'EPERM' }, { platform: 'win32' }), /Systemeinstellungen/);
  assert.match(B.explain({ code: 'ENOSPC' }), /kein Platz/);
});

test('engine: weekly copy: off at first, on with a first copy, then every week, and back on a new computer', async () => {
  const { engine, home, notes } = makeEngine();
  engine.saveThesis('US67066G1040', { thesis: 'Rechenzentren', kill: ['Marge unter 60 %'], type: '', horizon: '2–5 Jahre' });
  assert.deepEqual(engine.snapshot().backup, { auto: false, at: 0, error: '' });
  assert.equal(await engine.autoBackup(), false); // nothing happens before the user says so
  const i = await engine.enableBackup();
  assert.equal(i.auto, true);
  assert.equal(i.shown, 'iCloud Drive → Depotwatch');
  assert.equal(i.count, 1);
  const folder = path.join(home, 'Library', 'Mobile Documents', 'com~apple~CloudDocs', 'Depotwatch');
  assert.equal(engine.settings.backup.folder, folder);
  assert.equal(await engine.autoBackup(), false); // not due yet
  assert.equal(await engine.autoBackup(Date.now() + 7 * DAY), true);
  assert.equal((await engine.backupInfo()).count, 2);
  assert.equal(engine.health.backup.ok, true);
  assert.equal(notes.filter(([t]) => /Sicherung/.test(t)).length, 0);

  // no key in the file
  const file = path.join(folder, (await B.list(folder))[0].name);
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /apiKey"\s*:\s*"[^"]/);

  // a new computer with the same iCloud: everything is back and the weekly copy goes on there
  const fresh = makeEngine({ data: false });
  await assert.rejects(fresh.engine.enableBackup(), /noch nichts zu sichern/);
  assert.equal(fresh.engine.settings.backup.auto, false);
  const r = fresh.engine.restore(fs.readFileSync(file, 'utf8'));
  assert.equal(r.transactions, engine.txs.length);
  assert.equal(fresh.engine.theses.US67066G1040.thesis, 'Rechenzentren');
  assert.equal(fresh.engine.settings.backup.folder, folder); // exists here too, both share the test disk
  // a place that does not exist on this computer is not taken over
  const other = makeEngine({ data: false });
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  j.settings.backup.folder = '/Users/alt/Library/Mobile Documents/com~apple~CloudDocs/Depotwatch';
  other.engine.restore(JSON.stringify(j));
  assert.deepEqual([other.engine.settings.backup.auto, other.engine.settings.backup.folder], [false, '']);
  // and a computer that already makes copies keeps its own place
  const own = makeEngine();
  await own.engine.enableBackup({ folder: path.join(own.home, 'Documents', 'Kopien') });
  own.engine.restore(fs.readFileSync(file, 'utf8'));
  assert.equal(own.engine.settings.backup.folder, path.join(own.home, 'Documents', 'Kopien'));
});

test('engine: a copy that fails is reported once a day, shown in the app and gone after the next good one', async () => {
  const { engine, home, notes } = makeEngine({ cloud: false });
  const stick = path.join(home, 'Stick');
  fs.mkdirSync(stick);
  await engine.enableBackup({ folder: path.join(stick, 'Depotwatch') });
  fs.rmSync(stick, { recursive: true });
  const t = Date.now() + 8 * DAY;
  assert.equal(await engine.autoBackup(t), false);
  assert.equal(await engine.autoBackup(t + 15 * 60e3), false);
  const told = notes.filter(([x]) => /Sicherung/.test(x));
  assert.equal(told.length, 1);
  assert.match(told[0][1], /nicht erreichbar/);
  assert.deepEqual(told[0][2], { view: 'data' });
  assert.match(engine.snapshot().backup.error, /nicht erreichbar/);
  assert.equal(await engine.autoBackup(t + DAY), false);
  assert.equal(notes.filter(([x]) => /Sicherung/.test(x)).length, 2);
  await assert.rejects(engine.backupNow(), /nicht erreichbar/);
  fs.mkdirSync(stick);
  assert.equal(await engine.autoBackup(t + 2 * DAY), true);
  assert.equal(engine.snapshot().backup.error, '');
  // a new place that does not work changes nothing
  await assert.rejects(engine.enableBackup({ folder: path.join(home, 'weg', 'Depotwatch') }));
  assert.equal(engine.settings.backup.folder, path.join(stick, 'Depotwatch'));
  assert.equal(engine.settings.backup.auto, true);
  // several requests at once end up one after the other
  await Promise.all([engine.backupNow(), engine.backupNow(), engine.enableBackup({ folder: path.join(home, 'Documents', 'A') })]);
  assert.equal(fs.readdirSync(path.join(home, 'Documents', 'A')).length, 1);
  assert.equal(engine._copying, null);
});

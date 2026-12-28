'use strict';
/**
 * A copy of everything the user has written, once a week, in a folder of their choice, for example
 * iCloud Drive. A copy only counts after it has been read back. Older copies beyond `keep` are
 * removed, but only files with the name this module gives them.
 * Everything runs in the background: macOS may ask the user first whether the app may use the folder.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DAY = 864e5;
const WEEK = 7 * DAY;
const KEEP = 12;
const ICLOUD = ['Library', 'Mobile Documents', 'com~apple~CloudDocs'];
// iCloud can replace an old file on the computer by a placeholder ".name.icloud"
const NAME = /^\.?Depotwatch-Sicherung-(\d{4}-\d{2}-\d{2})(?:-(\d+))?\.json(\.icloud)?$/;

const localDay = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const placeOf = (env = {}) => { const home = env.home || os.homedir(); return { home, documents: env.documents || path.join(home, 'Documents'), platform: env.platform || process.platform, vars: env.vars || process.env }; };
const isThere = (p) => fs.promises.access(p).then(() => true, () => false);

/** A folder that survives a broken computer if there is one: iCloud Drive or OneDrive, otherwise the documents. */
function suggestFolder(env) {
  const { home, documents, platform, vars } = placeOf(env);
  const cloud = platform === 'darwin' ? { name: 'iCloud Drive', dir: path.join(home, ...ICLOUD) } : platform === 'win32' && vars.OneDrive ? { name: 'OneDrive', dir: vars.OneDrive } : null;
  const there = Boolean(cloud && fs.existsSync(cloud.dir));
  return { folder: path.join(there ? cloud.dir : documents, 'Depotwatch'), cloud: there ? cloud.name : '' };
}

/** A path the way people know it: "iCloud Drive → Depotwatch". */
function showFolder(folder, env) {
  if (!folder) return '';
  const { home, documents, vars } = placeOf(env);
  const inside = (root) => { const r = path.relative(root, folder); return r && !r.startsWith('..') && !path.isAbsolute(r) ? r.split(path.sep) : null; };
  const known = [[path.join(home, ...ICLOUD), 'iCloud Drive'], [vars.OneDrive, 'OneDrive'], [documents, 'Dokumente'], [path.join(home, 'Desktop'), 'Schreibtisch']];
  for (const [root, name] of known) { const rest = root && inside(root); if (rest) return [name, ...rest].join(' → '); }
  return inside(home)?.join(' → ') || folder;
}

/** Copies in a folder, newest first. */
async function list(folder) {
  return (await fs.promises.readdir(folder)).map((name) => { const m = NAME.exec(name); return m && { name, day: m[1], n: Number(m[2]) || 1 }; }).filter(Boolean)
    .sort((a, b) => b.day.localeCompare(a.day) || b.n - a.n);
}

/** Is a new copy due? A date in the future (the clock was wrong) does not stop the copies. */
const due = (last, now = Date.now()) => !(last > 0) || last > now + DAY || now - last >= WEEK - 3600e3;

const bookingsIn = (text) => {
  const j = JSON.parse(text);
  if (j?.app !== 'depotwatch' || !Array.isArray(j.transactions)) throw new Error('unreadable');
  return j.transactions.length;
};

/**
 * Writes one copy, reads it back and tidies up.
 * @param {object} p
 * @param {string} p.folder
 * @param {string} p.text       engine.backup()
 * @param {number} [p.before]   bookings in the copy before this one: if far fewer are left, nothing old is removed
 * @returns {Promise<{file:string, size:number, bookings:number, kept:number}>}
 */
async function write({ folder, text, before = 0, keep = KEEP, now = Date.now() }) {
  const io = fs.promises;
  if (!await isThere(folder)) {
    // a folder that has vanished with its drive is not created again somewhere else
    if (!await isThere(path.dirname(folder))) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
    await io.mkdir(folder, { recursive: true });
  }
  const bookings = bookingsIn(text), stem = path.join(folder, `Depotwatch-Sicherung-${localDay(now)}`);
  // a full copy from today is never replaced by a nearly empty one, for example after "delete everything"
  let file = `${stem}.json`, full = before;
  for (let n = 2; n < 20 && await isThere(file); n++) {
    const there = await io.readFile(file, 'utf8').then(bookingsIn).catch(() => 0);
    if (bookings >= there / 2) break;
    full = Math.max(full, there);
    file = `${stem}-${n}.json`;
  }
  const tmp = `${file}.tmp`;
  try {
    await io.writeFile(tmp, text, 'utf8');
    if (await io.readFile(tmp, 'utf8') !== text) throw new Error('unreadable');
    await io.rename(tmp, file);
  } catch (e) {
    await io.unlink(tmp).catch(() => {});
    throw e;
  }
  const all = await list(folder);
  let kept = all.length;
  if (bookings >= full / 2) for (const x of all.slice(Math.max(1, keep))) await io.unlink(path.join(folder, x.name)).then(() => { kept--; }, () => {});
  return { file, size: Buffer.byteLength(text), bookings, kept };
}

/** What went wrong, in words that say what to do. */
function explain(e, env) {
  const mac = placeOf(env).platform === 'darwin';
  if (e?.code === 'ENOENT' || e?.code === 'ENOTDIR') return 'Der Ordner für die Sicherung ist nicht erreichbar. Schließ das Laufwerk an oder wähl einen anderen Ordner.';
  if (['EPERM', 'EACCES', 'EROFS'].includes(e?.code)) return `Depotwatch darf in diesen Ordner nicht schreiben. ${mac ? 'Erlaub es unter Systemeinstellungen → Datenschutz & Sicherheit → Dateien und Ordner, oder wähl' : 'Wähl'} einen anderen Ordner.`;
  if (e?.code === 'ENOSPC' || e?.code === 'EDQUOT') return 'Für die Sicherung ist kein Platz mehr frei.';
  return `Die Sicherung ließ sich nicht schreiben (${e?.code || e?.message || 'unbekannter Fehler'}).`;
}

module.exports = { suggestFolder, showFolder, list, due, write, explain, KEEP, WEEK };

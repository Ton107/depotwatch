'use strict';
/**
 * Engine methods for the weekly copy of the user's data. Mixed into Engine.prototype.
 * What is due and where it goes is decided here, the files are the business of main/autobackup.js.
 */
const fs = require('node:fs');
const B = require('../autobackup');

module.exports = {
  /** For the data page: on or off, where to, when last, what lies there. */
  async backupInfo() {
    const c = this.settings.backup || {}, m = this.memo.backup || {}, suggestion = B.suggestFolder(this.backupEnv);
    // a missing or locked folder shows up with the next copy, not here
    const copies = c.folder ? await B.list(c.folder).catch(() => []) : [];
    return {
      auto: Boolean(c.auto), folder: c.folder || '', shown: B.showFolder(c.folder, this.backupEnv), keep: c.keep || B.KEEP,
      suggestion: { ...suggestion, shown: B.showFolder(suggestion.folder, this.backupEnv) },
      at: m.at || 0, next: c.auto && m.at ? m.at + B.WEEK : 0, error: m.error || '', count: copies.length, oldest: copies.at(-1)?.day || '',
    };
  },

  /** What the rest of the window needs to know. */
  backupState() { const m = this.memo.backup || {}; return { auto: Boolean(this.settings.backup?.auto), at: m.at || 0, error: m.error || '' }; },

  /** Anything worth a copy? */
  hasOwnData() { return this.txs.length + this.journal.length + this.watchlist.length + this.trades.length + Object.keys(this.theses).length > 0; },

  /** Switches the weekly copy on. The first copy is written right away: only if that works, it stays on. */
  async enableBackup({ folder } = {}) {
    const was = { auto: false, folder: '', ...this.settings.backup }, to = String(folder || '').trim() || was.folder || B.suggestFolder(this.backupEnv).folder;
    this.setSettings({ backup: { auto: true, folder: to } }); // first, so that the copy itself says it is on
    try { await this._writeBackup(to); } catch (e) { this.setSettings({ backup: { auto: was.auto, folder: was.folder } }); throw e; }
    this.changed();
    return this.backupInfo();
  },

  async backupNow() {
    if (!this.settings.backup?.folder) return this.enableBackup();
    try { await this._writeBackup(this.settings.backup.folder); } finally { this.changed(); }
    return this.backupInfo();
  },

  /** Called regularly; writes when a week has passed. Never throws. */
  async autoBackup(now = Date.now()) {
    const c = this.settings.backup || {};
    if (!c.auto || !c.folder || !B.due(this.memo.backup?.at, now) || !this.hasOwnData() || this._copying) return false;
    try { await this._writeBackup(c.folder, now); return true; } catch {
      const m = this.memo.backup; // once a day is enough to be told
      if (!(m.toldAt > now - 20 * 3600e3)) { m.toldAt = now; this.save('memo'); this.notify('Sicherung hat nicht geklappt', m.error, { view: 'data' }); }
      return false;
    } finally { this.changed(); }
  },

  /** One copy at a time, in the order they were asked for. */
  _writeBackup(folder, now = Date.now()) {
    const run = async () => {
      if (!this.hasOwnData()) throw new Error('Es gibt noch nichts zu sichern.');
      const m = this.memo.backup || {};
      try {
        const r = await B.write({ folder, text: this.backup(), before: m.folder === folder ? m.bookings || 0 : 0, keep: this.settings.backup?.keep || B.KEEP, now });
        this.memo.backup = { at: now, folder, bookings: r.bookings, size: r.size };
        this.health.backup = { ok: true, at: now, msg: `${B.showFolder(folder, this.backupEnv)}, ${r.kept} ${r.kept === 1 ? 'Kopie' : 'Kopien'}` };
        return r;
      } catch (e) {
        const error = B.explain(e, this.backupEnv);
        this.memo.backup = { ...m, error, errorAt: now };
        this.health.backup = { ok: false, at: now, msg: error };
        throw new Error(error);
      } finally { this.save('memo'); }
    };
    const job = (this._copying || Promise.resolve()).catch(() => {}).then(run);
    const mine = job.catch(() => {}).then(() => { if (this._copying === mine) this._copying = null; });
    this._copying = mine;
    return job;
  },

  /**
   * After a copy was loaded: where this computer keeps its copies stays as it was. On a new computer the
   * place from the copy counts, if it exists here too (iCloud Drive usually does).
   */
  _backupPlaceAfterRestore(before) {
    if (before?.auto) { this.settings.backup = before; return; }
    const from = this.settings.backup || {};
    if (!from.auto) return;
    let there = false;
    try { there = fs.existsSync(from.folder); } catch { /* not a path on this system */ }
    if (!there) this.settings.backup = { ...from, auto: false, folder: '' };
  },
};

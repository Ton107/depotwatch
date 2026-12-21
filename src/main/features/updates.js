'use strict';
/**
 * Engine methods for the update notice: looks for a newer release on GitHub at most every
 * six hours and offers the matching download. Nothing is installed automatically.
 * Mixed into Engine.prototype.
 */
const U = require('../../core/updates');

const REPO = 'Ton107/depotwatch';
const VERSION = require('../../../package.json').version;

module.exports = {
  async checkUpdate({ force = false, platform = process.platform, arch = process.arch } = {}) {
    if (!force && this.settings.updates?.check === false) return this.updateInfo();
    const last = this.update?.checkedAt || 0;
    if (!force && Date.now() - last < 6 * 3600e3) return this.updateInfo();
    if (!this.svc.updates?.latestRelease) return this.updateInfo();
    try {
      const rel = await this.svc.updates.latestRelease(REPO);
      const latest = rel.tag.replace(/^v/i, '');
      this.update = {
        checkedAt: Date.now(), latest, available: U.newer(latest, VERSION), url: rel.url,
        asset: U.pickAsset(rel.assets, platform, arch), notes: rel.notes, publishedAt: rel.publishedAt, error: '',
      };
      const memo = this.memo.notified;
      if (this.update.available && memo.update !== latest && this.settings.updates?.skipped !== latest) {
        memo.update = latest;
        this.save('memo');
        this.notify('Neue Version von Depotwatch', `Version ${latest} ist da. Du findest den Download in Depotwatch unten links.`, { view: 'settings' });
      }
    } catch (e) {
      this.update = { ...(this.update || {}), checkedAt: Date.now(), error: String(e.message || e) };
    }
    this.changed();
    return this.updateInfo();
  },

  updateInfo() {
    const u = this.update || {};
    return {
      current: VERSION, latest: u.latest || '', available: Boolean(u.available), url: u.url || '', asset: u.asset || null,
      notes: u.notes || '', publishedAt: u.publishedAt || '', checkedAt: u.checkedAt || 0, error: u.error || '',
      skipped: this.settings.updates?.skipped || '', check: this.settings.updates?.check !== false,
    };
  },

  skipUpdate(version) {
    return this.setSettings({ updates: { skipped: String(version || '').slice(0, 20) } });
  },
};

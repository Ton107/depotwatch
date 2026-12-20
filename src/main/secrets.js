'use strict';
/**
 * Stores the optional Anthropic API key encrypted with the operating system's keychain
 * (Electron safeStorage: Keychain on macOS, DPAPI on Windows, libsecret/KWallet on Linux).
 * Without a usable keychain the key is kept in memory for this session only.
 *
 * The keychain is only touched when a key is saved or one was saved before, so people
 * who never enter a key never see a keychain prompt.
 */
const fs = require('node:fs');
const path = require('node:path');

const KEY_RE = /^sk-ant-[A-Za-z0-9_-]{20,}$/;

class Secrets {
  constructor(dir, safeStorage) {
    this.file = path.join(dir, 'secrets.json');
    this.safe = safeStorage;
    this.memory = null;
    this.cached = null;
    this.keychain = null; // null = not checked yet
  }

  /** Loads a previously saved key. Call once after the app is ready. */
  async init() {
    let stored;
    try { stored = JSON.parse(fs.readFileSync(this.file, 'utf8')).anthropic; } catch { return; }
    if (!stored || !(await this.checkKeychain())) return;
    try {
      const buf = Buffer.from(stored, 'base64');
      if (typeof this.safe.decryptStringAsync === 'function') {
        const r = await this.safe.decryptStringAsync(buf);
        this.cached = r.result;
        if (r.shouldReEncrypt) await this.write(r.result);
      } else {
        this.cached = this.safe.decryptString(buf);
      }
    } catch {
      this.cached = null;
    }
  }

  async checkKeychain() {
    if (this.keychain !== null) return this.keychain;
    let ok = false;
    try {
      const s = this.safe;
      ok = typeof s.isAsyncEncryptionAvailable === 'function' ? await s.isAsyncEncryptionAvailable() : s.isEncryptionAvailable();
      // Linux without a password manager falls back to a built-in key: that is not real protection
      if (ok && process.platform === 'linux' && typeof s.getSelectedStorageBackend === 'function' && s.getSelectedStorageBackend() === 'basic_text') ok = false;
    } catch {
      ok = false;
    }
    this.keychain = Boolean(ok);
    return this.keychain;
  }

  /** true, false, or null when it has not been needed yet */
  available() {
    return this.keychain;
  }

  getApiKey() {
    return this.memory || this.cached || null;
  }

  async setApiKey(key) {
    const k = String(key || '').trim();
    if (!KEY_RE.test(k)) throw new Error('Das sieht nicht wie ein Anthropic-API-Key aus (beginnt mit „sk-ant-“).');
    if (!(await this.checkKeychain())) {
      this.memory = k;
      return { persisted: false };
    }
    await this.write(k);
    this.cached = k;
    this.memory = null;
    return { persisted: true };
  }

  async write(k) {
    const enc = typeof this.safe.encryptStringAsync === 'function' ? await this.safe.encryptStringAsync(k) : this.safe.encryptString(k);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ anthropic: Buffer.from(enc).toString('base64') }), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  clear() {
    this.memory = null;
    this.cached = null;
    try { fs.unlinkSync(this.file); } catch { /* ignore */ }
  }
}

module.exports = { Secrets };

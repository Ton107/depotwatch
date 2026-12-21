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

const PROVIDER_KEY_RE = /^[A-Za-z0-9._-]{8,128}$/;

class Secrets {
  constructor(dir, safeStorage) {
    this.file = path.join(dir, 'secrets.json');
    this.safe = safeStorage;
    this.memory = null;
    this.cached = null;
    this.keychain = null; // null = not checked yet
    this.enc = {};        // what is stored: { anthropic: b64, providers: { id: b64 } }
    this.keys = {};       // decrypted provider keys
    this.memKeys = {};    // provider keys kept for this session only (no keychain)
  }

  /** Loads previously saved keys. Call once after the app is ready. */
  async init() {
    try { this.enc = JSON.parse(fs.readFileSync(this.file, 'utf8')) || {}; } catch { return; }
    if (!(this.enc.anthropic || Object.keys(this.enc.providers || {}).length) || !(await this.checkKeychain())) return;
    if (this.enc.anthropic) this.cached = await this.decrypt(this.enc.anthropic);
    for (const [id, b64] of Object.entries(this.enc.providers || {})) {
      const k = await this.decrypt(b64);
      if (k) this.keys[id] = k;
    }
  }

  async decrypt(b64) {
    try {
      const buf = Buffer.from(b64, 'base64');
      if (typeof this.safe.decryptStringAsync === 'function') return (await this.safe.decryptStringAsync(buf)).result;
      return this.safe.decryptString(buf);
    } catch {
      return null;
    }
  }

  async encrypt(k) {
    const enc = typeof this.safe.encryptStringAsync === 'function' ? await this.safe.encryptStringAsync(k) : this.safe.encryptString(k);
    return Buffer.from(enc).toString('base64');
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

  // ---- Anthropic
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
    this.enc.anthropic = await this.encrypt(k);
    this.persist();
    this.cached = k;
    this.memory = null;
    return { persisted: true };
  }

  clear() {
    this.memory = null;
    this.cached = null;
    delete this.enc.anthropic;
    this.persist();
  }

  // ---- data providers (Finnhub, FMP, ...)
  getKey(id) {
    return this.memKeys[id] || this.keys[id] || null;
  }

  async setKey(id, key) {
    const k = String(key || '').trim();
    if (!PROVIDER_KEY_RE.test(k)) throw new Error('Das sieht nicht wie ein API-Key aus (nur Buchstaben, Ziffern, Punkt, Binde- und Unterstrich, mindestens 8 Zeichen).');
    if (!(await this.checkKeychain())) {
      this.memKeys[id] = k;
      return { persisted: false };
    }
    this.enc.providers = { ...(this.enc.providers || {}), [id]: await this.encrypt(k) };
    this.persist();
    this.keys[id] = k;
    delete this.memKeys[id];
    return { persisted: true };
  }

  clearKey(id) {
    delete this.keys[id];
    delete this.memKeys[id];
    if (this.enc.providers) delete this.enc.providers[id];
    this.persist();
  }

  persist() {
    const hasAny = this.enc.anthropic || Object.keys(this.enc.providers || {}).length;
    if (!hasAny) { try { fs.unlinkSync(this.file); } catch { /* ignore */ } return; }
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.enc), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }
}

module.exports = { Secrets };

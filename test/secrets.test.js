'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Secrets } = require('../src/main/secrets');

const KEY = 'sk-ant-' + 'x'.repeat(32);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'depotwatch-secrets-'));

// stand-in for Electron's safeStorage
function keychain(available = true) {
  const calls = [];
  return {
    calls,
    isAsyncEncryptionAvailable: async () => { calls.push('check'); return available; },
    encryptStringAsync: async (t) => { calls.push('enc'); return Buffer.from('enc:' + t); },
    decryptStringAsync: async (b) => { calls.push('dec'); return { result: b.toString().slice(4), shouldReEncrypt: false }; },
  };
}

test('no saved key: the keychain is never touched', async () => {
  const kc = keychain();
  const s = new Secrets(tmp(), kc);
  await s.init();
  assert.equal(s.getApiKey(), null);
  assert.equal(s.available(), null);
  assert.deepEqual(kc.calls, []);
});

test('key is stored encrypted and loaded again', async () => {
  const dir = tmp();
  const s = new Secrets(dir, keychain());
  assert.deepEqual(await s.setApiKey(KEY), { persisted: true });
  const raw = fs.readFileSync(path.join(dir, 'secrets.json'), 'utf8');
  assert.ok(!raw.includes(KEY), 'key must not be stored in plain text');
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(dir, 'secrets.json')).mode & 0o777, 0o600);
  const again = new Secrets(dir, keychain());
  await again.init();
  assert.equal(again.getApiKey(), KEY);
  again.clear();
  assert.equal(again.getApiKey(), null);
  assert.ok(!fs.existsSync(path.join(dir, 'secrets.json')));
});

test('without a keychain the key lives in memory only', async () => {
  const dir = tmp();
  const s = new Secrets(dir, keychain(false));
  assert.deepEqual(await s.setApiKey(KEY), { persisted: false });
  assert.equal(s.getApiKey(), KEY);
  assert.ok(!fs.existsSync(path.join(dir, 'secrets.json')));
});

test('rejects things that are not an Anthropic key', async () => {
  const s = new Secrets(tmp(), keychain());
  await assert.rejects(() => s.setApiKey('hello'), /sk-ant-/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

function run(code, options = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'st2-crypto-'));
  try {
    mkdirSync(path.join(dir, 'backend'));
    copyFileSync(new URL('../backend/crypto-utils.js', import.meta.url), path.join(dir, 'backend', 'crypto-utils.mjs'));
    if (options.blockSecretFile) mkdirSync(path.join(dir, '.app-secret'));
    const env = { ...process.env };
    delete env.APP_SECRET;
    delete env.LEGACY_APP_SECRET;
    if (options.appSecret) env.APP_SECRET = options.appSecret;
    if (options.legacySecret) env.LEGACY_APP_SECRET = options.legacySecret;
    return spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: dir, env, encoding: 'utf8' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('generated application key supports encryption and signed tokens', () => {
  const result = run(`
    import assert from 'node:assert/strict';
    import { encryptSecret, decryptSecret, signToken, verifyToken } from './backend/crypto-utils.mjs';
    assert.equal(decryptSecret(encryptSecret('roundtrip')), 'roundtrip');
    assert.equal(verifyToken(signToken({ id: 1 })).id, 1);
    assert.equal(verifyToken(signToken({ id: 1 }) + 'x'), null);
  `);
  assert.equal(result.status, 0, result.stderr);
});

test('legacy decryption uses explicitly configured environment secret', () => {
  const result = run(`
    import assert from 'node:assert/strict';
    import crypto from 'node:crypto';
    import { decryptSecret } from './backend/crypto-utils.mjs';
    const iv = crypto.randomBytes(12);
    const key = crypto.createHash('sha256').update(process.env.LEGACY_APP_SECRET).digest();
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([cipher.update('legacy value', 'utf8'), cipher.final()]);
    const stored = ['enc', iv.toString('hex'), cipher.getAuthTag().toString('hex'), data.toString('hex')].join(':');
    assert.equal(decryptSecret(stored), 'legacy value');
  `, { appSecret: 'isolated-current-test-key', legacySecret: 'isolated-legacy-test-key' });
  assert.equal(result.status, 0, result.stderr);
});

test('startup fails when no application key can be read or persisted', () => {
  const result = run(`await import('./backend/crypto-utils.mjs');`, { blockSecretFile: true });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /APP_SECRET/);
});

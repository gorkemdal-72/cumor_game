// Oturum token'ı hash'leme kendi kendine testi. Çalıştır: npx tsx packages/server/src/auth/AuthManager.selfcheck.ts
import assert from 'node:assert/strict';
import { sessionKey } from './AuthManager.js';

const token = 'a'.repeat(64);
// sessions.token UUID kolonuna sığmalı
assert.match(sessionKey(token), /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
// Aynı token hep aynı anahtara gider (giriş ve doğrulama eşleşir)
assert.equal(sessionKey(token), sessionKey(token));
// Farklı token farklı anahtar; DB'deki değer token'ın kendisini içermez
assert.notEqual(sessionKey(token), sessionKey('b'.repeat(64)));
assert.ok(!sessionKey(token).replace(/-/g, '').includes('aaaaaaaa'));

console.log('✅ AuthManager selfcheck: tüm kontroller geçti');

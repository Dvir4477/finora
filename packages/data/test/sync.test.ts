import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, memoryBackend } from '../src/store.ts';
import { createKeyBundle, unlockWithPassphrase, unlockWithRecovery, unwrapExtractable, rewrapPassphrase, encryptJSON, decryptJSON, CryptoError, normalizeRecoveryCode, checkPassphrase } from '../src/crypto.ts';
import { createSync, memoryRemote, memorySyncState, isNewer } from '../src/sync.ts';

const ITER = 1000; // fast for tests; the app uses 600k
const PASS = 'correct horse battery';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('key bundle: passphrase and recovery code both unlock the same key', async () => {
  const { bundle, key, recoveryCode } = await createKeyBundle(PASS, ITER);
  assert.match(recoveryCode, /^([A-Z2-9]{4}-){5}[A-Z2-9]{4}$/);
  const blob = await encryptJSON(key, { hello: 'שלום' }, 'transactions:x');
  const k1 = await unlockWithPassphrase(bundle, PASS);
  const k2 = await unlockWithRecovery(bundle, ' ' + recoveryCode.toLowerCase().replace(/-/g, ' ') + ' ');
  assert.deepEqual(await decryptJSON(k1, blob, 'transactions:x'), { hello: 'שלום' });
  assert.deepEqual(await decryptJSON(k2, blob, 'transactions:x'), { hello: 'שלום' });
  assert.equal(JSON.stringify(bundle).includes(PASS), false);
  assert.equal(JSON.stringify(bundle).includes(normalizeRecoveryCode(recoveryCode)), false);
});

test('wrong passphrase, weak passphrase, tampering and moved ciphertext are all rejected', async () => {
  const { bundle, key } = await createKeyBundle(PASS, ITER);
  await assert.rejects(unlockWithPassphrase(bundle, 'correct horse batterY'), (e: unknown) => e instanceof CryptoError && e.code === 'wrongSecret');
  await assert.rejects(createKeyBundle('short', ITER), (e: unknown) => e instanceof CryptoError && e.code === 'weakPassphrase');
  assert.equal(checkPassphrase('aaaaaaaaaaaa'), false);
  const blob = await encryptJSON(key, { a: 1 }, 'accounts:1');
  await assert.rejects(decryptJSON(key, blob, 'accounts:2'), CryptoError);
  const bytes = Buffer.from(blob, 'base64'); bytes[20] ^= 1;
  await assert.rejects(decryptJSON(key, bytes.toString('base64'), 'accounts:1'), CryptoError);
});

test('recovery: unlock with the code, set a new passphrase, old one stops working', async () => {
  const { bundle, key, recoveryCode } = await createKeyBundle(PASS, ITER);
  const blob = await encryptJSON(key, 42, 'settings:a');
  const ext = await unwrapExtractable(bundle.byRecovery, normalizeRecoveryCode(recoveryCode));
  const next = await rewrapPassphrase(bundle, ext, 'a brand new secret', ITER);
  assert.equal(await decryptJSON(await unlockWithPassphrase(next, 'a brand new secret'), blob, 'settings:a'), 42);
  await assert.rejects(unlockWithPassphrase(next, PASS), CryptoError);
});

async function device(remote: ReturnType<typeof memoryRemote>, key: CryptoKey) {
  const backend = memoryBackend();
  const store = createStore(backend);
  await store.init();
  const sync = createSync({ backend, remote, key, state: memorySyncState() });
  return { store, sync };
}
const expense = (description: string) => ({ type: 'expense' as const, amountMinor: 5000, txDate: '2026-12-06', categoryId: 'dining', accountId: 'checking', description });

test('two devices: add, edit and delete travel both ways; nothing readable on the server', async () => {
  const remote = memoryRemote();
  const { key } = await createKeyBundle(PASS, ITER);
  const a = await device(remote, key);
  const tx = await a.store.addTransaction(expense('פלאפל סודי'));
  const first = await a.sync.syncOnce();
  assert.ok(first.pushed > 10);
  for (const d of remote.docs.values()) assert.equal(d.blob.includes('פלאפל') || Buffer.from(d.blob, 'base64').toString('utf8').includes('פלאפל'), false);

  await sleep(5);
  const b = await device(remote, key);
  await b.sync.syncOnce();
  assert.equal((await b.store.transactions()).find((t) => t.id === tx.id)?.description, 'פלאפל סודי');

  await sleep(5);
  await b.store.updateTransaction(tx.id, { description: 'פלאפל ערוך' });
  const bPush = await b.sync.syncOnce();
  assert.equal(bPush.pushed, 1, 'only the edited row goes up — no echo of pulled rows');
  await a.sync.syncOnce();
  assert.equal((await a.store.transactions()).find((t) => t.id === tx.id)?.description, 'פלאפל ערוך');

  await sleep(5);
  await a.store.deleteTransactions([tx.id]);
  await a.sync.syncOnce();
  await b.sync.syncOnce();
  assert.equal((await b.store.transactions()).some((t) => t.id === tx.id), false);
  assert.equal((await a.sync.syncOnce()).pushed, 0, 'steady state: nothing to push');
});

test('conflict: the later edit wins on both devices', async () => {
  const remote = memoryRemote();
  const { key } = await createKeyBundle(PASS, ITER);
  const a = await device(remote, key);
  const tx = await a.store.addTransaction(expense('base'));
  await a.sync.syncOnce();
  const b = await device(remote, key);
  await b.sync.syncOnce();
  await a.store.updateTransaction(tx.id, { description: 'from A' });
  await sleep(5);
  await b.store.updateTransaction(tx.id, { description: 'from B (later)' });
  await a.sync.syncOnce(); await b.sync.syncOnce(); await a.sync.syncOnce();
  for (const d of [a, b]) assert.equal((await d.store.transactions()).find((t) => t.id === tx.id)?.description, 'from B (later)');
});

test('records from a different key or tampered blobs are skipped, not applied', async () => {
  const remote = memoryRemote();
  const { key } = await createKeyBundle(PASS, ITER);
  const { key: other } = await createKeyBundle('another passphrase', ITER);
  const a = await device(remote, key);
  await a.store.addTransaction(expense('x'));
  await a.sync.syncOnce();
  const intruder = await device(memoryRemote(), other);
  const evil = createSync({ backend: memoryBackend(), remote, key: other, state: memorySyncState() });
  const r = await evil.syncOnce();
  assert.equal(r.pulled, 0);
  assert.ok(r.skipped > 0);
  void intruder;
  const [first] = remote.docs.values();
  remote.docs.set(first.id, { ...first, blob: first.blob.slice(0, -4) + 'AAAA', at: 9e12 });
  const b = await device(remote, key);
  assert.ok((await b.sync.syncOnce()).skipped >= 1);
});

test('isNewer: updatedAt, then rev, then a stable tiebreak', () => {
  assert.equal(isNewer({ id: 'a', updatedAt: '2026-12-02', rev: 1 }, { id: 'a', updatedAt: '2026-12-01', rev: 9 }), true);
  assert.equal(isNewer({ id: 'a', updatedAt: '2026-12-01', rev: 2 }, { id: 'a', updatedAt: '2026-12-01', rev: 1 }), true);
  const x = { id: 'a', updatedAt: 't', rev: 1, n: 1 } as never, y = { id: 'a', updatedAt: 't', rev: 1, n: 2 } as never;
  assert.notEqual(isNewer(x, y), isNewer(y, x));
});

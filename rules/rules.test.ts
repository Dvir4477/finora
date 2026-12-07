/**
 * Security-rule tests: run against the Firestore emulator in CI
 *   npx firebase emulators:exec --only firestore --project demo-finora "npx tsx --test rules/rules.test.ts"
 * Each test states one thing an attacker or a curious user must NOT be able to do.
 */
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where, addDoc, serverTimestamp, type Firestore } from 'firebase/firestore';

let env: RulesTestEnvironment;
const verified = { email_verified: true };
const db = (uid: string, token: object = verified) => env.authenticatedContext(uid, token).firestore() as unknown as Firestore;
const anon = () => env.unauthenticatedContext().firestore() as unknown as Firestore;
const newProfile = (email = 'a@x.com') => ({ email, createdAt: serverTimestamp(), lastSeenAt: serverTimestamp(), lang: 'he', timeZone: 'Asia/Jerusalem', providers: ['password'], plan: 'free', status: 'active' });
const rec = (blob = 'AQIDBA==') => ({ blob, at: serverTimestamp() });

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-finora', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const f = ctx.firestore() as unknown as Firestore;
    await setDoc(doc(f, 'admins/boss'), { since: 1 });
    for (const [uid, status] of [['alice', 'active'], ['bob', 'active'], ['boss', 'active'], ['mallory', 'blocked']] as const)
      await setDoc(doc(f, `users/${uid}`), { email: `${uid}@x.com`, createdAt: 1, lastSeenAt: 1, lang: 'he', providers: ['password'], plan: 'free', status });
    await setDoc(doc(f, 'users/alice/records/transactions:t1'), { blob: 'secret', at: 1 });
    await setDoc(doc(f, 'users/alice/vault/keys'), { v: 1, byPassphrase: {}, byRecovery: {}, createdAt: 'x' });
    await setDoc(doc(f, 'tickets/k1'), { uid: 'alice', email: 'alice@x.com', subject: 'help', status: 'open', createdAt: 1, updatedAt: 1 });
  });
});

const invitedTok = { email: 'Newbie@X.com', email_verified: true };
const seed = (fn: (f: Firestore) => Promise<unknown>) => env.withSecurityRulesDisabled(async (ctx) => { await fn(ctx.firestore() as unknown as Firestore); });

test('profiles: an invited user creates only an active free profile', async () => {
  await seed((f) => setDoc(doc(f, 'invites/newbie@x.com'), { addedAt: 1 }));
  await assertFails(setDoc(doc(db('newbie', invitedTok), 'users/newbie'), { ...newProfile(), plan: 'premium' }));
  await assertFails(setDoc(doc(db('newbie', invitedTok), 'users/newbie'), { ...newProfile(), status: 'blocked', isAdmin: true }));
  await assertFails(setDoc(doc(db('newbie', invitedTok), 'users/someoneElse'), newProfile()));
  await assertSucceeds(setDoc(doc(db('newbie', invitedTok), 'users/newbie'), newProfile()));
});

test('pilot: without an invite (or with an unverified e-mail) no profile can be created', async () => {
  await assertFails(setDoc(doc(db('stranger', { email: 'stranger@x.com', email_verified: true }), 'users/stranger'), newProfile()));
  await seed((f) => setDoc(doc(f, 'invites/newbie@x.com'), { addedAt: 1 }));
  await assertFails(setDoc(doc(db('fake', { email: 'newbie@x.com', email_verified: false }), 'users/fake'), newProfile()));
  // Admin opens sign-ups: now anyone may join.
  await assertSucceeds(setDoc(doc(db('boss'), 'config/access'), { inviteOnly: false }));
  await assertSucceeds(setDoc(doc(db('stranger', { email: 'stranger@x.com', email_verified: true }), 'users/stranger'), newProfile()));
});

test('pilot: only admins manage invites and the access switch', async () => {
  await assertFails(setDoc(doc(db('alice'), 'invites/friend@x.com'), { addedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db('alice'), 'config/access'), { inviteOnly: false }));
  await assertSucceeds(setDoc(doc(db('boss'), 'invites/friend@x.com'), { addedAt: serverTimestamp(), note: 'Shira' }));
  await assertFails(setDoc(doc(db('boss'), 'invites/Not-Lower@x.com'), { addedAt: serverTimestamp() }));
  await assertFails(getDocs(collection(db('alice'), 'invites')));
  await assertSucceeds(getDoc(doc(db('friend', { email: 'friend@x.com', email_verified: true }), 'invites/friend@x.com')));
});

test('feedback: users send their own, only admins read it', async () => {
  const fb = (uid: string, rating: number) => ({ uid, email: 'a@x.com', rating, text: 'nice', screen: 'dashboard', lang: 'he', version: '0.8.0', createdAt: serverTimestamp() });
  await assertSucceeds(addDoc(collection(db('alice'), 'feedback'), fb('alice', 5)));
  await assertFails(addDoc(collection(db('alice'), 'feedback'), fb('bob', 5)));
  await assertFails(addDoc(collection(db('alice'), 'feedback'), fb('alice', 9)));
  await assertFails(getDocs(collection(db('alice'), 'feedback')));
  await assertSucceeds(getDocs(collection(db('boss'), 'feedback')));
});

test('profiles: users cannot upgrade or unblock themselves, or read others', async () => {
  await assertFails(updateDoc(doc(db('alice'), 'users/alice'), { plan: 'premium' }));
  await assertFails(updateDoc(doc(db('mallory'), 'users/mallory'), { status: 'active' }));
  await assertSucceeds(updateDoc(doc(db('alice'), 'users/alice'), { lastSeenAt: serverTimestamp(), lang: 'en' }));
  await assertFails(getDoc(doc(db('bob'), 'users/alice')));
  await assertFails(getDocs(collection(db('bob'), 'users')));
  await assertFails(getDoc(doc(anon(), 'users/alice')));
});

test('a blocked user cannot delete the profile to start over', async () => {
  await assertFails(deleteDoc(doc(db('mallory'), 'users/mallory')));
});

test('admins: list users, change plan/status — but nothing else', async () => {
  await assertSucceeds(getDocs(collection(db('boss'), 'users')));
  await assertSucceeds(updateDoc(doc(db('boss'), 'users/alice'), { plan: 'premium' }));
  await assertSucceeds(updateDoc(doc(db('boss'), 'users/bob'), { status: 'blocked' }));
  await assertFails(updateDoc(doc(db('boss'), 'users/alice'), { email: 'stolen@x.com' }));
  await assertFails(updateDoc(doc(db('boss'), 'users/alice'), { plan: 'superuser' }));
});

test('nobody can make themselves an admin', async () => {
  await assertFails(setDoc(doc(db('alice'), 'admins/alice'), { since: 1 }));
  await assertFails(setDoc(doc(db('boss'), 'admins/alice'), { since: 1 }));
});

test('records: owner only; admins and other users cannot read encrypted data or keys', async () => {
  await assertSucceeds(getDoc(doc(db('alice'), 'users/alice/records/transactions:t1')));
  await assertFails(getDoc(doc(db('bob'), 'users/alice/records/transactions:t1')));
  await assertFails(getDoc(doc(db('boss'), 'users/alice/records/transactions:t1')));
  await assertFails(getDocs(collection(db('boss'), 'users/alice/records')));
  await assertFails(getDoc(doc(db('boss'), 'users/alice/vault/keys')));
  await assertFails(setDoc(doc(db('bob'), 'users/alice/records/transactions:evil'), rec()));
});

test('records: shape, id format, verified e-mail and active account are enforced', async () => {
  await assertSucceeds(setDoc(doc(db('alice'), 'users/alice/records/transactions:new1'), rec()));
  await assertFails(setDoc(doc(db('alice'), 'users/alice/records/transactions:new2'), { ...rec(), plaintext: 'salary' }));
  await assertFails(setDoc(doc(db('alice'), 'users/alice/records/secrets:x'), rec()));
  await assertFails(setDoc(doc(db('alice'), 'users/alice/records/transactions:x'), { blob: 'a', at: 5 }));
  await assertFails(setDoc(doc(db('alice', { email_verified: false }), 'users/alice/records/transactions:x'), rec()));
  await assertFails(setDoc(doc(db('mallory'), 'users/mallory/records/transactions:x'), rec()));
  await assertFails(getDocs(collection(db('mallory'), 'users/mallory/records')));
});

test('support: users see only their own tickets; only admins answer as the team', async () => {
  await assertSucceeds(getDocs(query(collection(db('alice'), 'tickets'), where('uid', '==', 'alice'))));
  await assertFails(getDocs(query(collection(db('bob'), 'tickets'), where('uid', '==', 'alice'))));
  await assertFails(getDoc(doc(db('bob'), 'tickets/k1')));
  await assertSucceeds(getDocs(collection(db('boss'), 'tickets')));
  await assertSucceeds(addDoc(collection(db('alice'), 'tickets/k1/messages'), { from: 'user', uid: 'alice', body: 'hi', at: serverTimestamp() }));
  await assertFails(addDoc(collection(db('alice'), 'tickets/k1/messages'), { from: 'admin', uid: 'alice', body: 'fake staff reply', at: serverTimestamp() }));
  await assertFails(addDoc(collection(db('bob'), 'tickets/k1/messages'), { from: 'user', uid: 'bob', body: 'x', at: serverTimestamp() }));
  await assertSucceeds(addDoc(collection(db('boss'), 'tickets/k1/messages'), { from: 'admin', uid: 'boss', body: 'answer', at: serverTimestamp() }));
  await assertFails(addDoc(collection(db('alice'), 'tickets'), { uid: 'bob', email: 'x', subject: 's', status: 'open', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  await assertSucceeds(addDoc(collection(db('alice'), 'tickets'), { uid: 'alice', email: 'alice@x.com', subject: 's', status: 'open', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
});

test('announcements: everyone signed in reads, only admins write', async () => {
  await assertFails(addDoc(collection(db('alice'), 'announcements'), { text: 'free money', lang: 'all', active: true, createdAt: serverTimestamp() }));
  await assertSucceeds(addDoc(collection(db('boss'), 'announcements'), { text: 'hello', lang: 'all', active: true, createdAt: serverTimestamp() }));
  await assertSucceeds(getDocs(query(collection(db('alice'), 'announcements'), where('active', '==', true))));
  await assertFails(getDocs(collection(anon(), 'announcements')));
});

test('anything not listed is closed', async () => {
  await assertFails(setDoc(doc(db('alice'), 'random/x'), { a: 1 }));
  await assertFails(getDoc(doc(db('boss'), 'random/x')));
});

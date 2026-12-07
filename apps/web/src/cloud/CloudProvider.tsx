/**
 * Accounts and encrypted sync for the screens.
 *
 * Flow: signed out → signed in → (first time) choose an encryption passphrase and save the
 * recovery code → unlocked → background sync. On a new device: passphrase or recovery code.
 * Everything here is inert when the build has no Firebase config (cloudConfig === null).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Store } from '@finora/data';
import { createKeyBundle, unlockWithPassphrase, unwrapExtractable, normalizeRecoveryCode, rewrapPassphrase, type KeyBundle } from '@finora/data/crypto';
import { createSync } from '@finora/data/sync';
import type { Backend } from '@finora/data';
import { cloudConfig } from './config.ts';
import { useSettings } from '../app/settings.tsx';
import { deviceKeys, localOwner, syncState } from './local.ts';
import type { Announcement, CloudUser, Profile } from './types.ts';
import type { Cloud } from './firebase.ts';

export type VaultState = 'loading' | 'setup' | 'locked' | 'unlocked' | 'otherOwner';
export type SyncStatus = 'off' | 'syncing' | 'ok' | 'error' | 'offline' | 'blocked';

interface CloudCtx {
  enabled: boolean;
  apple: boolean;
  cloud: Cloud | null;
  /** undefined while Firebase is still telling us who is signed in. */
  user: CloudUser | null | undefined;
  profile: Profile | null;
  isAdmin: boolean;
  vault: VaultState;
  /** 'notInvited': signed in, but the pilot list doesn't include this e-mail (or it isn't verified yet). */
  access: 'unknown' | 'ok' | 'notInvited';
  sync: { status: SyncStatus; lastAt?: number; error?: string };
  announcements: Announcement[];
  magicLinkNeedsEmail: boolean;
  /** Recovery code from a fresh setup, kept here (not in a screen) until the user confirms saving it. */
  pendingRecovery: string | null;
  ackRecovery(): void;
  completeMagicLink(email: string): Promise<void>;
  setupVault(passphrase: string): Promise<string>;
  unlock(passphrase: string): Promise<void>;
  recover(code: string, newPassphrase: string): Promise<void>;
  syncNow(): Promise<void>;
  signOut(removeLocal: boolean): Promise<void>;
  /** Another account owns the data on this device: erase it here and continue. */
  takeOverDevice(): Promise<void>;
  deleteAccount(): Promise<void>;
  refreshProfile(): Promise<void>;
}

const Ctx = createContext<CloudCtx | null>(null);
const OFF: CloudCtx = {
  enabled: false, apple: false, cloud: null, user: null, profile: null, isAdmin: false, vault: 'loading', access: 'unknown', sync: { status: 'off' }, announcements: [],
  magicLinkNeedsEmail: false, pendingRecovery: null, ackRecovery: () => {},
  completeMagicLink: async () => {}, setupVault: async () => '', unlock: async () => {}, recover: async () => {}, syncNow: async () => {},
  signOut: async () => {}, takeOverDevice: async () => {}, deleteAccount: async () => {}, refreshProfile: async () => {},
};

/** Per-device rows that should not travel between devices. */
const localOnly = (table: string, row: { id: string }) => table === 'settings' && row.id === 'lastBackupAt';

export function CloudProvider({ store, backend, wipeLocal, children }: {
  store: Store; backend: Backend; wipeLocal: () => Promise<void>; children: ReactNode;
}) {
  if (!cloudConfig) return <Ctx.Provider value={OFF}>{children}</Ctx.Provider>;
  return <CloudOn store={store} backend={backend} wipeLocal={wipeLocal}>{children}</CloudOn>;
}

function CloudOn({ store, backend, wipeLocal, children }: { store: Store; backend: Backend; wipeLocal: () => Promise<void>; children: ReactNode }) {
  const { lang } = useSettings();
  const [cloud, setCloud] = useState<Cloud | null>(null);
  const [user, setUser] = useState<CloudUser | null | undefined>(undefined);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [vault, setVault] = useState<VaultState>('loading');
  const [access, setAccess] = useState<CloudCtx['access']>('unknown');
  const [bundle, setBundle] = useState<KeyBundle | null>(null);
  const [key, setKey] = useState<CryptoKey | null>(null);
  const [sync, setSync] = useState<CloudCtx['sync']>({ status: 'off' });
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [magicLinkNeedsEmail, setNeedEmail] = useState(false);
  const [pendingRecovery, setPendingRecovery] = useState<string | null>(null);
  const langRef = useRef(lang); langRef.current = lang;

  // Load the SDK, finish an e-mail link sign-in if we were opened from one, follow the user.
  useEffect(() => {
    let off = () => {};
    let alive = true;
    void import('./firebase.ts').then(async ({ createCloud }) => {
      if (!alive) return;
      const c = createCloud(cloudConfig!);
      c.setLanguage(langRef.current);
      setCloud(c);
      try { setNeedEmail((await c.completeMagicLink()) === 'needEmail'); } catch { /* expired link: the account screen shows sign-in again */ }
      off = c.onUser(setUser);
    });
    return () => { alive = false; off(); };
  }, []);
  useEffect(() => { cloud?.setLanguage(lang); }, [cloud, lang]);

  // Signed in: profile, admin flag, key bundle, device ownership.
  useEffect(() => {
    if (!cloud || user === undefined) return;
    if (!user) { setAccess('unknown'); setProfile(null); setIsAdmin(false); setVault('loading'); setKey(null); setBundle(null); setSync({ status: 'off' }); return; }
    let alive = true;
    void (async () => {
      try {
        let p: Profile;
        try { p = await cloud.touchProfile(langRef.current); }
        catch (e) {
          if (String((e as { code?: string }).code ?? '').includes('permission-denied')) { if (alive) setAccess('notInvited'); return; }
          throw e;
        }
        const [admin, b] = await Promise.all([cloud.isAdmin(), cloud.getKeyBundle()]);
        if (!alive) return;
        setAccess('ok'); setProfile(p); setIsAdmin(admin); setBundle(b);
        cloud.announcements().then((a) => alive && setAnnouncements(a)).catch(() => {});
        const owner = localOwner.get();
        if (owner && owner !== user.uid) { setVault('otherOwner'); return; }
        if (!b) { setVault('setup'); return; }
        const k = await deviceKeys.get(user.uid);
        if (k) { setKey(k); setVault('unlocked'); localOwner.set(user.uid); } else setVault('locked');
      } catch (e) {
        if (alive) setSync({ status: 'error', error: String((e as { code?: string }).code ?? e) });
      }
    })();
    return () => { alive = false; };
  }, [cloud, user]);

  // Background sync while unlocked.
  const engine = useMemo(() => (cloud && user && key ? createSync({ backend, remote: cloud.remote(user.uid), key, state: syncState(user.uid), localOnly }) : null), [cloud, user, key, backend]);
  const applying = useRef(false);
  const runSync = useCallback(async () => {
    if (!engine) return;
    if (profile?.status === 'blocked') { setSync({ status: 'blocked' }); return; }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { setSync((s) => ({ ...s, status: 'offline' })); return; }
    setSync((s) => ({ ...s, status: 'syncing' }));
    try {
      const r = await engine.syncOnce();
      if (r.pulled) { applying.current = true; store.notifyExternalChange(); setTimeout(() => { applying.current = false; }, 50); }
      setSync({ status: 'ok', lastAt: Date.now() });
    } catch (e) {
      const code = String((e as { code?: string }).code ?? '');
      setSync({ status: code.includes('permission-denied') ? 'blocked' : 'error', error: code || String(e) });
    }
  }, [engine, profile?.status, store]);

  useEffect(() => {
    if (!engine) return;
    void runSync();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const offStore = store.subscribe(() => { if (applying.current) return; clearTimeout(timer); timer = setTimeout(() => void runSync(), 3000); });
    const every = setInterval(() => { if (document.visibilityState === 'visible') void runSync(); }, 5 * 60 * 1000);
    const wake = () => { if (document.visibilityState === 'visible') void runSync(); };
    window.addEventListener('online', wake); document.addEventListener('visibilitychange', wake);
    return () => { offStore(); clearTimeout(timer); clearInterval(every); window.removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake); };
  }, [engine, runSync, store]);

  const keep = async (uid: string, k: CryptoKey) => { await deviceKeys.put(uid, k); localOwner.set(uid); setKey(k); setVault('unlocked'); };

  const value: CloudCtx = {
    enabled: true, apple: cloudConfig!.apple, cloud, user, profile, isAdmin, vault, access, sync, announcements, magicLinkNeedsEmail, pendingRecovery,
    ackRecovery: () => setPendingRecovery(null),
    async completeMagicLink(email) { if (!cloud) return; await cloud.completeMagicLink(email); setNeedEmail(false); },
    async setupVault(passphrase) {
      if (!cloud || !user) throw new Error('not ready');
      const { bundle: b, key: k, recoveryCode } = await createKeyBundle(passphrase);
      await cloud.saveKeyBundle(b);
      setBundle(b);
      setPendingRecovery(recoveryCode);
      await keep(user.uid, k);
      return recoveryCode;
    },
    async unlock(passphrase) {
      if (!bundle || !user) throw new Error('not ready');
      await keep(user.uid, await unlockWithPassphrase(bundle, passphrase));
    },
    async recover(code, newPassphrase) {
      if (!bundle || !user || !cloud) throw new Error('not ready');
      const ext = await unwrapExtractable(bundle.byRecovery, normalizeRecoveryCode(code));
      const next = await rewrapPassphrase(bundle, ext, newPassphrase);
      await cloud.saveKeyBundle(next);
      setBundle(next);
      await keep(user.uid, await unlockWithPassphrase(next, newPassphrase));
    },
    syncNow: runSync,
    async signOut(removeLocal) {
      if (!cloud) return;
      if (user) { await deviceKeys.remove(user.uid).catch(() => {}); syncState(user.uid).clear(); }
      if (removeLocal) { await wipeLocal(); localOwner.clear(); }
      setKey(null);
      await cloud.signOut();
    },
    async takeOverDevice() {
      if (!user) return;
      const prev = localOwner.get();
      if (prev) { await deviceKeys.remove(prev).catch(() => {}); syncState(prev).clear(); }
      await wipeLocal();
      localOwner.set(user.uid);
      setVault(bundle ? 'locked' : 'setup');
    },
    async deleteAccount() {
      if (!cloud || !user) return;
      const uid = user.uid;
      await cloud.deleteAccount();
      await deviceKeys.remove(uid).catch(() => {});
      syncState(uid).clear();
      localOwner.clear();
    },
    async refreshProfile() { if (cloud && user) setProfile(await cloud.getProfile(user.uid)); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCloud(): CloudCtx {
  return useContext(Ctx) ?? OFF;
}

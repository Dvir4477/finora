/**
 * Everything that talks to Firebase. Loaded with import() only when cloudConfig is set,
 * so the local-only app never downloads the SDK.
 *
 * Firestore layout (enforced by firestore.rules):
 *   users/{uid}                 profile — the user edits harmless fields; plan/status only by admins
 *   users/{uid}/vault/keys      wrapped data key (KeyBundle) — owner only
 *   users/{uid}/records/{id}    encrypted rows {blob, at} — owner only, and only while active
 *   admins/{uid}                exists = admin (created by hand in the Firebase console)
 *   announcements/{id}          admin writes, signed-in users read
 *   tickets/{id} + messages     support: the user and admins
 */
import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserPopupRedirectResolver,
  onAuthStateChanged, GoogleAuthProvider, OAuthProvider, signInWithPopup, signInWithRedirect,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail,
  sendSignInLinkToEmail, isSignInWithEmailLink, signInWithEmailLink, signOut, deleteUser, reload, type Auth, type User,
} from 'firebase/auth';
import {
  initializeFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, query, where, orderBy, limit,
  startAfter, getDocs, writeBatch, serverTimestamp, Timestamp, type Firestore, type QueryDocumentSnapshot, type DocumentData,
} from 'firebase/firestore';
import type { KeyBundle } from '@finora/data/crypto';
import type { Remote, RemoteRecord } from '@finora/data/sync';
import type { CloudConfig } from './config.ts';
import type { Announcement, CloudUser, Feedback, Invite, Profile, Ticket, TicketMessage, TicketStatus, Plan, UserStatus } from './types.ts';

const ms = (v: unknown) => (v instanceof Timestamp ? v.toMillis() : typeof v === 'number' ? v : Date.now());
const EMAIL_KEY = 'finora.emailForSignIn';

export function createCloud(cfg: CloudConfig) {
  const app: FirebaseApp = initializeApp({ apiKey: cfg.apiKey, authDomain: cfg.authDomain, projectId: cfg.projectId, appId: cfg.appId });
  const auth: Auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence], popupRedirectResolver: browserPopupRedirectResolver });
  const db: Firestore = initializeFirestore(app, {});

  const toUser = (u: User): CloudUser => ({ uid: u.uid, email: u.email, emailVerified: u.emailVerified, providers: u.providerData.map((p) => p.providerId) });
  const me = () => { const u = auth.currentUser; if (!u) throw Object.assign(new Error('not signed in'), { code: 'auth/requires-recent-login' }); return u; };
  /** Back to the app root (no hash): Firebase adds its own parameters to this address. */
  const homeUrl = () => location.origin + location.pathname;

  async function popupOrRedirect(provider: GoogleAuthProvider | OAuthProvider) {
    try { await signInWithPopup(auth, provider); }
    catch (e) {
      if ((e as { code?: string }).code === 'auth/popup-blocked') await signInWithRedirect(auth, provider);
      else throw e;
    }
  }

  const cloud = {
    onUser(fn: (u: CloudUser | null) => void) { return onAuthStateChanged(auth, (u) => fn(u ? toUser(u) : null)); },
    setLanguage(lang: string) { auth.languageCode = lang; },

    // ── Sign-in ──
    signInGoogle: () => popupOrRedirect(new GoogleAuthProvider()),
    signInApple: () => { const p = new OAuthProvider('apple.com'); p.addScope('email'); return popupOrRedirect(p); },
    signInPassword: (email: string, password: string) => signInWithEmailAndPassword(auth, email.trim(), password).then(() => undefined),
    async signUpPassword(email: string, password: string) {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await sendEmailVerification(cred.user, { url: homeUrl() });
    },
    resendVerification: () => sendEmailVerification(me(), { url: homeUrl() }),
    async refreshUser() { await reload(me()); await me().getIdToken(true); return toUser(me()); },
    resetPassword: (email: string) => sendPasswordResetEmail(auth, email.trim(), { url: homeUrl() }),
    async sendMagicLink(email: string) {
      await sendSignInLinkToEmail(auth, email.trim(), { url: homeUrl(), handleCodeInApp: true });
      localStorage.setItem(EMAIL_KEY, email.trim());
    },
    /** Opened from the e-mail link? Returns 'done', 'needEmail' (other device) or 'none'. */
    async completeMagicLink(emailIfAsked?: string): Promise<'done' | 'needEmail' | 'none'> {
      if (!isSignInWithEmailLink(auth, location.href)) return 'none';
      const email = emailIfAsked ?? localStorage.getItem(EMAIL_KEY);
      if (!email) return 'needEmail';
      await signInWithEmailLink(auth, email, location.href);
      localStorage.removeItem(EMAIL_KEY);
      history.replaceState(null, '', location.pathname + '#/account');
      return 'done';
    },
    signOut: () => signOut(auth),

    // ── Profile ──
    async touchProfile(lang: 'he' | 'en'): Promise<Profile> {
      const u = me();
      const ref = doc(db, 'users', u.uid);
      const snap = await getDoc(ref);
      const region = (navigator.language.split('-')[1] ?? '').toUpperCase() || undefined;
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const providers = u.providerData.map((p) => p.providerId);
      if (!snap.exists()) {
        await setDoc(ref, { email: u.email ?? '', createdAt: serverTimestamp(), lastSeenAt: serverTimestamp(), lang, ...(region ? { region } : {}), timeZone, providers, plan: 'free', status: 'active' });
      } else {
        await updateDoc(ref, { lastSeenAt: serverTimestamp(), lang, timeZone, providers, email: u.email ?? '' });
      }
      return cloud.getProfile(u.uid) as Promise<Profile>;
    },
    async getProfile(uid: string): Promise<Profile | null> {
      const s = await getDoc(doc(db, 'users', uid));
      return s.exists() ? profileFrom(s.id, s.data()) : null;
    },
    async isAdmin(): Promise<boolean> {
      try { return (await getDoc(doc(db, 'admins', me().uid))).exists(); } catch { return false; }
    },

    // ── Encryption key bundle ──
    async getKeyBundle(): Promise<KeyBundle | null> {
      const s = await getDoc(doc(db, 'users', me().uid, 'vault', 'keys'));
      return s.exists() ? (s.data() as KeyBundle) : null;
    },
    saveKeyBundle: (b: KeyBundle) => setDoc(doc(db, 'users', me().uid, 'vault', 'keys'), b),

    // ── Sync ──
    remote(uid: string): Remote {
      const col = collection(db, 'users', uid, 'records');
      return {
        async pull(since: number): Promise<RemoteRecord[]> {
          const out: RemoteRecord[] = [];
          let last: QueryDocumentSnapshot<DocumentData> | undefined;
          for (;;) {
            const q = last
              ? query(col, where('at', '>', Timestamp.fromMillis(since)), orderBy('at'), startAfter(last), limit(500))
              : query(col, where('at', '>', Timestamp.fromMillis(since)), orderBy('at'), limit(500));
            const page = await getDocs(q);
            for (const d of page.docs) out.push({ id: d.id, blob: String(d.data().blob), at: ms(d.data().at) });
            if (page.size < 500) return out;
            last = page.docs[page.docs.length - 1];
          }
        },
        async push(recs) {
          const batch = writeBatch(db);
          for (const r of recs) batch.set(doc(col, r.id), { blob: r.blob, at: serverTimestamp() });
          await batch.commit();
        },
      };
    },

    /** Deletes the cloud copy and the login. Local data on this device is untouched. */
    async deleteAccount() {
      const u = me();
      const col = collection(db, 'users', u.uid, 'records');
      for (;;) {
        const page = await getDocs(query(col, limit(400)));
        if (page.empty) break;
        const b = writeBatch(db); page.docs.forEach((d) => b.delete(d.ref)); await b.commit();
      }
      await deleteDoc(doc(db, 'users', u.uid, 'vault', 'keys'));
      await deleteDoc(doc(db, 'users', u.uid));
      await deleteUser(u);
    },

    // ── Support ──
    async myTickets(): Promise<Ticket[]> {
      const s = await getDocs(query(collection(db, 'tickets'), where('uid', '==', me().uid), orderBy('updatedAt', 'desc'), limit(50)));
      return s.docs.map((d) => ticketFrom(d.id, d.data()));
    },
    async openTicket(subject: string, body: string) {
      const u = me();
      const ref = await addDoc(collection(db, 'tickets'), { uid: u.uid, email: u.email ?? '', subject, status: 'open', createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      await addDoc(collection(ref, 'messages'), { from: 'user', uid: u.uid, body, at: serverTimestamp() });
    },
    async ticketMessages(id: string): Promise<TicketMessage[]> {
      const s = await getDocs(query(collection(db, 'tickets', id, 'messages'), orderBy('at')));
      return s.docs.map((d) => ({ id: d.id, from: d.data().from, body: d.data().body, at: ms(d.data().at) }));
    },
    async replyTicket(id: string, body: string, from: 'user' | 'admin') {
      await addDoc(collection(db, 'tickets', id, 'messages'), { from, uid: me().uid, body, at: serverTimestamp() });
      await updateDoc(doc(db, 'tickets', id), { updatedAt: serverTimestamp(), ...(from === 'admin' ? { status: 'answered' } : { status: 'open' }) });
    },

    // ── Pilot feedback ──
    async sendFeedback(f: { rating: number; text: string; screen: string; lang: string; version: string }) {
      const u = me();
      await addDoc(collection(db, 'feedback'), { uid: u.uid, email: u.email ?? '', ...f, createdAt: serverTimestamp() });
    },

    // ── Announcements ──
    async announcements(all = false): Promise<Announcement[]> {
      const q = all ? query(collection(db, 'announcements'), orderBy('createdAt', 'desc'), limit(50))
        : query(collection(db, 'announcements'), where('active', '==', true), limit(10));
      const s = await getDocs(q);
      return s.docs.map((d) => ({ id: d.id, text: d.data().text, lang: d.data().lang, active: d.data().active, createdAt: ms(d.data().createdAt) }));
    },

    // ── Admin (the rules refuse all of these for non-admins) ──
    admin: {
      async users(): Promise<Profile[]> {
        const s = await getDocs(query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(2000)));
        return s.docs.map((d) => profileFrom(d.id, d.data()));
      },
      setStatus: (uid: string, status: UserStatus) => updateDoc(doc(db, 'users', uid), { status }),
      setPlan: (uid: string, plan: Plan) => updateDoc(doc(db, 'users', uid), { plan }),
      setNote: (uid: string, adminNote: string) => updateDoc(doc(db, 'users', uid), { adminNote }),
      async tickets(status?: TicketStatus): Promise<Ticket[]> {
        const q = status ? query(collection(db, 'tickets'), where('status', '==', status), orderBy('updatedAt', 'desc'), limit(200))
          : query(collection(db, 'tickets'), orderBy('updatedAt', 'desc'), limit(200));
        return (await getDocs(q)).docs.map((d) => ticketFrom(d.id, d.data()));
      },
      closeTicket: (id: string) => updateDoc(doc(db, 'tickets', id), { status: 'closed', updatedAt: serverTimestamp() }),
      addAnnouncement: (text: string, lang: Announcement['lang']) => addDoc(collection(db, 'announcements'), { text, lang, active: true, createdAt: serverTimestamp() }).then(() => undefined),
      setAnnouncementActive: (id: string, active: boolean) => updateDoc(doc(db, 'announcements', id), { active }),
      deleteAnnouncement: (id: string) => deleteDoc(doc(db, 'announcements', id)),
      async invites(): Promise<Invite[]> {
        const s = await getDocs(query(collection(db, 'invites'), limit(500)));
        return s.docs.map((d) => ({ email: d.id, note: d.data().note, addedAt: ms(d.data().addedAt) })).sort((a, b) => b.addedAt - a.addedAt);
      },
      addInvite: (email: string, note: string) => setDoc(doc(db, 'invites', email.trim().toLowerCase()), { addedAt: serverTimestamp(), ...(note.trim() ? { note: note.trim() } : {}) }),
      removeInvite: (email: string) => deleteDoc(doc(db, 'invites', email)),
      async inviteOnly(): Promise<boolean> {
        const s = await getDoc(doc(db, 'config', 'access'));
        return !s.exists() || s.data().inviteOnly !== false;
      },
      setInviteOnly: (inviteOnly: boolean) => setDoc(doc(db, 'config', 'access'), { inviteOnly }),
      async feedback(): Promise<Feedback[]> {
        const s = await getDocs(query(collection(db, 'feedback'), orderBy('createdAt', 'desc'), limit(300)));
        return s.docs.map((d) => { const x = d.data(); return { id: d.id, uid: x.uid, email: x.email, rating: x.rating, text: x.text, screen: x.screen, lang: x.lang, version: x.version, createdAt: ms(x.createdAt) }; });
      },
      deleteFeedback: (id: string) => deleteDoc(doc(db, 'feedback', id)),
    },
  };
  return cloud;
}

export type Cloud = ReturnType<typeof createCloud>;

function profileFrom(uid: string, d: DocumentData): Profile {
  return {
    uid, email: d.email ?? '', displayName: d.displayName, createdAt: ms(d.createdAt), lastSeenAt: ms(d.lastSeenAt),
    lang: d.lang === 'en' ? 'en' : 'he', region: d.region, timeZone: d.timeZone, providers: d.providers ?? [],
    plan: d.plan === 'premium' ? 'premium' : 'free', status: d.status === 'blocked' ? 'blocked' : 'active', adminNote: d.adminNote,
  };
}
function ticketFrom(id: string, d: DocumentData): Ticket {
  return { id, uid: d.uid, email: d.email, subject: d.subject, status: d.status, createdAt: ms(d.createdAt), updatedAt: ms(d.updatedAt) };
}

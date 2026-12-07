import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { useSettings } from '../../app/settings.tsx';
import { useCloud } from '../../cloud/CloudProvider.tsx';
import { errorKey, type Ticket, type TicketMessage } from '../../cloud/types.ts';
import { checkPassphrase } from '@finora/data/crypto';
import { Field, Status } from '../../ui/Field.tsx';
import { Button } from '../../ui/Button.tsx';
import { Icon } from '../../ui/Icon.tsx';

type Msg = { text: string; error?: boolean } | null;

export function Account() {
  const { t } = useSettings();
  const c = useCloud();
  if (!c.enabled) {
    return <section className="card rise p-6"><h2 className="text-lg font-semibold">{t('acct.offTitle')}</h2><p className="mt-1 text-sm text-muted">{t('acct.offBody')}</p></section>;
  }
  if (c.user === undefined || !c.cloud) return <section className="card p-6" role="status" aria-busy="true">{t('acct.loading')}</section>;
  if (c.magicLinkNeedsEmail) return <MagicLinkEmail />;
  if (!c.user) return <SignIn />;
  const unverified = c.user.providers.includes('password') && !c.user.emailVerified;
  if (c.access === 'notInvited' && !unverified) return <NotInvited />;
  if (c.access === 'unknown' && !unverified) return <section className="card p-6" role="status" aria-busy="true">{t('acct.loading')}</section>;
  if (unverified) return <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0"><Profile /></div>;
  return (
    <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
      <Profile />
      <Vault />
      <Support />
      <Danger />
    </div>
  );
}

/* ───────────── Signed out ───────────── */

function SignIn() {
  const { t } = useSettings();
  const c = useCloud();
  const [mode, setMode] = useState<'signin' | 'signup' | 'magic' | 'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true); setMsg(null);
    try { await fn(); if (ok) setMsg({ text: ok }); } catch (e) { setMsg({ text: t(errorKey(e)), error: true }); } finally { setBusy(false); }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const cloud = c.cloud!;
    if (mode === 'signin') void run(() => cloud.signInPassword(email, password));
    if (mode === 'signup') {
      if (password.length < 8) { setMsg({ text: t('authErr.weak-password'), error: true }); return; }
      void run(() => cloud.signUpPassword(email, password), t('acct.verifySent'));
    }
    if (mode === 'magic') void run(() => cloud.sendMagicLink(email), t('acct.magicSent', { email }));
    if (mode === 'reset') void run(() => cloud.resetPassword(email), t('acct.resetSent'));
  };
  const tabs = ['signin', 'signup', 'magic'] as const;

  return (
    <section className="card rise mx-auto flex w-full max-w-md flex-col gap-5 p-6" aria-labelledby="auth-title">
      <div className="flex flex-col gap-1 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-track text-accent"><Icon name="shield" size={24} /></span>
        <h2 id="auth-title" className="text-xl font-bold">{t(`acct.title.${mode}`)}</h2>
        <p className="text-sm text-muted">{t('acct.pitch')}</p>
      </div>

      {mode !== 'reset' && (
        <div role="tablist" aria-label={t('acct.methods')} className="grid grid-cols-3 gap-1 rounded-xl bg-track p-1">
          {tabs.map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setMsg(null); }}
              className={`h-10 rounded-lg text-sm ${mode === m ? 'bg-card font-semibold shadow-sm' : 'text-muted'}`}>{t(`acct.tab.${m}`)}</button>
          ))}
        </div>
      )}

      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label={t('acct.email')} id="auth-email">
          <input id="auth-email" className="input" type="email" autoComplete="email" inputMode="email" required dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        {(mode === 'signin' || mode === 'signup') && (
          <Field label={t('acct.password')} id="auth-password" hint={mode === 'signup' ? t('acct.passwordHint') : undefined}>
            <input id="auth-password" className="input" type="password" required dir="ltr" minLength={mode === 'signup' ? 8 : undefined}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
        )}
        <Button type="submit" busy={busy} disabled={!email}>{t(`acct.submit.${mode}`)}</Button>
        {mode === 'signin' && <Button kind="ghost" className="self-center" onClick={() => { setMode('reset'); setMsg(null); }}>{t('acct.forgot')}</Button>}
        {mode === 'reset' && <Button kind="ghost" className="self-center" onClick={() => { setMode('signin'); setMsg(null); }}>{t('acct.backToSignIn')}</Button>}
      </form>

      {mode !== 'reset' && (
        <>
          <div className="flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-line" />{t('acct.or')}<span className="h-px flex-1 bg-line" /></div>
          <div className="flex flex-col gap-2">
            <Button kind="secondary" busy={busy} onClick={() => void run(() => c.cloud!.signInGoogle())}><GoogleMark />{t('acct.google')}</Button>
            {c.apple && <Button kind="secondary" busy={busy} onClick={() => void run(() => c.cloud!.signInApple())}><AppleMark />{t('acct.apple')}</Button>}
          </div>
        </>
      )}
      <Status msg={msg} />
      <p className="text-center text-xs text-muted">{t('acct.legal.before')} <a href="#/terms">{t('legal.terms')}</a> {t('acct.legal.and')} <a href="#/privacy">{t('legal.privacy')}</a>.</p>
    </section>
  );
}

function MagicLinkEmail() {
  const { t } = useSettings();
  const c = useCloud();
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState<Msg>(null);
  return (
    <form className="card rise mx-auto flex w-full max-w-md flex-col gap-4 p-6" onSubmit={(e) => { e.preventDefault(); c.completeMagicLink(email).catch((err) => setMsg({ text: t(errorKey(err)), error: true })); }}>
      <h2 className="text-lg font-semibold">{t('acct.magicConfirmTitle')}</h2>
      <p className="text-sm text-muted">{t('acct.magicConfirmBody')}</p>
      <Field label={t('acct.email')} id="magic-email"><input id="magic-email" className="input" type="email" dir="ltr" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      <Button type="submit" disabled={!email}>{t('acct.submit.signin')}</Button>
      <Status msg={msg} />
    </form>
  );
}

/** Private pilot: signed in, but this e-mail is not on the invite list yet. */
function NotInvited() {
  const { t } = useSettings();
  const c = useCloud();
  return (
    <section className="card rise mx-auto flex w-full max-w-md flex-col gap-4 p-6 text-center" role="alert">
      <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-track text-accent"><Icon name="shield" size={24} /></span>
      <h2 className="text-xl font-bold">{t('pilot.closedTitle')}</h2>
      <p className="text-sm text-muted">{t('pilot.closedBody', { email: c.user?.email ?? '' })}</p>
      <Button kind="secondary" onClick={() => void c.signOut(false)}>{t('acct.signOut')}</Button>
    </section>
  );
}

/* ───────────── Signed in ───────────── */

function Profile() {
  const { t, lang } = useSettings();
  const c = useCloud();
  const [msg, setMsg] = useState<Msg>(null);
  const [leaving, setLeaving] = useState(false);
  const u = c.user!;
  const needsVerify = u.providers.includes('password') && !u.emailVerified;
  return (
    <section className="card rise flex flex-col gap-4 p-5" aria-labelledby="acct-profile">
      <div className="flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-full bg-accent text-lg font-bold text-on-accent" aria-hidden="true">{(u.email ?? '?')[0].toUpperCase()}</span>
        <div className="min-w-0">
          <h2 id="acct-profile" className="truncate font-semibold" dir="ltr">{u.email}</h2>
          <p className="text-xs text-muted">{t(`acct.plan.${c.profile?.plan ?? 'free'}`)}{c.isAdmin ? ` · ${t('acct.adminBadge')}` : ''}</p>
        </div>
      </div>
      {c.profile?.status === 'blocked' && <p className="rounded-xl bg-neg/10 px-4 py-3 text-sm text-neg" role="alert">{t('acct.blocked')}</p>}
      {needsVerify && (
        <div className="flex flex-col gap-2 rounded-xl bg-track px-4 py-3 text-sm">
          <p>{t('acct.verifyNeeded')}</p>
          <div className="flex flex-wrap gap-2">
            <Button kind="secondary" onClick={() => c.cloud!.resendVerification().then(() => setMsg({ text: t('acct.verifySent') }), (e) => setMsg({ text: t(errorKey(e)), error: true }))}>{t('acct.resend')}</Button>
            <Button kind="secondary" onClick={() => c.cloud!.refreshUser().then(() => location.reload())}>{t('acct.iVerified')}</Button>
          </div>
        </div>
      )}
      {c.isAdmin && <a href="#/admin" className="inline-flex h-11 items-center justify-center rounded-[10px] border border-accent/50 px-4 text-sm font-semibold no-underline">{t('nav.admin')}</a>}
      {!leaving ? (
        <Button kind="secondary" onClick={() => setLeaving(true)}>{t('acct.signOut')}</Button>
      ) : (
        <div className="flex flex-col gap-2 rounded-xl border border-line p-3">
          <p className="text-sm">{t('acct.signOutAsk')}</p>
          <Button kind="secondary" onClick={() => void c.signOut(false)}>{t('acct.signOutKeep')}</Button>
          <Button kind="danger" onClick={() => void c.signOut(true)}>{t('acct.signOutWipe')}</Button>
          <Button kind="ghost" onClick={() => setLeaving(false)}>{t('accounts.cancel')}</Button>
        </div>
      )}
      <Status msg={msg} />
      <p className="text-xs text-muted">{t('acct.joined', { date: new Date(c.profile?.createdAt ?? Date.now()).toLocaleDateString(lang === 'he' ? 'he-IL' : 'en-GB') })}</p>
    </section>
  );
}

function Vault() {
  const { t, lang } = useSettings();
  const c = useCloud();
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [confirmTake, setConfirmTake] = useState(false);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setMsg(null);
    try { await fn(); setPass(''); setPass2(''); setCode(''); }
    catch (e) {
      const code = (e as { code?: string }).code;
      setMsg({ text: code === 'wrongSecret' ? t('vault.wrong') : code === 'weakPassphrase' ? t('vault.weak') : t(errorKey(e)), error: true });
    } finally { setBusy(false); }
  };

  const u = c.user!;
  const verified = !u.providers.includes('password') || u.emailVerified;
  let body;
  if (recovery && !saved) {
    body = (
      <div className="flex flex-col gap-3">
        <p className="text-sm">{t('vault.codeIntro')}</p>
        <p className="num select-all rounded-xl bg-track px-4 py-3 text-center text-lg font-semibold tracking-wider" dir="ltr" aria-label={t('vault.codeLabel')}>{recovery}</p>
        <Button kind="secondary" onClick={() => void navigator.clipboard?.writeText(recovery).then(() => setMsg({ text: t('vault.copied') }))}>{t('vault.copy')}</Button>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-5" onChange={(e) => e.target.checked && setSaved(true)} />{t('vault.savedIt')}</label>
      </div>
    );
  } else if (!verified) {
    body = <p className="text-sm text-muted">{t('vault.verifyFirst')}</p>;
  } else if (c.vault === 'loading') {
    body = <p className="text-sm text-muted" role="status">{t('acct.loading')}</p>;
  } else if (c.vault === 'otherOwner') {
    body = (
      <div className="flex flex-col gap-3">
        <p className="rounded-xl bg-track px-4 py-3 text-sm">{t('vault.otherOwner')}</p>
        {!confirmTake ? <Button kind="secondary" onClick={() => setConfirmTake(true)}>{t('vault.takeOver')}</Button> : (
          <div className="flex flex-wrap gap-2"><Button kind="danger" onClick={() => void act(() => c.takeOverDevice())}>{t('vault.takeOverConfirm')}</Button><Button kind="ghost" onClick={() => setConfirmTake(false)}>{t('accounts.cancel')}</Button></div>
        )}
      </div>
    );
  } else if (c.vault === 'setup') {
    const strong = checkPassphrase(pass);
    body = (
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void act(async () => setRecovery(await c.setupVault(pass))); }}>
        <p className="text-sm text-muted">{t('vault.setupIntro')}</p>
        <Field label={t('vault.passphrase')} id="vault-pass" hint={t('vault.passHint')}>
          <input id="vault-pass" className="input" type="password" autoComplete="new-password" dir="auto" value={pass} onChange={(e) => setPass(e.target.value)} aria-invalid={pass.length > 0 && !strong} />
        </Field>
        <Field label={t('vault.passphrase2')} id="vault-pass2">
          <input id="vault-pass2" className="input" type="password" autoComplete="new-password" dir="auto" value={pass2} onChange={(e) => setPass2(e.target.value)} aria-invalid={pass2.length > 0 && pass2 !== pass} />
        </Field>
        <Button type="submit" busy={busy} disabled={!strong || pass !== pass2}>{t('vault.create')}</Button>
      </form>
    );
  } else if (c.vault === 'locked') {
    body = !forgot ? (
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void act(() => c.unlock(pass)); }}>
        <p className="text-sm text-muted">{t('vault.lockedIntro')}</p>
        <Field label={t('vault.passphrase')} id="vault-unlock"><input id="vault-unlock" className="input" type="password" autoComplete="current-password" dir="auto" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
        <Button type="submit" busy={busy} disabled={!pass}>{t('vault.unlock')}</Button>
        <Button kind="ghost" onClick={() => { setForgot(true); setMsg(null); }}>{t('vault.forgot')}</Button>
      </form>
    ) : (
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void act(() => c.recover(code, pass)); }}>
        <Field label={t('vault.codeLabel')} id="vault-code"><input id="vault-code" className="input num" dir="ltr" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} /></Field>
        <Field label={t('vault.newPassphrase')} id="vault-newpass" hint={t('vault.passHint')}><input id="vault-newpass" className="input" type="password" autoComplete="new-password" dir="auto" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
        <Button type="submit" busy={busy} disabled={!code || !checkPassphrase(pass)}>{t('vault.recover')}</Button>
        <Button kind="ghost" onClick={() => setForgot(false)}>{t('accounts.cancel')}</Button>
      </form>
    );
  } else {
    const s = c.sync;
    body = (
      <div className="flex flex-col gap-3">
        <p className="flex items-center gap-2 text-sm" role="status" aria-live="polite">
          <span className={`size-2.5 rounded-full ${s.status === 'ok' ? 'bg-pos' : s.status === 'syncing' ? 'animate-pulse bg-accent' : s.status === 'off' ? 'bg-muted' : 'bg-neg'}`} aria-hidden="true" />
          {t(`sync.${s.status}`)}{s.lastAt && s.status === 'ok' ? ` · ${new Date(s.lastAt).toLocaleTimeString(lang === 'he' ? 'he-IL' : 'en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}
        </p>
        <p className="text-xs text-muted">{t('vault.e2eNote')}</p>
        <Button kind="secondary" busy={s.status === 'syncing'} onClick={() => void c.syncNow()}>{t('sync.now')}</Button>
      </div>
    );
  }
  return (
    <section className="card rise flex flex-col gap-4 p-5" aria-labelledby="vault-title" style={{ '--i': 1 } as CSSProperties}>
      <h2 id="vault-title" className="flex items-center gap-2 text-lg font-semibold"><Icon name="shield" className="text-accent" />{t('vault.title')}</h2>
      {body}
      <Status msg={msg} />
    </section>
  );
}

function Support() {
  const { t, lang } = useSettings();
  const c = useCloud();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [msg, setMsg] = useState<Msg>(null);
  const load = () => c.cloud!.myTickets().then(setTickets).catch(() => {});
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const fmt = (ms: number) => new Date(ms).toLocaleDateString(lang === 'he' ? 'he-IL' : 'en-GB');
  return (
    <section className="card rise flex flex-col gap-4 p-5" aria-labelledby="support-title" style={{ '--i': 2 } as CSSProperties}>
      <h2 id="support-title" className="text-lg font-semibold">{t('support.title')}</h2>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); c.cloud!.openTicket(subject.trim(), body.trim()).then(() => { setSubject(''); setBody(''); setMsg({ text: t('support.sent') }); void load(); }, (err) => setMsg({ text: t(errorKey(err)), error: true })); }}>
        <Field label={t('support.subject')} id="sup-subject"><input id="sup-subject" className="input" maxLength={120} value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
        <Field label={t('support.message')} id="sup-body"><textarea id="sup-body" className="input min-h-24 py-2" maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
        <Button type="submit" disabled={!subject.trim() || !body.trim()}>{t('support.send')}</Button>
      </form>
      <Status msg={msg} />
      {tickets.length > 0 && (
        <ul className="flex flex-col divide-y divide-line">
          {tickets.map((tk) => (
            <li key={tk.id} className="py-2">
              <button type="button" className="flex w-full items-center justify-between gap-2 text-start text-sm" aria-expanded={open === tk.id} onClick={() => setOpen(open === tk.id ? null : tk.id)}>
                <span className="truncate font-medium">{tk.subject}</span>
                <span className="shrink-0 text-xs text-muted">{t(`support.status.${tk.status}`)} · {fmt(tk.updatedAt)}</span>
              </button>
              {open === tk.id && <Thread ticket={tk} from="user" onChange={load} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Messages of one ticket and a reply box; used by the user and by the admin panel. */
export function Thread({ ticket, from, onChange }: { ticket: Ticket; from: 'user' | 'admin'; onChange?: () => void }) {
  const { t, lang } = useSettings();
  const c = useCloud();
  const [msgs, setMsgs] = useState<TicketMessage[]>([]);
  const [reply, setReply] = useState('');
  const load = () => c.cloud!.ticketMessages(ticket.id).then(setMsgs).catch(() => {});
  useEffect(() => { void load(); }, [ticket.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="mt-2 flex flex-col gap-2">
      {msgs.map((m) => (
        <p key={m.id} className={`whitespace-pre-wrap rounded-xl px-3 py-2 text-sm ${m.from === 'admin' ? 'bg-accent/10' : 'bg-track'}`}>
          <span className="block text-xs text-muted">{t(`support.from.${m.from}`)} · {new Date(m.at).toLocaleString(lang === 'he' ? 'he-IL' : 'en-GB')}</span>
          {m.body}
        </p>
      ))}
      {ticket.status !== 'closed' && (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); c.cloud!.replyTicket(ticket.id, reply.trim(), from).then(() => { setReply(''); void load(); onChange?.(); }); }}>
          <label htmlFor={`reply-${ticket.id}`} className="sr-only">{t('support.reply')}</label>
          <input id={`reply-${ticket.id}`} className="input" maxLength={4000} value={reply} onChange={(e) => setReply(e.target.value)} placeholder={t('support.reply')} />
          <Button type="submit" disabled={!reply.trim()}>{t('support.send')}</Button>
        </form>
      )}
    </div>
  );
}

function Danger() {
  const { t } = useSettings();
  const c = useCloud();
  const [typed, setTyped] = useState('');
  const [msg, setMsg] = useState<Msg>(null);
  const word = t('acct.deleteWord');
  return (
    <section className="card rise flex flex-col gap-3 border-neg/40 p-5" aria-labelledby="danger-title" style={{ '--i': 3 } as CSSProperties}>
      <h2 id="danger-title" className="text-lg font-semibold text-neg">{t('acct.deleteTitle')}</h2>
      <p className="text-sm text-muted">{t('acct.deleteBody')}</p>
      <Field label={t('acct.deleteType', { word })} id="del-confirm"><input id="del-confirm" className="input" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} /></Field>
      <Button kind="danger" disabled={typed.trim() !== word} onClick={() => c.deleteAccount().catch((e) => setMsg({ text: t(errorKey(e)), error: true }))}>{t('acct.deleteButton')}</Button>
      <Status msg={msg} />
    </section>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.7 13.2l7.8 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.4 5.7c4.3-4 6.9-9.9 6.9-17.2z" />
      <path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.8-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}
function AppleMark() {
  return <svg width="16" height="18" viewBox="0 0 17 20" aria-hidden="true" fill="currentColor"><path d="M14.1 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9C3.6 4.8 1.9 5.8 1 7.4c-1.9 3.2-.5 8 1.3 10.6.9 1.3 1.9 2.7 3.3 2.6 1.3-.1 1.8-.8 3.4-.8s2 .8 3.4.8c1.4 0 2.3-1.3 3.2-2.6 1-1.5 1.4-2.9 1.4-3-.1 0-2.9-1.1-2.9-4.4zM11.5 2.9c.7-.9 1.2-2 1.1-3.2-1 0-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.1 1.1.1 2.3-.6 3-1.5z" /></svg>;
}

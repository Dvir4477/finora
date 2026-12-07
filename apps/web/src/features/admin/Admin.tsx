/**
 * Admin panel. Visible only to accounts listed in Firestore "admins/{uid}", and the
 * security rules refuse every admin read/write for anyone else — hiding the screen is
 * only convenience, not the protection.
 * Admins see account metadata (e-mail, dates, plan, status). They never see financial
 * data: records are end-to-end encrypted.
 */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useSettings } from '../../app/settings.tsx';
import { useCloud } from '../../cloud/CloudProvider.tsx';
import { errorKey, type Announcement, type Feedback, type Invite, type Plan, type Profile, type Ticket, type TicketStatus } from '../../cloud/types.ts';
import { Button } from '../../ui/Button.tsx';
import { Field, Status } from '../../ui/Field.tsx';
import { Sparkline } from '../../ui/motion.tsx';
import { Thread } from '../account/Account.tsx';

const DAY = 86_400_000;
type Tab = 'overview' | 'users' | 'invites' | 'feedback' | 'support' | 'announcements';

export function Admin() {
  const { t } = useSettings();
  const c = useCloud();
  const [tab, setTab] = useState<Tab>('overview');
  const [users, setUsers] = useState<Profile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = () => c.cloud?.admin.users().then(setUsers, (e) => setError(t(errorKey(e))));
  useEffect(() => { if (c.isAdmin) void reload(); }, [c.isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!c.enabled || !c.user || !c.isAdmin) {
    return <section className="card p-6" role="alert"><h2 className="text-lg font-semibold">{t('admin.noAccess')}</h2><p className="mt-1 text-sm text-muted">{t('admin.noAccessBody')}</p></section>;
  }
  const tabs: Tab[] = ['overview', 'users', 'invites', 'feedback', 'support', 'announcements'];
  return (
    <div className="flex flex-col gap-5">
      <div role="tablist" aria-label={t('nav.admin')} className="flex gap-1 overflow-x-auto rounded-xl bg-track p-1">
        {tabs.map((x) => (
          <button key={x} type="button" role="tab" aria-selected={tab === x} onClick={() => setTab(x)}
            className={`h-10 shrink-0 rounded-lg px-4 text-sm ${tab === x ? 'bg-card font-semibold shadow-sm' : 'text-muted'}`}>{t(`admin.tab.${x}`)}</button>
        ))}
      </div>
      {error && <p role="alert" className="text-sm text-neg">{error}</p>}
      {tab === 'overview' && <Overview users={users} />}
      {tab === 'users' && <Users users={users} onChange={reload} />}
      {tab === 'invites' && <Invites />}
      {tab === 'feedback' && <FeedbackList />}
      {tab === 'support' && <Support />}
      {tab === 'announcements' && <Announcements />}
    </div>
  );
}

/* ── Overview ── */
export function stats(users: Profile[], now = Date.now()) {
  const since = (d: number) => now - d * DAY;
  const perDay = Array<number>(30).fill(0);
  for (const u of users) { const ago = Math.floor((now - u.createdAt) / DAY); if (ago >= 0 && ago < 30) perDay[29 - ago]++; }
  const count = <K extends string>(get: (u: Profile) => K | undefined) => {
    const m = new Map<string, number>();
    for (const u of users) { const k = get(u) || '—'; m.set(k, (m.get(k) ?? 0) + 1); }
    return [...m].sort((a, b) => b[1] - a[1]).slice(0, 6);
  };
  return {
    total: users.length,
    new7: users.filter((u) => u.createdAt >= since(7)).length,
    active7: users.filter((u) => u.lastSeenAt >= since(7)).length,
    active30: users.filter((u) => u.lastSeenAt >= since(30)).length,
    premium: users.filter((u) => u.plan === 'premium').length,
    blocked: users.filter((u) => u.status === 'blocked').length,
    perDay, regions: count((u) => u.region), langs: count((u) => u.lang),
  };
}

function Overview({ users }: { users: Profile[] | null }) {
  const { t } = useSettings();
  if (!users) return <p role="status" className="text-sm text-muted">{t('acct.loading')}</p>;
  const s = stats(users);
  const tiles: [string, number][] = [['total', s.total], ['new7', s.new7], ['active7', s.active7], ['active30', s.active30], ['premium', s.premium], ['blocked', s.blocked]];
  return (
    <div className="grid gap-5 [&>*]:min-w-0">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tiles.map(([k, v], i) => (
          <div key={k} className="card rise p-4" style={{ '--i': i } as CSSProperties}>
            <p className="text-xs text-muted">{t(`admin.stat.${k}`)}</p>
            <p className="num mt-1 text-2xl font-bold">{v.toLocaleString()}</p>
          </div>
        ))}
      </div>
      <section className="card p-5" aria-labelledby="signups-title">
        <h2 id="signups-title" className="text-sm font-semibold">{t('admin.signups30')}</h2>
        <div className="mt-3"><Sparkline values={s.perDay} height={60} /></div>
        <p className="sr-only">{s.perDay.join(', ')}</p>
      </section>
      <div className="grid gap-5 md:grid-cols-2 [&>*]:min-w-0">
        <Breakdown title={t('admin.regions')} rows={s.regions} total={s.total} />
        <Breakdown title={t('admin.languages')} rows={s.langs.map(([k, v]) => [k === 'he' ? 'עברית' : k === 'en' ? 'English' : k, v])} total={s.total} />
      </div>
    </div>
  );
}

function Breakdown({ title, rows, total }: { title: string; rows: [string, number][]; total: number }) {
  return (
    <section className="card p-5">
      <h2 className="text-sm font-semibold">{title}</h2>
      <ul className="mt-3 flex flex-col gap-2">
        {rows.map(([k, v]) => (
          <li key={k} className="flex items-center gap-3 text-sm">
            <span className="w-20 truncate">{k}</span>
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-track"><span className="block h-full rounded-full bg-accent" style={{ width: `${total ? (v / total) * 100 : 0}%` }} /></span>
            <span className="num w-10 text-end text-muted">{v}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ── Users ── */
function Users({ users, onChange }: { users: Profile[] | null; onChange: () => void }) {
  const { t, lang } = useSettings();
  const c = useCloud();
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const shown = useMemo(() => (users ?? []).filter((u) => u.email.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 100), [users, q]);
  const fmt = (ms: number) => new Date(ms).toLocaleDateString(lang === 'he' ? 'he-IL' : 'en-GB');
  const act = (p: Promise<unknown>) => p.then(() => { setMsg({ text: t('admin.saved') }); onChange(); }, (e) => setMsg({ text: t(errorKey(e)), error: true }));
  const planSelect = (u: Profile, idp: string) => (
    <>
      <label className="sr-only" htmlFor={`${idp}-${u.uid}`}>{t('admin.col.plan')} {u.email}</label>
      <select id={`${idp}-${u.uid}`} className="input h-9 w-32" value={u.plan} onChange={(e) => void act(c.cloud!.admin.setPlan(u.uid, e.target.value as Plan))}>
        <option value="free">{t('acct.plan.free')}</option><option value="premium">{t('acct.plan.premium')}</option>
      </select>
    </>
  );
  const blockButton = (u: Profile) => u.uid === c.user?.uid ? <span className="text-sm text-muted">{t('admin.active')}</span> : (
    <Button kind="secondary" className={`h-9 ${u.status === 'blocked' ? '' : 'text-neg'}`} aria-label={`${u.status === 'blocked' ? t('admin.unblock') : t('admin.block')} ${u.email}`}
      onClick={() => void act(c.cloud!.admin.setStatus(u.uid, u.status === 'blocked' ? 'active' : 'blocked'))}>
      {u.status === 'blocked' ? t('admin.unblock') : t('admin.block')}
    </Button>
  );
  return (
    <section className="card flex flex-col gap-4 p-5" aria-labelledby="users-title">
      <h2 id="users-title" className="text-lg font-semibold">{t('admin.tab.users')} <span className="num text-sm font-normal text-muted">({users?.length ?? 0})</span></h2>
      <Field label={t('admin.search')} id="admin-q"><input id="admin-q" className="input" type="search" dir="ltr" value={q} onChange={(e) => setQ(e.target.value)} /></Field>
      <Status msg={msg} />
      {/* Phones: one card per user, so the e-mail is never scrolled out of view. */}
      <ul className="flex flex-col gap-2 md:hidden">
        {shown.map((u) => (
          <li key={u.uid} className={`flex flex-col gap-2 rounded-xl border p-3 ${u.status === 'blocked' ? 'border-neg/50' : 'border-line'}`}>
            <p className="truncate font-medium" dir="ltr">{u.email}{u.uid === c.user?.uid ? ` (${t('admin.you')})` : ''}</p>
            <p className="text-xs text-muted">{t('admin.col.joined')} {fmt(u.createdAt)} · {t('admin.col.lastSeen')} {fmt(u.lastSeenAt)}{u.region ? ` · ${u.region}` : ''}</p>
            <div className="flex flex-wrap items-center gap-2">{planSelect(u, 'mplan')}{blockButton(u)}</div>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto rounded-xl border border-line md:block">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-track text-xs text-muted">
            <tr>{['email', 'joined', 'lastSeen', 'region', 'plan', 'status'].map((h) => <th key={h} scope="col" className="px-3 py-2 text-start font-medium">{t(`admin.col.${h}`)}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shown.map((u) => (
              <tr key={u.uid}>
                <td className="max-w-56 truncate px-3 py-2" dir="ltr">{u.email}{u.uid === c.user?.uid ? ` (${t('admin.you')})` : ''}</td>
                <td className="num px-3 py-2">{fmt(u.createdAt)}</td>
                <td className="num px-3 py-2">{fmt(u.lastSeenAt)}</td>
                <td className="px-3 py-2">{u.region ?? '—'}</td>
                <td className="px-3 py-2">{planSelect(u, 'plan')}</td>
                <td className="px-3 py-2">{blockButton(u)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted">{t('admin.privacyNote')}</p>
    </section>
  );
}

/* ── Support inbox ── */
function Support() {
  const { t, lang } = useSettings();
  const c = useCloud();
  const [filter, setFilter] = useState<TicketStatus | 'all'>('open');
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const load = () => c.cloud!.admin.tickets(filter === 'all' ? undefined : filter).then(setTickets).catch(() => setTickets([]));
  useEffect(() => { void load(); }, [filter]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="card flex flex-col gap-4 p-5" aria-labelledby="inbox-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="inbox-title" className="text-lg font-semibold">{t('admin.tab.support')}</h2>
        <label className="flex items-center gap-2 text-sm"><span className="text-muted">{t('admin.filter')}</span>
          <select className="input h-9 w-36" value={filter} onChange={(e) => setFilter(e.target.value as TicketStatus | 'all')}>
            {(['open', 'answered', 'closed', 'all'] as const).map((s) => <option key={s} value={s}>{t(`support.status.${s}`)}</option>)}
          </select>
        </label>
      </div>
      {tickets?.length === 0 && <p className="text-sm text-muted">{t('admin.noTickets')}</p>}
      <ul className="flex flex-col divide-y divide-line">
        {(tickets ?? []).map((tk) => (
          <li key={tk.id} className="py-3">
            <button type="button" className="flex w-full flex-wrap items-center justify-between gap-2 text-start" aria-expanded={open === tk.id} onClick={() => setOpen(open === tk.id ? null : tk.id)}>
              <span className="min-w-0"><span className="block truncate font-medium">{tk.subject}</span><span className="block truncate text-xs text-muted" dir="ltr">{tk.email}</span></span>
              <span className="text-xs text-muted">{t(`support.status.${tk.status}`)} · {new Date(tk.updatedAt).toLocaleDateString(lang === 'he' ? 'he-IL' : 'en-GB')}</span>
            </button>
            {open === tk.id && (
              <>
                <Thread ticket={tk} from="admin" />
                {tk.status !== 'closed' && <Button kind="ghost" className="mt-1" onClick={() => void c.cloud!.admin.closeTicket(tk.id).then(load)}>{t('admin.close')}</Button>}
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ── Announcements ── */
function Announcements() {
  const { t } = useSettings();
  const c = useCloud();
  const [list, setList] = useState<Announcement[]>([]);
  const [text, setText] = useState('');
  const [aLang, setALang] = useState<Announcement['lang']>('all');
  const load = () => c.cloud!.announcements(true).then(setList).catch(() => {});
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="card flex flex-col gap-4 p-5" aria-labelledby="ann-title">
      <h2 id="ann-title" className="text-lg font-semibold">{t('admin.tab.announcements')}</h2>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void c.cloud!.admin.addAnnouncement(text.trim(), aLang).then(() => { setText(''); void load(); }); }}>
        <Field label={t('admin.annText')} id="ann-text"><textarea id="ann-text" className="input min-h-20 py-2" maxLength={300} value={text} onChange={(e) => setText(e.target.value)} /></Field>
        <Field label={t('admin.annLang')} id="ann-lang">
          <select id="ann-lang" className="input" value={aLang} onChange={(e) => setALang(e.target.value as Announcement['lang'])}>
            <option value="all">{t('admin.annAll')}</option><option value="he">עברית</option><option value="en">English</option>
          </select>
        </Field>
        <Button type="submit" disabled={!text.trim()}>{t('admin.publish')}</Button>
      </form>
      <ul className="flex flex-col divide-y divide-line">
        {list.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
            <span className={`min-w-0 flex-1 ${a.active ? '' : 'text-muted line-through'}`}>{a.text}</span>
            <Button kind="secondary" className="h-9" onClick={() => void c.cloud!.admin.setAnnouncementActive(a.id, !a.active).then(load)}>{a.active ? t('admin.hide') : t('admin.show')}</Button>
            <Button kind="ghost" className="h-9" onClick={() => void c.cloud!.admin.deleteAnnouncement(a.id).then(load)}>{t('admin.delete')}</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ── Pilot: invites and the invite-only switch ── */
function Invites() {
  const { t, lang } = useSettings();
  const c = useCloud();
  const [list, setList] = useState<Invite[]>([]);
  const [only, setOnly] = useState<boolean | null>(null);
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const load = () => { c.cloud!.admin.invites().then(setList).catch(() => {}); c.cloud!.admin.inviteOnly().then(setOnly).catch(() => {}); };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps
  const valid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  const fail = (e: unknown) => setMsg({ text: t(errorKey(e)), error: true });
  return (
    <section className="card flex flex-col gap-4 p-5" aria-labelledby="inv-title">
      <h2 id="inv-title" className="text-lg font-semibold">{t('admin.tab.invites')} <span className="num text-sm font-normal text-muted">({list.length})</span></h2>
      <label className="flex items-center justify-between gap-3 rounded-xl bg-track px-4 py-3 text-sm">
        <span><span className="block font-medium">{t('pilot.inviteOnly')}</span><span className="block text-xs text-muted">{t('pilot.inviteOnlyHint')}</span></span>
        <input type="checkbox" role="switch" className="size-5" checked={only ?? true} disabled={only === null}
          onChange={(e) => { const v = e.target.checked; c.cloud!.admin.setInviteOnly(v).then(() => setOnly(v), fail); }} />
      </label>
      <form className="grid gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); c.cloud!.admin.addInvite(email, note).then(() => { setEmail(''); setNote(''); setMsg({ text: t('admin.saved') }); load(); }, fail); }}>
        <Field label={t('acct.email')} id="inv-email"><input id="inv-email" className="input" type="email" dir="ltr" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label={t('pilot.note')} id="inv-note"><input id="inv-note" className="input" maxLength={60} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <Button type="submit" disabled={!valid}>{t('pilot.invite')}</Button>
      </form>
      <Status msg={msg} />
      <ul className="flex flex-col divide-y divide-line">
        {list.map((i) => (
          <li key={i.email} className="flex flex-wrap items-center gap-2 py-2 text-sm">
            <span className="min-w-0 flex-1 truncate" dir="ltr">{i.email}</span>
            {i.note && <span className="text-muted">{i.note}</span>}
            <span className="num text-xs text-muted">{new Date(i.addedAt).toLocaleDateString(lang === 'he' ? 'he-IL' : 'en-GB')}</span>
            <Button kind="ghost" className="h-9" aria-label={`${t('admin.delete')} ${i.email}`} onClick={() => c.cloud!.admin.removeInvite(i.email).then(load, fail)}>{t('admin.delete')}</Button>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">{t('pilot.howTo')}</p>
    </section>
  );
}

/* ── Pilot feedback ── */
function FeedbackList() {
  const { t, lang } = useSettings();
  const c = useCloud();
  const [list, setList] = useState<Feedback[] | null>(null);
  const load = () => c.cloud!.admin.feedback().then(setList).catch(() => setList([]));
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const avg = list?.length ? list.reduce((a, f) => a + f.rating, 0) / list.length : 0;
  return (
    <section className="card flex flex-col gap-4 p-5" aria-labelledby="fbl-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="fbl-title" className="text-lg font-semibold">{t('admin.tab.feedback')} <span className="num text-sm font-normal text-muted">({list?.length ?? 0})</span></h2>
        {list && list.length > 0 && <p className="text-sm">{t('fb.average')} <span className="num font-bold">{avg.toFixed(1)}</span> <span className="text-amber-400" aria-hidden="true">★</span></p>}
      </div>
      {list?.length === 0 && <p className="text-sm text-muted">{t('fb.none')}</p>}
      <ul className="flex flex-col gap-3">
        {(list ?? []).map((f) => (
          <li key={f.id} className="rounded-xl border border-line p-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="text-base text-amber-400" aria-label={t('fb.stars', { count: f.rating })}>{'★'.repeat(f.rating)}<span className="text-muted">{'★'.repeat(5 - f.rating)}</span></span>
              <span dir="ltr">{f.email}</span>·<span>{t(f.screen === 'more' ? 'mnav.more' : ['privacy', 'terms', 'accessibility'].includes(f.screen) ? `legal.${f.screen}` : `nav.${f.screen}`)}</span>·<span className="num">v{f.version}</span>·<span className="num">{new Date(f.createdAt).toLocaleString(lang === 'he' ? 'he-IL' : 'en-GB')}</span>
            </div>
            {f.text && <p className="mt-2 whitespace-pre-wrap text-sm">{f.text}</p>}
            <Button kind="ghost" className="mt-1 h-8" onClick={() => void c.cloud!.admin.deleteFeedback(f.id).then(load)}>{t('admin.delete')}</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

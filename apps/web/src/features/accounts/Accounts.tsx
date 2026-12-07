/**
 * Accounts screen (manual only): balances computed by the engine from the opening balance
 * and the transactions, balance adjustment against the bank, add and delete, payday.
 */
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { accountBalance, toMinor, type ISODate } from '@finora/engine';
import { ACCOUNT_TYPES, LIQUID_TYPES, ValidationError, type AccountRow } from '@finora/data';
import { useSettings } from '../../app/settings.tsx';
import { rowName, useData } from '../../app/data.tsx';
import { LANGUAGES } from '../../i18n/index.ts';
import { todayLocal } from '../transactions/Transactions.tsx';

export function useBalances(asOf: ISODate) {
  const { accounts, transactions } = useData();
  return useMemo(() => {
    const list = accounts.map((a) => ({ account: a, balanceMinor: accountBalance(a.openingBalanceMinor, transactions, a.id, asOf, a.openingDate) }));
    const liquid = list.filter((x) => LIQUID_TYPES.has(x.account.type));
    return {
      list,
      liquidMinor: liquid.reduce((s, x) => s + x.balanceMinor, 0),
      totalMinor: list.reduce((s, x) => s + x.balanceMinor, 0),
      liquidIds: new Set(liquid.map((x) => x.account.id)),
      allChecked: liquid.length > 0 && liquid.every((x) => x.account.balanceCheckedAt),
    };
  }, [accounts, transactions, asOf]);
}

export function Accounts() {
  const { t, money } = useSettings();
  const today = todayLocal();
  const b = useBalances(today);
  return (
    <div className="flex flex-col gap-5">
      <p className="rounded-xl border border-line bg-track px-4 py-3 text-sm">{t('accounts.manualNote')}</p>
      <section className="grid gap-4 sm:grid-cols-2">
        <div className="card card-hover rise hero-glow p-5">
          <p className="text-sm text-muted">{t('accounts.available')}</p>
          <p className="num text-3xl font-bold">{money(b.liquidMinor)}</p>
          <p className="mt-1 text-xs text-muted">{t('accounts.availableHint')}</p>
        </div>
        <div className="card p-5">
          <p className="text-sm text-muted">{t('accounts.total')}</p>
          <p className="num text-3xl font-bold">{money(b.totalMinor)}</p>
        </div>
      </section>
      <ul className="grid gap-4 lg:grid-cols-2">
        {b.list.map((x) => <AccountCard key={x.account.id} account={x.account} balanceMinor={x.balanceMinor} />)}
      </ul>
      <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <AddAccount />
        <Payday />
      </div>
    </div>
  );
}

function AccountCard({ account, balanceMinor }: { account: AccountRow; balanceMinor: number }) {
  const { t, money, lang } = useSettings();
  const { store } = useData();
  const [mode, setMode] = useState<'view' | 'reconcile' | 'confirmDelete'>('view');
  const [actual, setActual] = useState('');
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const name = rowName(account, t);
  const dateFmt = new Intl.DateTimeFormat(LANGUAGES[lang].locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

  async function reconcile(e: FormEvent) {
    e.preventDefault();
    let minor: number;
    try { minor = toMinor(actual, account.currency); } catch { setMsg({ text: t('err.balance'), error: true }); return; }
    try {
      const adj = await store.reconcileAccount(account.id, minor, todayLocal());
      setMsg({ text: adj ? t('accounts.adjusted', { amount: money(adj.amountMinor) }) : t('accounts.noChange') });
      setMode('view');
      setActual('');
    } catch { setMsg({ text: t('err.save'), error: true }); }
  }

  async function remove() {
    try { await store.deleteAccount(account.id); }
    catch (err) { setMsg({ text: err instanceof ValidationError ? t(`err.${err.field}`) : t('err.save'), error: true }); setMode('view'); }
  }

  return (
    <li className="card card-hover rise flex flex-col gap-3 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{name}</p>
          <p className="text-xs text-muted">{t(`acc.type.${account.type}`)}</p>
        </div>
        <p className={`num text-xl font-bold ${balanceMinor < 0 ? 'text-neg' : ''}`}>{money(balanceMinor, account.currency)}</p>
      </div>
      <p className="text-xs text-muted">
        {account.balanceCheckedAt ? t('accounts.checked', { date: dateFmt.format(new Date(`${account.balanceCheckedAt}T12:00:00Z`)) }) : t('accounts.never')}
      </p>

      {mode === 'reconcile' && (
        <form onSubmit={reconcile} className="flex flex-col gap-2 rounded-xl bg-track p-3" noValidate>
          <label htmlFor={`rec-${account.id}`} className="text-sm font-semibold">{t('accounts.reconcileTitle')}</label>
          <p className="text-xs text-muted">{t('accounts.reconcileHint')}</p>
          <input id={`rec-${account.id}`} autoFocus inputMode="decimal" dir="ltr" value={actual} onChange={(e) => setActual(e.target.value)}
            className="input num" placeholder="0.00" aria-label={t('accounts.actual')} />
          <div className="flex gap-2">
            <button type="submit" className="h-11 rounded-[10px] bg-accent px-4 text-sm font-semibold text-on-accent">{t('accounts.saveBalance')}</button>
            <button type="button" onClick={() => setMode('view')} className="h-11 rounded-[10px] border border-line px-4 text-sm">{t('accounts.cancel')}</button>
          </div>
        </form>
      )}

      {mode === 'confirmDelete' && (
        <div role="alertdialog" aria-label={t('accounts.confirmDelete', { name })} className="flex flex-wrap items-center gap-2 rounded-xl bg-track p-3 text-sm">
          <span className="flex-1">{t('accounts.confirmDelete', { name })}</span>
          <button type="button" onClick={remove} className="h-11 rounded-[10px] bg-neg px-4 font-semibold text-white">{t('accounts.confirm')}</button>
          <button type="button" onClick={() => setMode('view')} className="h-11 rounded-[10px] border border-line px-4">{t('accounts.cancel')}</button>
        </div>
      )}

      {mode === 'view' && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setMsg(null); setActual(''); setMode('reconcile'); }} className="h-11 rounded-[10px] border border-line px-4 text-sm font-semibold">{t('accounts.reconcile')}</button>
          <button type="button" onClick={() => { setMsg(null); setMode('confirmDelete'); }} aria-label={t('accounts.delete', { name })}
            className="grid size-11 place-items-center rounded-[10px] text-muted hover:bg-track hover:text-neg">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></svg>
          </button>
        </div>
      )}
      <p role="status" aria-live="polite" className={`text-sm ${msg?.error ? 'text-neg' : 'text-pos'}`}>{msg?.text ?? ''}</p>
    </li>
  );
}

function AddAccount() {
  const { t } = useSettings();
  const { store } = useData();
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountRow['type']>('checking');
  const [opening, setOpening] = useState('');
  const [date, setDate] = useState<ISODate>(todayLocal);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    let minor = 0;
    if (opening.trim()) {
      try { minor = toMinor(opening, store.baseCurrency); } catch { setMsg({ text: t('err.balance'), error: true }); return; }
    }
    try {
      await store.addAccount({ name, type, openingBalanceMinor: minor, openingDate: date });
      setName(''); setOpening('');
      setMsg({ text: t('accounts.added') });
    } catch (err) {
      setMsg({ text: err instanceof ValidationError ? t(err.field === 'amount' ? 'err.balance' : `err.${err.field}`) : t('err.save'), error: true });
    }
  }

  return (
    <section className="card p-5" aria-labelledby="add-acc">
      <h2 id="add-acc" className="mb-4 text-lg font-semibold">{t('accounts.addTitle')}</h2>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <Field label={t('accounts.name')} id="acc-name" className="sm:col-span-2">
          <input id="acc-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="input" placeholder={t('accounts.namePlaceholder')} />
        </Field>
        <Field label={t('accounts.type')} id="acc-type">
          <select id="acc-type" value={type} onChange={(e) => setType(e.target.value as AccountRow['type'])} className="input">
            {ACCOUNT_TYPES.map((k) => <option key={k} value={k}>{t(`acc.type.${k}`)}</option>)}
          </select>
        </Field>
        <Field label={t('accounts.opening')} id="acc-open" hint={t('accounts.openingHint')}>
          <input id="acc-open" value={opening} onChange={(e) => setOpening(e.target.value)} inputMode="decimal" dir="ltr" className="input num" placeholder="0.00" />
        </Field>
        <Field label={t('accounts.openingDate')} id="acc-date">
          <input id="acc-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input num" />
        </Field>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button type="submit" className="h-11 rounded-[10px] bg-accent px-5 text-sm font-semibold text-on-accent">{t('accounts.add')}</button>
          <p role="status" aria-live="polite" className={`text-sm ${msg?.error ? 'text-neg' : 'text-pos'}`}>{msg?.text ?? ''}</p>
        </div>
      </form>
    </section>
  );
}

function Payday() {
  const { t } = useSettings();
  const { store, payDay } = useData();
  const [day, setDay] = useState<string>(payDay ? String(payDay) : '');
  const [saved, setSaved] = useState(false);
  useEffect(() => { if (payDay) setDay(String(payDay)); }, [payDay]); // data loads after the first render

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!day) return;
    await store.setSetting('payDay', Number(day));
    setSaved(true);
  }

  return (
    <section className="card p-5" aria-labelledby="payday">
      <h2 id="payday" className="mb-1 text-lg font-semibold">{t('payday.title')}</h2>
      <p className="mb-4 text-sm text-muted">{t('payday.hint')}</p>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <Field label={t('payday.label')} id="payday-day">
          <select id="payday-day" value={day} onChange={(e) => { setDay(e.target.value); setSaved(false); }} className="input w-40">
            <option value="">{t('payday.choose')}</option>
            {Array.from({ length: 31 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
          </select>
        </Field>
        <button type="submit" className="h-11 rounded-[10px] bg-accent px-5 text-sm font-semibold text-on-accent">{t('payday.save')}</button>
        <p role="status" aria-live="polite" className="text-sm text-pos">{saved ? t('payday.saved') : ''}</p>
      </form>
    </section>
  );
}

function Field({ label, id, hint, className = '', children }: { label: string; id: string; hint?: string; className?: string; children: ReactNode }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-xs font-medium text-muted">{label}</label>
      {children}
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

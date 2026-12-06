/**
 * Credit cards (manual only, no card numbers): limit use from future charges,
 * the next billing-day charge, add and delete.
 */
import { useMemo, useState, type FormEvent } from 'react';
import { nextPayday, toMinor } from '@finora/engine';
import { ValidationError, type CardRow } from '@finora/data';
import { useSettings } from '../../app/settings.tsx';
import { rowName, useData } from '../../app/data.tsx';
import { LANGUAGES } from '../../i18n/index.ts';
import { todayLocal } from '../../lib/today.ts';
import { Field, Status } from '../../ui/Field.tsx';

export function Cards() {
  const { t } = useSettings();
  const { cards } = useData();
  return (
    <div className="flex flex-col gap-5">
      <p className="rounded-xl border border-line bg-track px-4 py-3 text-sm">{t('cards.manualNote')}</p>
      {cards.length === 0
        ? <p className="card p-6 text-sm text-muted">{t('cards.empty')}</p>
        : <ul className="grid gap-4 lg:grid-cols-2">{cards.map((c) => <CardItem key={c.id} card={c} />)}</ul>}
      <AddCard />
    </div>
  );
}

function CardItem({ card }: { card: CardRow }) {
  const { t, money, lang } = useSettings();
  const { transactions, accounts, store } = useData();
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const today = todayLocal();
  const fmt = new Intl.DateTimeFormat(LANGUAGES[lang].locale, { day: 'numeric', month: 'long', timeZone: 'UTC' });

  const { futureMinor, nextDate, nextMinor } = useMemo(() => {
    const mine = transactions.filter((x) => x.cardId === card.id && x.chargeDate > today && x.amountMinor < 0);
    const next = nextPayday(today, card.billingDay);
    return {
      futureMinor: -mine.reduce((s, x) => s + x.amountMinor, 0),
      nextDate: next,
      nextMinor: -mine.filter((x) => x.chargeDate === next).reduce((s, x) => s + x.amountMinor, 0),
    };
  }, [transactions, card, today]);

  const used = card.limitMinor > 0 ? futureMinor / card.limitMinor : null;
  const pct = used === null ? 0 : Math.min(100, Math.round(used * 100));
  const barColor = used === null ? 'bg-accent' : used >= 0.9 ? 'bg-neg' : used >= 0.7 ? 'bg-warn' : 'bg-accent';
  const name = `${card.name}${card.last4 ? ` ·${card.last4}` : ''}`;

  async function remove() {
    try { await store.deleteCard(card.id); }
    catch (err) { setMsg({ text: err instanceof ValidationError ? t(`err.${err.field}`) : t('err.save'), error: true }); setConfirm(false); }
  }

  return (
    <li className="card card-hover rise flex flex-col gap-3 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{name}</p>
          <p className="text-xs text-muted">{t('cards.billingDayOf', { day: card.billingDay })} · {t('cards.chargedFrom', { account: rowName(accounts.find((a) => a.id === card.accountId), t) })}</p>
        </div>
        <div className="text-end">
          <p className="text-xs text-muted">{t('cards.nextCharge')}</p>
          <p className="num text-xl font-bold">{money(nextMinor)}</p>
          <p className="text-xs text-muted">{t('cards.nextChargeOn', { date: fmt.format(new Date(`${nextDate}T12:00:00Z`)) })}</p>
        </div>
      </div>
      <div>
        <div className="mb-1 flex justify-between text-xs text-muted">
          <span>{t('cards.used')}{used !== null ? ` ${Math.round(used * 100)}%` : ''}</span>
          <span className="num">{money(futureMinor)} / {money(card.limitMinor)}</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t('cards.used')}>
          <div className={`fill h-2 rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
        </div>
      </div>
      {confirm ? (
        <div role="alertdialog" aria-label={t('cards.confirmDelete', { name })} className="flex flex-wrap items-center gap-2 rounded-xl bg-track p-3 text-sm">
          <span className="flex-1">{t('cards.confirmDelete', { name })}</span>
          <button type="button" onClick={remove} className="h-11 rounded-[10px] bg-neg px-4 font-semibold text-white">{t('accounts.confirm')}</button>
          <button type="button" onClick={() => setConfirm(false)} className="h-11 rounded-[10px] border border-line px-4">{t('accounts.cancel')}</button>
        </div>
      ) : (
        <button type="button" onClick={() => { setMsg(null); setConfirm(true); }} aria-label={t('cards.delete', { name })}
          className="grid size-11 place-items-center self-end rounded-[10px] text-muted hover:bg-track hover:text-neg">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></svg>
        </button>
      )}
      <Status msg={msg} />
    </li>
  );
}

function AddCard() {
  const { t } = useSettings();
  const { accounts, store } = useData();
  const [name, setName] = useState('');
  const [last4, setLast4] = useState('');
  const [limit, setLimit] = useState('');
  const [day, setDay] = useState('10');
  const [accountId, setAccountId] = useState('checking');
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    let limitMinor = 0;
    if (limit.trim()) { try { limitMinor = toMinor(limit, store.baseCurrency); } catch { setMsg({ text: t('err.amount'), error: true }); return; } }
    try {
      await store.addCard({ name, last4, limitMinor, billingDay: Number(day), accountId });
      setName(''); setLast4(''); setLimit('');
      setMsg({ text: t('cards.added') });
    } catch (err) { setMsg({ text: err instanceof ValidationError ? t(`err.${err.field}`) : t('err.save'), error: true }); }
  }

  return (
    <section className="card rise p-5" aria-labelledby="add-card">
      <h2 id="add-card" className="mb-4 text-lg font-semibold">{t('cards.addTitle')}</h2>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" noValidate>
        <Field label={t('cards.name')} id="card-name">
          <input id="card-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="input" placeholder={t('cards.namePlaceholder')} />
        </Field>
        <Field label={t('cards.last4')} id="card-last4">
          <input id="card-last4" value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" dir="ltr" className="input num" placeholder="1234" autoComplete="off" />
        </Field>
        <Field label={t('cards.limit')} id="card-limit">
          <input id="card-limit" value={limit} onChange={(e) => setLimit(e.target.value)} inputMode="decimal" dir="ltr" className="input num" placeholder="0.00" />
        </Field>
        <Field label={t('cards.billingDay')} id="card-day">
          <select id="card-day" value={day} onChange={(e) => setDay(e.target.value)} className="input">
            {Array.from({ length: 31 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
          </select>
        </Field>
        <Field label={t('cards.account')} id="card-acc">
          <select id="card-acc" value={accountId} onChange={(e) => setAccountId(e.target.value)} className="input">
            {accounts.map((a) => <option key={a.id} value={a.id}>{rowName(a, t)}</option>)}
          </select>
        </Field>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-3">
          <button type="submit" className="h-11 rounded-[10px] bg-accent px-5 text-sm font-semibold text-on-accent">{t('cards.add')}</button>
          <Status msg={msg} />
        </div>
      </form>
    </section>
  );
}

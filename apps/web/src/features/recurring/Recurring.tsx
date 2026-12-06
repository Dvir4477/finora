/**
 * Recurring payments: rules that create planned transactions ahead (salary, rent, subscriptions).
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { toMinor, type Frequency } from '@finora/engine';
import { FREQUENCIES, ValidationError, type RecurringRuleRow } from '@finora/data';
import { useSettings } from '../../app/settings.tsx';
import { rowName, useData } from '../../app/data.tsx';
import { LANGUAGES } from '../../i18n/index.ts';
import { todayLocal } from '../../lib/today.ts';
import { Field, Status } from '../../ui/Field.tsx';

export function Recurring() {
  const { t } = useSettings();
  const { recurringRules } = useData();
  return (
    <div className="flex flex-col gap-5">
      <p className="rounded-xl border border-line bg-track px-4 py-3 text-sm">{t('rec.note')}</p>
      {recurringRules.length === 0
        ? <p className="card p-6 text-sm text-muted">{t('rec.empty')}</p>
        : <ul className="card rise divide-y divide-line px-5">{recurringRules.map((r) => <RuleItem key={r.id} rule={r} />)}</ul>}
      <AddRule />
    </div>
  );
}

function RuleItem({ rule }: { rule: RecurringRuleRow }) {
  const { t, money, lang } = useSettings();
  const { categories, transactions, cards, accounts, store } = useData();
  const [confirm, setConfirm] = useState(false);
  const today = todayLocal();
  const cat = categories.find((c) => c.id === rule.categoryId);
  const name = rule.description || rowName(cat, t);
  const next = useMemo(() => transactions.filter((x) => x.recurringRuleId === rule.id && x.txDate > today).map((x) => x.txDate).sort()[0], [transactions, rule.id, today]);
  const fmt = new Intl.DateTimeFormat(LANGUAGES[lang].locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const via = rule.cardId ? cards.find((c) => c.id === rule.cardId)?.name : rowName(accounts.find((a) => a.id === rule.accountId), t);

  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <span className="size-2.5 shrink-0 rounded-full" style={{ background: cat?.color }} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{name}</p>
        <p className="truncate text-xs text-muted">{t(`freq.${rule.frequency}`)} · {via} · {next ? t('rec.next', { date: fmt.format(new Date(`${next}T12:00:00Z`)) }) : t('rec.ended')}</p>
      </div>
      <p className={`num text-sm font-semibold ${rule.type === 'income' ? 'text-pos' : ''}`}>{rule.type === 'income' ? '+' : '−'}{money(rule.amountMinor)}</p>
      {confirm ? (
        <div role="alertdialog" aria-label={t('rec.confirmStop', { name })} className="flex w-full flex-wrap items-center gap-2 rounded-xl bg-track p-3 text-sm">
          <span className="flex-1">{t('rec.confirmStop', { name })}</span>
          <button type="button" onClick={() => void store.deleteRecurringRule(rule.id, today)} className="h-11 rounded-[10px] bg-neg px-4 font-semibold text-white">{t('rec.stopYes')}</button>
          <button type="button" onClick={() => setConfirm(false)} className="h-11 rounded-[10px] border border-line px-4">{t('accounts.cancel')}</button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} aria-label={t('rec.stop', { name })} className="grid size-11 place-items-center rounded-lg text-muted hover:bg-track hover:text-neg">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></svg>
        </button>
      )}
    </li>
  );
}

function AddRule() {
  const { t } = useSettings();
  const { categories, accounts, cards, store } = useData();
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [payment, setPayment] = useState('acc:checking');
  const [frequency, setFrequency] = useState<Frequency>('monthly');
  const [start, setStart] = useState(todayLocal);
  const [end, setEnd] = useState('');
  const [description, setDescription] = useState('');
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const options = categories.filter((c) => c.kind === kind);
  useEffect(() => { if (!options.some((c) => c.id === categoryId)) setCategoryId(options[0]?.id ?? ''); }, [kind, categories]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (kind === 'income' && payment.startsWith('card:')) setPayment('acc:checking'); }, [kind, payment]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    let amountMinor: number;
    try { amountMinor = toMinor(amount, store.baseCurrency); } catch { setMsg({ text: t('err.amount'), error: true }); return; }
    const [pk, pid] = payment.split(':');
    try {
      await store.addRecurringRule({ type: kind, amountMinor, categoryId, accountId: pk === 'acc' ? pid : 'checking', cardId: pk === 'card' ? pid : undefined,
        description, frequency, startDate: start, endDate: end || undefined }, todayLocal());
      setAmount(''); setDescription(''); setEnd('');
      setMsg({ text: t('rec.added') });
    } catch (err) { setMsg({ text: err instanceof ValidationError ? t(`err.${err.field}`) : t('err.save'), error: true }); }
  }

  const seg = (k: 'expense' | 'income') => `h-11 flex-1 rounded-[9px] text-sm font-semibold ${kind === k ? 'bg-card text-fg shadow-sm' : 'text-muted'}`;
  return (
    <section className="card rise p-5" aria-labelledby="add-rule">
      <h2 id="add-rule" className="mb-4 text-lg font-semibold">{t('rec.addTitle')}</h2>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" noValidate>
        <div role="radiogroup" aria-label={t('tx.type')} className="flex gap-1 rounded-xl bg-track p-1 sm:col-span-2 lg:col-span-3 lg:max-w-xs">
          <button type="button" role="radio" aria-checked={kind === 'expense'} className={seg('expense')} onClick={() => setKind('expense')}>{t('tx.expense')}</button>
          <button type="button" role="radio" aria-checked={kind === 'income'} className={seg('income')} onClick={() => setKind('income')}>{t('tx.income')}</button>
        </div>
        <Field label={t('tx.description')} id="rule-desc">
          <input id="rule-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={120} className="input" placeholder={t('rec.descriptionPlaceholder')} />
        </Field>
        <Field label={t('tx.amount')} id="rule-amount">
          <input id="rule-amount" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" dir="ltr" className="input num" placeholder="0.00" />
        </Field>
        <Field label={t('tx.category')} id="rule-cat">
          <select id="rule-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="input">
            {options.map((c) => <option key={c.id} value={c.id}>{rowName(c, t)}</option>)}
          </select>
        </Field>
        <Field label={t('pay.method')} id="rule-pay">
          <select id="rule-pay" value={payment} onChange={(e) => setPayment(e.target.value)} className="input">
            <optgroup label={t('pay.accountsGroup')}>{accounts.map((a) => <option key={a.id} value={`acc:${a.id}`}>{rowName(a, t)}</option>)}</optgroup>
            {kind === 'expense' && cards.length > 0 && <optgroup label={t('pay.cardsGroup')}>{cards.map((c) => <option key={c.id} value={`card:${c.id}`}>{c.name}</option>)}</optgroup>}
          </select>
        </Field>
        <Field label={t('rec.frequency')} id="rule-freq">
          <select id="rule-freq" value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)} className="input">
            {FREQUENCIES.map((f) => <option key={f} value={f}>{t(`freq.${f}`)}</option>)}
          </select>
        </Field>
        <Field label={t('rec.start')} id="rule-start">
          <input id="rule-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} className="input num" />
        </Field>
        <Field label={t('rec.end')} id="rule-end">
          <input id="rule-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="input num" />
        </Field>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-3">
          <button type="submit" className="h-11 rounded-[10px] bg-accent px-5 text-sm font-semibold text-on-accent">{t('rec.add')}</button>
          <Status msg={msg} />
        </div>
      </form>
    </section>
  );
}

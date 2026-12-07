/**
 * Transactions screen: quick add (target: a regular expense in about 5 seconds),
 * search, type filter, list grouped by day, delete with undo.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Icon } from '../../ui/Icon.tsx';
import { fromMinor, toMinor, type ISODate } from '@finora/engine';
import { todayLocal } from '../../lib/today.ts';
import { ValidationError, type TransactionRow } from '@finora/data';
import { useSettings } from '../../app/settings.tsx';
import { rowName, useData } from '../../app/data.tsx';
import { LANGUAGES } from '../../i18n/index.ts';

type Kind = 'expense' | 'income';
const PAGE = 200;

export { todayLocal } from '../../lib/today.ts';

export function Transactions() {
  return (
    <div className="flex flex-col gap-5">
      <QuickAdd />
      <TransactionList />
    </div>
  );
}

function QuickAdd() {
  const { t } = useSettings();
  const { categories, accounts, cards, store } = useData();
  const [mode, setMode] = useState<Kind | 'transfer'>('expense');
  const kind: Kind = mode === 'income' ? 'income' : 'expense';
  const transfer = mode === 'transfer';
  const [fromId, setFromId] = useState('checking');
  const [toId, setToId] = useState('cash');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [payment, setPayment] = useState('acc:checking'); // 'acc:<id>' or 'card:<id>'
  const [installments, setInstallments] = useState('1');
  const [date, setDate] = useState<ISODate>(todayLocal);
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [savedAt, setSavedAt] = useState(0);
  const amountRef = useRef<HTMLInputElement>(null);

  const options = categories.filter((c) => c.kind === kind);
  // Keep a valid category selected when the type changes.
  useEffect(() => {
    if (!options.some((c) => c.id === categoryId)) setCategoryId(options[0]?.id ?? '');
  }, [kind, categories]); // eslint-disable-line react-hooks/exhaustive-deps

  const [payKind, payId] = payment.split(':') as ['acc' | 'card', string];
  const byCard = payKind === 'card' && mode === 'expense';
  // Income never goes on a card.
  useEffect(() => { if (kind === 'income' && payKind === 'card') setPayment('acc:checking'); }, [kind, payKind]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    let amountMinor: number;
    try { amountMinor = toMinor(amount, store.baseCurrency); } catch { setError(t('err.amount')); amountRef.current?.focus(); return; }
    try {
      if (transfer) {
        await store.addTransfer({ fromAccountId: fromId, toAccountId: toId, amountMinor, date, description });
        setAmount(''); setDescription(''); setSaved(true); setSavedAt(Date.now()); amountRef.current?.focus();
        return;
      }
      await store.addTransaction({
        type: kind, amountMinor, txDate: date, categoryId, description,
        accountId: byCard ? 'checking' : payId,
        cardId: byCard ? payId : undefined,
        installments: byCard ? Number(installments) || 1 : undefined,
      });
      // Keep type, category, payment method and date: the next entry is usually similar.
      setAmount('');
      setDescription('');
      setInstallments('1');
      setSaved(true);
      setSavedAt(Date.now());
      amountRef.current?.focus();
    } catch (err) {
      setError(err instanceof ValidationError ? t(`err.${err.field === 'type' ? 'save' : err.field}`) : t('err.save'));
    }
  }

  const seg = (k: Kind | 'transfer') =>
    `h-11 flex-1 rounded-[9px] px-2 text-sm font-semibold ${mode === k ? 'bg-card text-fg shadow-sm' : 'text-muted'}`;

  return (
    <section className="card rise p-5 md:p-6" aria-labelledby="qa-title">
      <h2 id="qa-title" className="mb-4 text-lg font-semibold">{t('tx.addTitle')}</h2>
      <form onSubmit={submit} className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]" noValidate>
        <div role="radiogroup" aria-label={t('tx.type')} className="flex gap-1 rounded-xl bg-track p-1 md:col-span-3 md:max-w-sm">
          <button type="button" role="radio" aria-checked={mode === 'expense'} className={seg('expense')} onClick={() => setMode('expense')}>{t('tx.expense')}</button>
          <button type="button" role="radio" aria-checked={mode === 'income'} className={seg('income')} onClick={() => setMode('income')}>{t('tx.income')}</button>
          <button type="button" role="radio" aria-checked={transfer} className={seg('transfer')} onClick={() => setMode('transfer')}>{t('tx.transfer')}</button>
        </div>

        <Field label={t('tx.amount')} htmlFor="qa-amount">
          <input id="qa-amount" ref={amountRef} autoFocus inputMode="decimal" autoComplete="off" value={amount}
            onChange={(e) => setAmount(e.target.value)} aria-invalid={error === t('err.amount')}
            className="input num text-lg font-semibold" placeholder="0.00" dir="ltr" />
        </Field>
        {transfer ? (<>
          <Field label={t('tx.from')} htmlFor="qa-from">
            <select id="qa-from" value={fromId} onChange={(e) => setFromId(e.target.value)} className="input">
              {accounts.map((a) => <option key={a.id} value={a.id}>{rowName(a, t)}</option>)}
            </select>
          </Field>
          <Field label={t('tx.to')} htmlFor="qa-to">
            <select id="qa-to" value={toId} onChange={(e) => setToId(e.target.value)} className="input">
              {accounts.map((a) => <option key={a.id} value={a.id}>{rowName(a, t)}</option>)}
            </select>
          </Field>
        </>) : (<>
        <Field label={t('tx.category')} htmlFor="qa-cat">
          <select id="qa-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="input">
            {options.map((c) => <option key={c.id} value={c.id}>{rowName(c, t)}</option>)}
          </select>
        </Field>
        <Field label={t('pay.method')} htmlFor="qa-acc">
          <select id="qa-acc" value={payment} onChange={(e) => setPayment(e.target.value)} className="input">
            <optgroup label={t('pay.accountsGroup')}>
              {accounts.map((a) => <option key={a.id} value={`acc:${a.id}`}>{rowName(a, t)}</option>)}
            </optgroup>
            {kind === 'expense' && cards.length > 0 && (
              <optgroup label={t('pay.cardsGroup')}>
                {cards.map((c) => <option key={c.id} value={`card:${c.id}`}>{c.name}{c.last4 ? ` ·${c.last4}` : ''}</option>)}
              </optgroup>
            )}
          </select>
        </Field>
        </>)}
        {byCard && (
          <Field label={t('tx.installments')} htmlFor="qa-inst">
            <input id="qa-inst" type="number" min={1} max={36} inputMode="numeric" value={installments}
              onChange={(e) => setInstallments(e.target.value)} className="input num" dir="ltr" />
          </Field>
        )}
        <Field label={t('tx.date')} htmlFor="qa-date">
          <input id="qa-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input num" required />
        </Field>
        <Field label={t('tx.description')} htmlFor="qa-desc" className={byCard ? '' : 'md:col-span-2'}>
          <input id="qa-desc" value={description} onChange={(e) => setDescription(e.target.value)} className="input"
            placeholder={t('tx.descriptionPlaceholder')} maxLength={120} autoComplete="off" />
        </Field>

        <div className="flex flex-wrap items-center gap-3 md:col-span-3">
          <button type="submit" className="h-11 rounded-[10px] bg-accent px-6 text-sm font-semibold text-on-accent">{t('tx.save')}</button>
          <p role="status" aria-live="polite" className={`flex items-center gap-1.5 text-sm ${error ? 'text-neg' : 'text-pos'}`}>
            {saved && !error && <span key={savedAt} className="pop grid size-5 place-items-center rounded-full bg-pos text-bg"><Icon name="check" size={13} strokeWidth={3} /></span>}
            {error ?? (saved ? t(transfer ? 'tx.transferSaved' : 'tx.saved') : '')}
          </p>
        </div>
      </form>
    </section>
  );
}

function TransactionList() {
  const { t, lang, money } = useSettings();
  const { transactions, categories, accounts, cards, store } = useData();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | Kind>('all');
  const [limit, setLimit] = useState(PAGE);
  const [undo, setUndo] = useState<{ ids: string[]; count: number; transfer: boolean } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const legs = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const x of transactions) if (x.transferGroupId) m.set(x.transferGroupId, [...(m.get(x.transferGroupId) ?? []), x.accountId]);
    return m;
  }, [transactions]);
  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const today = todayLocal();
  const shortDate = new Intl.DateTimeFormat(LANGUAGES[lang].locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const locale = LANGUAGES[lang].locale;

  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const accById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (filter !== 'all' && tx.type !== filter) return false;
      if (!q) return true;
      const hay = `${tx.description ?? ''} ${tx.type === 'adjustment' ? t('tx.adjustment') : rowName(catById.get(tx.categoryId ?? ''), t)}`.toLowerCase();
      return hay.includes(q);
    });
  }, [transactions, query, filter, catById, t]);

  const groups = useMemo(() => {
    const out: { date: ISODate; items: typeof rows }[] = [];
    for (const tx of rows.slice(0, limit)) {
      const last = out.at(-1);
      if (last && last.date === tx.txDate) last.items.push(tx); else out.push({ date: tx.txDate, items: [tx] });
    }
    return out;
  }, [rows, limit]);

  const dayFmt = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const dayLabel = (d: ISODate) => dayFmt.format(new Date(`${d}T12:00:00Z`));

  async function remove(id: string, transfer: boolean) {
    const count = await store.deleteTransactions([id]);
    setUndo({ ids: [id], count, transfer });
  }

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 8000);
    return () => clearTimeout(timer);
  }, [undo]);

  return (
    <section className="card rise p-5 md:p-6" style={{ '--i': 1 } as CSSProperties} aria-labelledby="list-title">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="list-title" className="text-lg font-semibold">{t('tx.title')}</h2>
          <p className="text-xs text-muted">{t('tx.count', { count: rows.length })}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }}
            aria-label={t('tx.search')} placeholder={t('tx.search')} className="input w-64 max-w-full" />
          <select value={filter} onChange={(e) => setFilter(e.target.value as 'all' | Kind)} aria-label={t('tx.filterLabel')} className="input w-auto">
            <option value="all">{t('tx.filterAll')}</option>
            <option value="expense">{t('tx.expense')}</option>
            <option value="income">{t('tx.income')}</option>
          </select>
        </div>
      </div>

      {transactions.length === 0 ? (
        <div className="rounded-xl bg-track px-5 py-8 text-center">
          <p className="font-semibold">{t('tx.emptyTitle')}</p>
          <p className="mt-1 text-sm text-muted">{t('tx.emptyBody')}</p>
        </div>
      ) : rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">{t('tx.noResults')}</p>
      ) : (
        <div className="flex flex-col gap-5">
          {groups.map((g, gi) => (
            <div key={g.date} className={gi < 8 ? 'rise' : ''} style={{ '--i': gi + 2 } as CSSProperties}>
              <h3 className="mb-1 text-xs font-semibold text-muted">{dayLabel(g.date)}</h3>
              <ul className="divide-y divide-line">
                {g.items.map((tx) => {
                  const cat = catById.get(tx.categoryId ?? '');
                  const adj = tx.type === 'adjustment';
                  const isTransfer = tx.type === 'transfer';
                  const other = isTransfer ? (legs.get(tx.transferGroupId ?? '') ?? []).find((a) => a !== tx.accountId) : undefined;
                  const transferLabel = isTransfer ? t(tx.amountMinor < 0 ? 'tx.transferTo' : 'tx.transferFrom', { account: rowName(accById.get(other ?? ''), t) }) : '';
                  const name = adj ? t('tx.adjustment') : isTransfer ? tx.description || transferLabel : tx.description || rowName(cat, t);
                  const editable = tx.type === 'income' || tx.type === 'expense';
                  const income = tx.amountMinor > 0;
                  return (
                    <li key={tx.id} className={`-mx-2 rounded-lg px-2 py-2.5 transition-colors hover:bg-track/50 ${Date.now() - Date.parse(tx.createdAt) < 2500 ? 'flash' : ''}`}>
                      <div className="flex items-center gap-3">
                      <span className={`size-2.5 shrink-0 rounded-full ${adj ? 'border border-muted' : ''}`} style={{ background: adj ? 'transparent' : cat?.color }} aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">{name}</p>
                        <p className="truncate text-xs text-muted">
                          {isTransfer ? (tx.description ? `${transferLabel} · ` : '') : tx.description ? `${rowName(cat, t)} · ` : ''}
                          {tx.cardId ? cardById.get(tx.cardId)?.name ?? '' : rowName(accById.get(tx.accountId), t)}
                          {tx.installmentN ? ` · ${t('tx.installmentOf', { n: tx.installmentN, count: tx.installmentCount ?? 0 })}` : ''}
                          {tx.cardId && !tx.installmentN && tx.chargeDate > today ? ` · ${t('tx.chargesOn', { date: shortDate.format(new Date(`${tx.chargeDate}T12:00:00Z`)) })}` : ''}
                        </p>
                      </div>
                      {tx.status === 'planned' && <span className="rounded-full border border-dashed border-muted px-2 py-0.5 text-[11px] text-muted">{t('tx.planned')}</span>}
                      <p className={`num text-sm font-semibold ${adj || tx.status === 'planned' ? 'text-muted' : income ? 'text-pos' : ''}`}>{income ? '+' : '−'}{money(Math.abs(tx.amountMinor), tx.currency)}</p>
                      {editable && (
                        <button type="button" onClick={() => setEditing(editing === tx.id ? null : tx.id)} aria-label={t('tx.edit', { name })} aria-expanded={editing === tx.id}
                          className="grid size-11 place-items-center rounded-lg text-muted hover:bg-track hover:text-fg">
                          <Icon name="edit" size={16} />
                        </button>
                      )}
                      <button type="button" onClick={() => remove(tx.id, isTransfer)} aria-label={t('tx.delete', { name })}
                        className="grid size-11 place-items-center rounded-lg text-muted hover:bg-track hover:text-neg">
                        <Icon name="trash" size={16} />
                      </button>
                      </div>
                      {editing === tx.id && <EditRow tx={tx} onDone={() => setEditing(null)} />}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {rows.length > limit && (
            <button type="button" onClick={() => setLimit(limit + PAGE)} className="h-11 rounded-[10px] border border-line text-sm">{t('tx.showMore')}</button>
          )}
        </div>
      )}

      <p className="mt-5 text-xs text-muted">{t('tx.localNote')}</p>

      {undo && (
        <div role="status" key={undo.ids[0]} className="toast fixed bottom-24 start-1/2 z-20 flex items-center gap-4 rounded-xl bg-fg px-4 py-3 text-sm text-bg shadow-lg md:bottom-8">
          <span>{undo.transfer ? t('tx.deletedTransfer') : undo.count > 1 ? t('tx.deletedPlan', { count: undo.count }) : t('tx.deleted')}</span>
          <button type="button" className="font-semibold underline" onClick={() => { void store.restoreTransactions(undo.ids); setUndo(null); }}>{t('tx.undo')}</button>
        </div>
      )}
    </section>
  );
}

/** Inline editor under a row. Installments: category and description only (applies to the whole plan). */
function EditRow({ tx, onDone }: { tx: TransactionRow; onDone: () => void }) {
  const { t } = useSettings();
  const { categories, accounts, store } = useData();
  const plan = Boolean(tx.installmentPlanId);
  const [amount, setAmount] = useState(fromMinor(Math.abs(tx.amountMinor), tx.currency));
  const [date, setDate] = useState(tx.txDate);
  const [categoryId, setCategoryId] = useState(tx.categoryId ?? '');
  const [accountId, setAccountId] = useState(tx.accountId);
  const [description, setDescription] = useState(tx.description ?? '');
  const [error, setError] = useState<string | null>(null);
  const kind = tx.type === 'income' ? 'income' : 'expense';

  async function save(e: FormEvent) {
    e.preventDefault();
    let amountMinor: number | undefined;
    if (!plan) { try { amountMinor = toMinor(amount, tx.currency); } catch { setError(t('err.amount')); return; } }
    try {
      await store.updateTransaction(tx.id, plan ? { categoryId, description } : { amountMinor, txDate: date, categoryId, description, accountId: tx.cardId ? undefined : accountId });
      onDone();
    } catch (err) { setError(err instanceof ValidationError ? t(`err.${err.field}`) : t('err.save')); }
  }

  return (
    <form onSubmit={save} className="pop mt-2 grid gap-3 rounded-xl border border-line bg-bg p-3 sm:grid-cols-2" aria-label={t('tx.editTitle')} noValidate>
      {plan && <p className="text-xs text-muted sm:col-span-2">{t('tx.planOnly')}</p>}
      {!plan && (
        <Field label={t('tx.amount')} htmlFor={`ed-amt-${tx.id}`}>
          <input id={`ed-amt-${tx.id}`} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" dir="ltr" className="input num" autoFocus />
        </Field>
      )}
      {!plan && (
        <Field label={t('tx.date')} htmlFor={`ed-date-${tx.id}`}>
          <input id={`ed-date-${tx.id}`} type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input num" />
        </Field>
      )}
      <Field label={t('tx.category')} htmlFor={`ed-cat-${tx.id}`}>
        <select id={`ed-cat-${tx.id}`} value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="input">
          {categories.filter((c) => c.kind === kind).map((c) => <option key={c.id} value={c.id}>{rowName(c, t)}</option>)}
        </select>
      </Field>
      {!plan && !tx.cardId && (
        <Field label={t('tx.account')} htmlFor={`ed-acc-${tx.id}`}>
          <select id={`ed-acc-${tx.id}`} value={accountId} onChange={(e) => setAccountId(e.target.value)} className="input">
            {accounts.map((a) => <option key={a.id} value={a.id}>{rowName(a, t)}</option>)}
          </select>
        </Field>
      )}
      <Field label={t('tx.description')} htmlFor={`ed-desc-${tx.id}`} className="sm:col-span-2">
        <input id={`ed-desc-${tx.id}`} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={120} className="input" />
      </Field>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <button type="submit" className="h-11 rounded-[10px] bg-accent px-4 text-sm font-semibold text-on-accent">{t('tx.saveChanges')}</button>
        <button type="button" onClick={onDone} className="h-11 rounded-[10px] border border-line px-4 text-sm">{t('tx.cancel')}</button>
        {error && <p role="alert" className="text-sm text-neg">{error}</p>}
      </div>
    </form>
  );
}

function Field({ label, htmlFor, className = '', children }: { label: string; htmlFor: string; className?: string; children: ReactNode }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <label htmlFor={htmlFor} className="text-xs font-medium text-muted">{label}</label>
      {children}
    </div>
  );
}

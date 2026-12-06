/**
 * Transactions screen: quick add (target: a regular expense in about 5 seconds),
 * search, type filter, list grouped by day, delete with undo.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { makeDate, toMinor, type ISODate } from '@finora/engine';
import { ValidationError } from '@finora/data';
import { useSettings } from '../../app/settings.tsx';
import { rowName, useData } from '../../app/data.tsx';
import { LANGUAGES } from '../../i18n/index.ts';

type Kind = 'expense' | 'income';
const PAGE = 200;

/** Today in the user's own time zone, as YYYY-MM-DD. */
export function todayLocal(): ISODate {
  const d = new Date();
  return makeDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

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
  const { categories, accounts, store } = useData();
  const [kind, setKind] = useState<Kind>('expense');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('checking');
  const [date, setDate] = useState<ISODate>(todayLocal);
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);

  const options = categories.filter((c) => c.kind === kind);
  // Keep a valid category selected when the type changes.
  useEffect(() => {
    if (!options.some((c) => c.id === categoryId)) setCategoryId(options[0]?.id ?? '');
  }, [kind, categories]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    let amountMinor: number;
    try { amountMinor = toMinor(amount, store.baseCurrency); } catch { setError(t('err.amount')); amountRef.current?.focus(); return; }
    try {
      await store.addTransaction({ type: kind, amountMinor, txDate: date, categoryId, accountId, description });
      // Keep type, category, account and date: the next entry is usually similar.
      setAmount('');
      setDescription('');
      setSaved(true);
      amountRef.current?.focus();
    } catch (err) {
      setError(err instanceof ValidationError ? t(`err.${err.field === 'type' ? 'save' : err.field}`) : t('err.save'));
    }
  }

  const seg = (k: Kind) =>
    `h-11 flex-1 rounded-[9px] text-sm font-semibold ${kind === k ? 'bg-card text-fg shadow-sm' : 'text-muted'}`;

  return (
    <section className="card p-5 md:p-6" aria-labelledby="qa-title">
      <h2 id="qa-title" className="mb-4 text-lg font-semibold">{t('tx.addTitle')}</h2>
      <form onSubmit={submit} className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]" noValidate>
        <div role="radiogroup" aria-label={t('tx.type')} className="flex gap-1 rounded-xl bg-track p-1 md:col-span-3 md:max-w-xs">
          <button type="button" role="radio" aria-checked={kind === 'expense'} className={seg('expense')} onClick={() => setKind('expense')}>{t('tx.expense')}</button>
          <button type="button" role="radio" aria-checked={kind === 'income'} className={seg('income')} onClick={() => setKind('income')}>{t('tx.income')}</button>
        </div>

        <Field label={t('tx.amount')} htmlFor="qa-amount">
          <input id="qa-amount" ref={amountRef} autoFocus inputMode="decimal" autoComplete="off" value={amount}
            onChange={(e) => setAmount(e.target.value)} aria-invalid={error === t('err.amount')}
            className="input num text-lg font-semibold" placeholder="0.00" dir="ltr" />
        </Field>
        <Field label={t('tx.category')} htmlFor="qa-cat">
          <select id="qa-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="input">
            {options.map((c) => <option key={c.id} value={c.id}>{rowName(c, t)}</option>)}
          </select>
        </Field>
        <Field label={t('tx.account')} htmlFor="qa-acc">
          <select id="qa-acc" value={accountId} onChange={(e) => setAccountId(e.target.value)} className="input">
            {accounts.map((a) => <option key={a.id} value={a.id}>{rowName(a, t)}</option>)}
          </select>
        </Field>
        <Field label={t('tx.date')} htmlFor="qa-date">
          <input id="qa-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input num" required />
        </Field>
        <Field label={t('tx.description')} htmlFor="qa-desc" className="md:col-span-2">
          <input id="qa-desc" value={description} onChange={(e) => setDescription(e.target.value)} className="input"
            placeholder={t('tx.descriptionPlaceholder')} maxLength={120} autoComplete="off" />
        </Field>

        <div className="flex flex-wrap items-center gap-3 md:col-span-3">
          <button type="submit" className="h-11 rounded-[10px] bg-accent px-6 text-sm font-semibold text-on-accent">{t('tx.save')}</button>
          <p role="status" aria-live="polite" className={`text-sm ${error ? 'text-neg' : 'text-pos'}`}>{error ?? (saved ? t('tx.saved') : '')}</p>
        </div>
      </form>
    </section>
  );
}

function TransactionList() {
  const { t, lang, money } = useSettings();
  const { transactions, categories, accounts, store } = useData();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | Kind>('all');
  const [limit, setLimit] = useState(PAGE);
  const [undoIds, setUndoIds] = useState<string[] | null>(null);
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

  async function remove(id: string) {
    await store.deleteTransactions([id]);
    setUndoIds([id]);
  }

  useEffect(() => {
    if (!undoIds) return;
    const timer = setTimeout(() => setUndoIds(null), 8000);
    return () => clearTimeout(timer);
  }, [undoIds]);

  return (
    <section className="card p-5 md:p-6" aria-labelledby="list-title">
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
          {groups.map((g) => (
            <div key={g.date}>
              <h3 className="mb-1 text-xs font-semibold text-muted">{dayLabel(g.date)}</h3>
              <ul className="divide-y divide-line">
                {g.items.map((tx) => {
                  const cat = catById.get(tx.categoryId ?? '');
                  const adj = tx.type === 'adjustment';
                  const name = adj ? t('tx.adjustment') : tx.description || rowName(cat, t);
                  const income = tx.amountMinor > 0;
                  return (
                    <li key={tx.id} className="flex items-center gap-3 py-2.5">
                      <span className={`size-2.5 shrink-0 rounded-full ${adj ? 'border border-muted' : ''}`} style={{ background: adj ? 'transparent' : cat?.color }} aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">{name}</p>
                        <p className="truncate text-xs text-muted">{tx.description ? `${rowName(cat, t)} · ` : ''}{rowName(accById.get(tx.accountId), t)}</p>
                      </div>
                      <p className={`num text-sm font-semibold ${adj ? 'text-muted' : income ? 'text-pos' : ''}`}>{income ? '+' : '−'}{money(Math.abs(tx.amountMinor), tx.currency)}</p>
                      <button type="button" onClick={() => remove(tx.id)} aria-label={t('tx.delete', { name })}
                        className="grid size-11 place-items-center rounded-lg text-muted hover:bg-track hover:text-neg">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></svg>
                      </button>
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

      {undoIds && (
        <div role="status" className="fixed bottom-24 start-1/2 z-20 flex -translate-x-1/2 items-center gap-4 rounded-xl bg-fg px-4 py-3 text-sm text-bg shadow-lg rtl:translate-x-1/2 md:bottom-8">
          <span>{t('tx.deleted')}</span>
          <button type="button" className="font-semibold underline" onClick={() => { void store.restoreTransactions(undoIds); setUndoIds(null); }}>{t('tx.undo')}</button>
        </div>
      )}
    </section>
  );
}

function Field({ label, htmlFor, className = '', children }: { label: string; htmlFor: string; className?: string; children: ReactNode }) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={htmlFor} className="text-xs font-medium text-muted">{label}</label>
      {children}
    </div>
  );
}

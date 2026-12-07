/**
 * Import wizard: choose a file → check the guessed columns → preview with duplicates and errors → import.
 * Everything happens in the browser. A whole import can be undone in one step.
 */
import { useEffect, useMemo, useState, type ChangeEvent, type CSSProperties } from 'react';
import {
  readTable, findHeaderRow, guessMapping, buildRows, rowHashes, suggestCategory, learnCategories, type Mapping, type Table,
} from '@finora/data/import';
import { useSettings } from '../../app/settings.tsx';
import { rowName, useData } from '../../app/data.tsx';
import { LANGUAGES } from '../../i18n/index.ts';
import { Field, Status } from '../../ui/Field.tsx';
import { Icon } from '../../ui/Icon.tsx';

const PREVIEW = 50;

interface Loaded { fileName: string; table: Table; existing: Set<string> }

export function ImportWizard() {
  const { t } = useSettings();
  const { store } = useData();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [result, setResult] = useState<{ batchId: string; added: number; duplicates: number } | null>(null);

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    setMsg(null); setResult(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const table = await readTable(file.name, new Uint8Array(await file.arrayBuffer()));
      if (table.length < 2) { setMsg({ text: t('imp.empty'), error: true }); return; }
      setLoaded({ fileName: file.name, table, existing: await store.importedHashes() });
    } catch { setMsg({ text: t('imp.badFile'), error: true }); }
  }

  return (
    <section className="card card-hover rise flex flex-col gap-4 p-5 lg:col-span-2" style={{ '--i': 2 } as CSSProperties} aria-labelledby="imp-title">
      <div>
        <h2 id="imp-title" className="text-lg font-semibold">{t('imp.title')}</h2>
        <p className="text-sm text-muted">{t('imp.body')}</p>
      </div>
      {result ? (
        <ImportResult result={result} onAgain={() => { setResult(null); setLoaded(null); }} />
      ) : loaded ? (
        <MapAndPreview loaded={loaded} onBack={() => setLoaded(null)} onDone={(r) => { setResult(r); setLoaded(null); }} />
      ) : (
        <label className="flex h-11 cursor-pointer items-center gap-2 self-start rounded-[10px] bg-accent px-5 text-sm font-semibold text-on-accent focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
          <Icon name="upload" size={16} />{t('imp.choose')}
          <input type="file" accept=".csv,.xlsx,.xls,.txt,.html,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={pick} className="sr-only" />
        </label>
      )}
      <Status msg={msg} />
      <ImportHistory />
    </section>
  );
}

function MapAndPreview({ loaded, onBack, onDone }: { loaded: Loaded; onBack: () => void; onDone: (r: { batchId: string; added: number; duplicates: number }) => void }) {
  const { t, money, lang } = useSettings();
  const { accounts, cards, categories, transactions, store } = useData();
  const { table } = loaded;
  const [headerRow, setHeaderRow] = useState(() => findHeaderRow(table));
  const header = table[headerRow] ?? [];
  const guessed = useMemo(() => guessMapping(header), [header]);
  const [map, setMap] = useState<Partial<Mapping>>(guessed);
  const [split, setSplit] = useState(guessed.amount === undefined && (guessed.debit !== undefined || guessed.credit !== undefined));
  const [target, setTarget] = useState(cards.length && /אשראי|כרטיס|card|visa|ויזה|מאסטר|isracard|ישראכרט|max|כאל|cal/i.test(loaded.fileName) ? `card:${cards[0].id}` : 'acc:checking');
  const isCard = target.startsWith('card:');
  const [invert, setInvert] = useState(isCard);
  const [monthFirst, setMonthFirst] = useState(false);
  const [overrides, setOverrides] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fullMap: Mapping | null = map.date !== undefined && map.description !== undefined && (split ? map.debit !== undefined || map.credit !== undefined : map.amount !== undefined)
    ? { date: map.date, description: map.description, chargeDate: map.chargeDate, ...(split ? { debit: map.debit, credit: map.credit } : { amount: map.amount }) } : null;

  const kinds = useMemo(() => new Map(categories.map((c) => [c.id, c.kind])), [categories]);
  const learned = useMemo(() => learnCategories(transactions), [transactions]);
  const parsed = useMemo(() => (fullMap ? buildRows(table, headerRow, fullMap, { invert: !split && invert, monthFirst }) : []), [table, headerRow, fullMap?.date, fullMap?.description, fullMap?.chargeDate, fullMap?.amount, fullMap?.debit, fullMap?.credit, split, invert, monthFirst]); // eslint-disable-line react-hooks/exhaustive-deps
  const ok = parsed.filter((r) => r.status === 'ok');
  const hashes = useMemo(() => rowHashes(target, ok), [target, parsed]); // eslint-disable-line react-hooks/exhaustive-deps
  const items = ok.map((r, i) => {
    const kind = r.amountMinor! < 0 || isCard ? 'expense' : 'income';
    return { ...r, hash: hashes[i], dup: loaded.existing.has(hashes[i]), categoryId: overrides[r.line] ?? suggestCategory(r.description, kind, learned, kinds), kind };
  });
  const fresh = items.filter((x) => !x.dup);
  const errors = parsed.filter((r) => r.status === 'error');
  const skipped = parsed.filter((r) => r.status === 'skipped').length;
  const dateFmt = new Intl.DateTimeFormat(LANGUAGES[lang].locale, { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' });

  const colSelect = (key: keyof Mapping, label: string, optional = false) => (
    <Field label={label} id={`imp-${key}`}>
      <select id={`imp-${key}`} value={map[key] ?? ''} onChange={(e) => setMap({ ...map, [key]: e.target.value === '' ? undefined : Number(e.target.value) })} className="input">
        {optional || map[key] === undefined ? <option value="">{t('imp.none')}</option> : null}
        {header.map((h, i) => <option key={i} value={i}>{h || `#${i + 1}`}</option>)}
      </select>
    </Field>
  );

  async function go() {
    setBusy(true); setError(null);
    const label = isCard ? cards.find((c) => `card:${c.id}` === target)?.name ?? '' : rowName(accounts.find((a) => `acc:${a.id}` === target), t);
    try {
      const r = await store.importTransactions(
        fresh.map((x) => ({ txDate: x.txDate!, chargeDate: x.chargeDate, description: x.description, amountMinor: x.amountMinor!, categoryId: x.categoryId, hash: x.hash })),
        isCard ? { cardId: target.slice(5) } : { accountId: target.slice(4) }, loaded.fileName, label);
      onDone(r);
    } catch { setError(t('err.import')); } finally { setBusy(false); }
  }

  return (
    <div className="pop flex min-w-0 flex-col gap-5">
      <div className="flex items-center gap-2 text-sm"><Icon name="file" size={16} className="text-muted" /><span className="font-medium">{loaded.fileName}</span></div>
      <h3 className="text-base font-semibold">{t('imp.step2')}</h3>
      <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t('imp.target')} id="imp-target">
          <select id="imp-target" value={target} onChange={(e) => { setTarget(e.target.value); setInvert(e.target.value.startsWith('card:')); }} className="input">
            <optgroup label={t('pay.accountsGroup')}>{accounts.map((a) => <option key={a.id} value={`acc:${a.id}`}>{rowName(a, t)}</option>)}</optgroup>
            {cards.length > 0 && <optgroup label={t('pay.cardsGroup')}>{cards.map((c) => <option key={c.id} value={`card:${c.id}`}>{c.name}</option>)}</optgroup>}
          </select>
        </Field>
        <Field label={t('imp.headerRow')} id="imp-header">
          <select id="imp-header" value={headerRow} onChange={(e) => { const h = Number(e.target.value); setHeaderRow(h); setMap(guessMapping(table[h] ?? [])); }} className="input">
            {table.slice(0, 30).map((r, i) => <option key={i} value={i}>{`${i + 1}: ${r.filter(Boolean).slice(0, 3).join(' · ').slice(0, 40)}`}</option>)}
          </select>
        </Field>
        {colSelect('date', t('imp.col.date'))}
        {colSelect('description', t('imp.col.description'))}
        {colSelect('chargeDate', t('imp.col.chargeDate'), true)}
        <Field label={t('imp.amountMode')} id="imp-mode">
          <select id="imp-mode" value={split ? 'split' : 'single'} onChange={(e) => setSplit(e.target.value === 'split')} className="input">
            <option value="single">{t('imp.mode.single')}</option><option value="split">{t('imp.mode.split')}</option>
          </select>
        </Field>
        {split ? <>{colSelect('debit', t('imp.col.debit'), true)}{colSelect('credit', t('imp.col.credit'), true)}</> : <>
          {colSelect('amount', t('imp.col.amount'))}
          <Field label={t('imp.sign')} id="imp-sign">
            <select id="imp-sign" value={invert ? 'invert' : 'asIs'} onChange={(e) => setInvert(e.target.value === 'invert')} className="input">
              <option value="asIs">{t('imp.sign.asIs')}</option><option value="invert">{t('imp.sign.invert')}</option>
            </select>
          </Field>
        </>}
        <Field label={t('imp.dateOrder')} id="imp-order">
          <select id="imp-order" value={monthFirst ? 'mdy' : 'dmy'} onChange={(e) => setMonthFirst(e.target.value === 'mdy')} className="input">
            <option value="dmy">{t('imp.dmy')}</option><option value="mdy">{t('imp.mdy')}</option>
          </select>
        </Field>
      </div>

      <h3 className="text-base font-semibold">{t('imp.step3')}</h3>
      <p className="rounded-xl bg-track px-4 py-3 text-sm" role="status">{t('imp.summary', { ok: fresh.length, dup: items.length - fresh.length, err: errors.length, skip: skipped })}</p>
      {items.length > 0 && <p className="text-xs text-muted">{t('imp.showing', { n: Math.min(PREVIEW, items.length) })}</p>}
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-track text-xs text-muted">
            <tr><th className="p-2 text-start font-medium">{t('imp.col.date')}</th><th className="p-2 text-start font-medium">{t('imp.col.description')}</th>
              <th className="p-2 text-start font-medium">{t('tx.category')}</th><th className="p-2 text-end font-medium">{t('imp.col.amount')}</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {items.slice(0, PREVIEW).map((x) => (
              <tr key={x.line} className={x.dup ? 'opacity-50' : ''}>
                <td className="num whitespace-nowrap p-2">{dateFmt.format(new Date(`${x.txDate}T12:00:00Z`))}</td>
                <td className="max-w-64 truncate p-2">{x.description}{x.dup && <span className="ms-2 rounded-full border border-line px-2 text-[11px] text-muted">{t('imp.row.dup')}</span>}</td>
                <td className="p-2">
                  <select value={x.categoryId} disabled={x.dup} aria-label={`${t('tx.category')}: ${x.description}`} onChange={(e) => setOverrides({ ...overrides, [x.line]: e.target.value })} className="input h-9 text-sm">
                    {categories.filter((c) => c.kind === x.kind).map((c) => <option key={c.id} value={c.id}>{rowName(c, t)}</option>)}
                  </select>
                </td>
                <td className={`num whitespace-nowrap p-2 text-end font-semibold ${x.amountMinor! > 0 ? 'text-pos' : ''}`}>{x.amountMinor! > 0 ? '+' : '−'}{money(Math.abs(x.amountMinor!))}</td>
              </tr>
            ))}
            {errors.slice(0, 10).map((r) => (
              <tr key={`e${r.line}`} className="bg-neg/5"><td className="p-2 text-xs text-neg" colSpan={4}>{`#${r.line}: ${r.description || ''} — ${t(`imp.row.err.${r.error}`)}`}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={!fullMap || fresh.length === 0 || busy} onClick={go}
          className="h-11 rounded-[10px] bg-accent px-5 text-sm font-semibold text-on-accent disabled:opacity-50">{t('imp.go', { n: fresh.length })}</button>
        <button type="button" onClick={onBack} className="h-11 rounded-[10px] border border-line px-4 text-sm">{t('imp.back')}</button>
        {error && <p role="alert" className="text-sm text-neg">{error}</p>}
      </div>
    </div>
  );
}

function ImportResult({ result, onAgain }: { result: { batchId: string; added: number; duplicates: number }; onAgain: () => void }) {
  const { t } = useSettings();
  const { store } = useData();
  const [undone, setUndone] = useState<number | null>(null);
  return (
    <div className="pop flex flex-col gap-3 rounded-xl border border-pos/40 bg-pos/5 p-4" role="status">
      <p className="flex items-center gap-2 text-sm font-medium"><span className="grid size-6 place-items-center rounded-full bg-pos text-bg"><Icon name="check" size={14} strokeWidth={3} /></span>
        {undone === null ? t('imp.done', { added: result.added, dup: result.duplicates }) : t('imp.undone', { n: undone })}</p>
      <div className="flex flex-wrap gap-2">
        {undone === null && <button type="button" onClick={async () => setUndone(await store.undoImport(result.batchId))} className="h-11 rounded-[10px] border border-line px-4 text-sm">{t('imp.undo')}</button>}
        <a href="#/transactions" className="flex h-11 items-center rounded-[10px] bg-accent px-4 text-sm font-semibold text-on-accent no-underline">{t('dash.goTx')}</a>
        <button type="button" onClick={onAgain} className="h-11 rounded-[10px] border border-line px-4 text-sm">{t('imp.restart')}</button>
      </div>
    </div>
  );
}

function ImportHistory() {
  const { t, lang } = useSettings();
  const { store, transactions } = useData();
  const [batches, setBatches] = useState<Awaited<ReturnType<typeof store.importBatches>> | null>(null);
  // Reload when transactions change (an import or an undo).
  useEffect(() => { void store.importBatches().then(setBatches); }, [store, transactions.length]);
  if (!batches || batches.length === 0) return null;
  const fmt = new Intl.DateTimeFormat(LANGUAGES[lang].locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <div className="border-t border-line pt-4">
      <h3 className="mb-2 text-sm font-semibold">{t('imp.history')}</h3>
      <ul className="divide-y divide-line">
        {batches.slice(0, 10).map((b) => (
          <li key={b.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
            <span className="flex-1">{t('imp.historyRow', { file: b.fileName, target: b.targetLabel, n: b.added })}</span>
            <span className="text-xs text-muted">{fmt.format(new Date(b.createdAt))}</span>
            <button type="button" onClick={() => void store.undoImport(b.id)} className="h-11 rounded-[10px] border border-line px-3 text-xs">{t('imp.undo')}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

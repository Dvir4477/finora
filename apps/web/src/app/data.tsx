/**
 * Connects React to the data store: loads categories, accounts and transactions,
 * and reloads them whenever the store reports a change.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AccountRow, CategoryRow, Store, TransactionRow } from '@finora/data';

export interface Snapshot { categories: CategoryRow[]; accounts: AccountRow[]; transactions: TransactionRow[]; payDay?: number }
interface DataCtx extends Snapshot { store: Store; ready: boolean; error: string | null }

const Ctx = createContext<DataCtx | null>(null);
const EMPTY: Snapshot = { categories: [], accounts: [], transactions: [] };

export function DataProvider({ store, initial, children }: { store: Store; initial?: Snapshot; children: ReactNode }) {
  const [snap, setSnap] = useState<Snapshot>(initial ?? EMPTY);
  const [ready, setReady] = useState(Boolean(initial));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const [categories, accounts, transactions, payDay] = await Promise.all([store.categories(), store.accounts(), store.transactions(), store.getSetting<number>('payDay')]);
      if (alive) { setSnap({ categories, accounts, transactions, payDay }); setReady(true); }
    };
    store.init().then(load).catch((e: unknown) => { if (alive) setError(String(e)); });
    const off = store.subscribe(() => { load().catch((e: unknown) => setError(String(e))); });
    return () => { alive = false; off(); };
  }, [store]);

  return <Ctx.Provider value={{ ...snap, store, ready, error }}>{children}</Ctx.Provider>;
}

export function useData(): DataCtx {
  const d = useContext(Ctx);
  if (!d) throw new Error('useData must be used inside DataProvider');
  return d;
}

/** Display name of a category or account: built-in ones are translated, user ones keep their own name. */
export function rowName(row: { nameKey?: string; name?: string } | undefined, t: (k: string) => string): string {
  if (!row) return '';
  return row.nameKey ? t(row.nameKey) : row.name ?? '';
}

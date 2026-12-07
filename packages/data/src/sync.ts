/**
 * Encrypted record-level sync between this device and a remote store (Firestore in the app,
 * an in-memory fake in tests).
 *
 * - Each row travels as one opaque blob, encrypted on the device (see crypto.ts). The remote
 *   only sees a record id ("table:rowId"), the blob and its own server timestamp.
 * - Conflicts: last write wins per row — newer updatedAt, then higher rev, then a stable tiebreak.
 *   Deletes are soft (deletedAt), so they sync like any other change.
 * - Local changes are found by fingerprint ("updatedAt|rev") against what was last synced,
 *   so rows that just arrived from the remote are not echoed back.
 */
import { TABLES, type Backend, type TableName } from './store.ts';
import { decryptJSON, encryptJSON } from './crypto.ts';

export interface RemoteRecord { id: string; blob: string; at: number }
export interface Remote {
  /** Records whose server timestamp is greater than `sinceMs`. */
  pull(sinceMs: number): Promise<RemoteRecord[]>;
  push(records: { id: string; blob: string }[]): Promise<void>;
}
export interface SyncStateData { lastPullAt: number; known: Record<string, string> }
export interface SyncStateStore { load(): Promise<SyncStateData | undefined>; save(s: SyncStateData): Promise<void> }
export interface SyncResult { pulled: number; pushed: number; skipped: number }

type Row = { id: string; updatedAt: string; rev?: number; deletedAt?: string };

/** Server clocks and commit order can disagree slightly; re-reading a short window is harmless. */
export const PULL_OVERLAP_MS = 120_000;
const PUSH_BATCH = 400;

const fp = (r: Row) => `${r.updatedAt}|${r.rev ?? 0}`;
const recId = (t: TableName, id: string) => `${t}:${id}`;

export function isNewer(a: Row, b: Row): boolean {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt;
  if ((a.rev ?? 0) !== (b.rev ?? 0)) return (a.rev ?? 0) > (b.rev ?? 0);
  return JSON.stringify(a) > JSON.stringify(b);
}

export function memorySyncState(): SyncStateStore {
  let s: SyncStateData | undefined;
  return { load: async () => (s ? structuredClone(s) : undefined), save: async (n) => { s = structuredClone(n); } };
}

export function createSync(opts: {
  backend: Backend; remote: Remote; key: CryptoKey; state: SyncStateStore;
  /** Rows that must stay on this device (e.g. per-device settings). */
  localOnly?: (table: TableName, row: Row) => boolean;
}) {
  const { backend, remote, key, state } = opts;
  const localOnly = opts.localOnly ?? (() => false);
  let running: Promise<SyncResult> | null = null;

  async function run(): Promise<SyncResult> {
    const st = (await state.load()) ?? { lastPullAt: 0, known: {} };
    const local = new Map<string, Row>();
    for (const t of TABLES) for (const r of await backend.all<Row>(t)) local.set(recId(t, r.id), r);

    // 1. Pull
    let pulled = 0, skipped = 0, maxAt = st.lastPullAt;
    const incoming = await remote.pull(Math.max(0, st.lastPullAt - PULL_OVERLAP_MS));
    const toWrite = new Map<TableName, Row[]>();
    for (const rec of incoming) {
      maxAt = Math.max(maxAt, rec.at);
      const sep = rec.id.indexOf(':');
      const table = rec.id.slice(0, sep) as TableName;
      if (!TABLES.includes(table)) { skipped++; continue; }
      let row: Row;
      try { row = await decryptJSON<Row>(key, rec.blob, rec.id); } catch { skipped++; continue; }
      if (!row || row.id !== rec.id.slice(sep + 1) || typeof row.updatedAt !== 'string') { skipped++; continue; }
      if (localOnly(table, row)) continue;
      const mine = local.get(rec.id);
      if (!mine || isNewer(row, mine)) {
        local.set(rec.id, row);
        (toWrite.get(table) ?? toWrite.set(table, []).get(table)!).push(row);
        pulled++;
      }
      // Either way the remote has (at least) this version.
      if (!mine || isNewer(row, mine) || fp(row) === fp(mine)) st.known[rec.id] = fp(row);
    }
    for (const [t, rows] of toWrite) await backend.put(t, rows);

    // 2. Push whatever changed here since it was last synced.
    const dirty: { id: string; row: Row }[] = [];
    for (const [id, row] of local) {
      const table = id.slice(0, id.indexOf(':')) as TableName;
      if (localOnly(table, row)) continue;
      if (st.known[id] !== fp(row)) dirty.push({ id, row });
    }
    for (let i = 0; i < dirty.length; i += PUSH_BATCH) {
      const batch = dirty.slice(i, i + PUSH_BATCH);
      await remote.push(await Promise.all(batch.map(async ({ id, row }) => ({ id, blob: await encryptJSON(key, row, id) }))));
      for (const { id, row } of batch) st.known[id] = fp(row);
      await state.save({ ...st, lastPullAt: maxAt });
    }
    st.lastPullAt = maxAt;
    await state.save(st);
    return { pulled, pushed: dirty.length, skipped };
  }

  return {
    /** One full pull+push. Concurrent calls share the same run. */
    syncOnce(): Promise<SyncResult> {
      running ??= run().finally(() => { running = null; });
      return running;
    },
  };
}

/** In-memory remote for tests and demos; `at` is a monotonic fake server clock. */
export function memoryRemote() {
  const docs = new Map<string, RemoteRecord>();
  let clock = 1_000_000;
  return {
    docs,
    async pull(since: number) { return [...docs.values()].filter((d) => d.at > since).map((d) => ({ ...d })); },
    async push(recs: { id: string; blob: string }[]) { for (const r of recs) docs.set(r.id, { ...r, at: (clock += 1000) }); },
  } satisfies Remote & { docs: Map<string, RemoteRecord> };
}

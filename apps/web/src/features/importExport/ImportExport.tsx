/**
 * Backup (full JSON), restore with explicit confirmation, CSV export.
 * Data belongs to the user and can always leave the app.
 */
import { useState, type ChangeEvent } from 'react';
import { parseBackup, type Backup, type TransactionRow } from '@finora/data';
import { useSettings } from '../../app/settings.tsx';
import { useData } from '../../app/data.tsx';
import { LANGUAGES } from '../../i18n/index.ts';
import { todayLocal } from '../../lib/today.ts';
import { download, transactionsCsv } from '../../lib/csv.ts';
import { Status } from '../../ui/Field.tsx';
import { ImportWizard } from './ImportWizard.tsx';

export function ImportExport() {
  const { t, lang } = useSettings();
  const { store, lastBackupAt, transactions, categories, accounts, cards } = useData();
  const [pending, setPending] = useState<{ backup: Backup; count: number; date: string } | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const fmt = new Intl.DateTimeFormat(LANGUAGES[lang].locale, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  async function backup() {
    const data = await store.exportBackup();
    download(`FINORA-backup-${todayLocal()}.json`, JSON.stringify(data, null, 1), 'application/json');
    await store.setSetting('lastBackupAt', data.exportedAt);
  }

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    setMsg(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const b = parseBackup(JSON.parse(await file.text()));
      const count = ((b.tables.transactions ?? []) as TransactionRow[]).filter((x) => !x.deletedAt).length;
      setPending({ backup: b, count, date: fmt.format(new Date(b.exportedAt)) });
    } catch { setMsg({ text: t('io.badFile'), error: true }); }
  }

  async function restore() {
    if (!pending) return;
    try { await store.restoreBackup(pending.backup); setMsg({ text: t('io.restored') }); }
    catch { setMsg({ text: t('io.badFile'), error: true }); }
    setPending(null);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
      <section className="card card-hover rise flex flex-col gap-3 p-5" aria-labelledby="io-backup">
        <h2 id="io-backup" className="text-lg font-semibold">{t('io.backupTitle')}</h2>
        <p className="text-sm text-muted">{t('io.backupBody')}</p>
        <p className="text-sm">{lastBackupAt ? t('io.lastBackup', { date: fmt.format(new Date(lastBackupAt)) }) : t('io.never')}</p>
        <button type="button" onClick={backup} className="h-11 self-start rounded-[10px] bg-accent px-5 text-sm font-semibold text-on-accent">{t('io.download')}</button>
      </section>

      <section className="card card-hover rise flex flex-col gap-3 p-5" aria-labelledby="io-restore">
        <h2 id="io-restore" className="text-lg font-semibold">{t('io.restoreTitle')}</h2>
        <p className="text-sm text-muted">{t('io.restoreBody')}</p>
        {pending ? (
          <div role="alertdialog" aria-label={t('io.restoreTitle')} className="flex flex-col gap-3 rounded-xl border border-neg p-4 text-sm">
            <p>{t('io.confirmRestore', { count: pending.count, date: pending.date })}</p>
            <div className="flex gap-2">
              <button type="button" onClick={restore} className="h-11 rounded-[10px] bg-neg px-4 font-semibold text-white">{t('io.restoreYes')}</button>
              <button type="button" onClick={() => setPending(null)} className="h-11 rounded-[10px] border border-line px-4">{t('io.cancel')}</button>
            </div>
          </div>
        ) : (
          <label className="flex h-11 cursor-pointer items-center self-start rounded-[10px] border border-line px-5 text-sm font-semibold focus-within:outline focus-within:outline-2 focus-within:outline-accent">
            {t('io.chooseFile')}
            <input type="file" accept="application/json,.json" onChange={pick} className="sr-only" />
          </label>
        )}
        <Status msg={msg} />
      </section>

      <section className="card flex flex-col gap-3 p-5 lg:col-span-2" aria-labelledby="io-csv">
        <h2 id="io-csv" className="text-lg font-semibold">{t('io.csvTitle')}</h2>
        <p className="text-sm text-muted">{t('io.csvBody')}</p>
        <button type="button" disabled={transactions.length === 0}
          onClick={() => download(`FINORA-transactions-${todayLocal()}.csv`, transactionsCsv(transactions, { categories, accounts, cards }, t), 'text/csv;charset=utf-8')}
          className="h-11 self-start rounded-[10px] border border-line px-5 text-sm font-semibold disabled:opacity-50">{t('io.csv')}</button>
      </section>

      <ImportWizard />
    </div>
  );
}

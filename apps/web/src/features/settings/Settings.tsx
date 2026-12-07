/**
 * Settings: categories (add, rename, recolor, delete when unused), legal pages, about.
 */
import { useState, type FormEvent } from 'react';
import { ValidationError, type CategoryRow } from '@finora/data';
import { useSettings } from '../../app/settings.tsx';
import { rowName, useData } from '../../app/data.tsx';
import { Field, Status } from '../../ui/Field.tsx';
import { Icon } from '../../ui/Icon.tsx';

import { APP_VERSION as VERSION } from '../../lib/version.ts';

export function Settings() {
  const { t } = useSettings();
  const { categories } = useData();
  return (
    <div className="flex flex-col gap-5">
      <section className="card rise p-5" aria-labelledby="set-cats">
        <h2 id="set-cats" className="text-lg font-semibold">{t('set.categories')}</h2>
        <p className="mb-4 text-sm text-muted">{t('set.categoriesNote')}</p>
        <div className="grid gap-6 lg:grid-cols-2">
          {(['expense', 'income'] as const).map((kind) => (
            <div key={kind}>
              <h3 className="mb-2 text-sm font-semibold text-muted">{t(kind === 'expense' ? 'set.expenseCats' : 'set.incomeCats')}</h3>
              <ul className="divide-y divide-line">{categories.filter((c) => c.kind === kind).map((c) => <CategoryItem key={c.id} cat={c} />)}</ul>
            </div>
          ))}
        </div>
        <AddCategory />
      </section>

      <section className="card rise p-5" style={{ ['--i' as string]: 1 }} aria-labelledby="set-legal">
        <h2 id="set-legal" className="mb-3 text-lg font-semibold">{t('set.legal')}</h2>
        <ul className="flex flex-col">
          {(['privacy', 'terms', 'accessibility'] as const).map((k) => (
            <li key={k}><a href={`#/${k}`} className="flex h-12 items-center gap-3 rounded-lg px-2 text-sm no-underline hover:bg-track"><Icon name="file" size={17} className="text-muted" />{t(`legal.${k}`)}</a></li>
          ))}
        </ul>
      </section>

      <section className="card rise p-5" style={{ ['--i' as string]: 2 }} aria-labelledby="set-about">
        <h2 id="set-about" className="mb-2 text-lg font-semibold">{t('set.about')}</h2>
        <p className="text-sm">FINORA · <span className="num">{t('set.version', { v: VERSION })}</span></p>
        <p className="mt-1 flex items-center gap-2 text-sm text-muted"><Icon name="shield" size={16} className="text-accent" />{t('set.localOnly')}</p>
      </section>
    </div>
  );
}

function CategoryItem({ cat }: { cat: CategoryRow }) {
  const { t } = useSettings();
  const { store } = useData();
  const name = rowName(cat, t);
  const [value, setValue] = useState(name);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const fail = (err: unknown) => setMsg({ text: err instanceof ValidationError ? t(`err.${err.field}`) : t('err.save'), error: true });

  async function rename(e?: FormEvent) {
    e?.preventDefault();
    if (value.trim() === name) return;
    try { await store.updateCategory(cat.id, { name: value }); setMsg({ text: t('set.saved') }); } catch (err) { fail(err); setValue(name); }
  }

  return (
    <li className="py-2">
      <form onSubmit={rename} className="flex items-center gap-2">
        <input type="color" value={cat.color} aria-label={t('set.color', { name })}
          onChange={(e) => { void store.updateCategory(cat.id, { color: e.target.value }).catch(fail); }}
          className="size-11 shrink-0 cursor-pointer rounded-lg border border-line bg-transparent p-1" />
        <input value={value} onChange={(e) => setValue(e.target.value)} onBlur={() => void rename()} maxLength={40}
          aria-label={t('set.rename', { name })} className="input flex-1" />
        <button type="button" onClick={() => void store.deleteCategory(cat.id).catch(fail)} aria-label={t('set.deleteCat', { name })}
          className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-track hover:text-neg">
          <Icon name="trash" size={16} />
        </button>
      </form>
      {msg && <Status msg={msg} />}
    </li>
  );
}

function AddCategory() {
  const { t } = useSettings();
  const { store } = useData();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [color, setColor] = useState('#0EA5E9');
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    try { await store.addCategory({ name, kind, color }); setName(''); setMsg({ text: t('set.added') }); }
    catch (err) { setMsg({ text: err instanceof ValidationError ? t(`err.${err.field}`) : t('err.save'), error: true }); }
  }

  return (
    <form onSubmit={submit} className="mt-5 grid gap-3 border-t border-line pt-5 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:items-end" noValidate>
      <h3 className="text-sm font-semibold sm:col-span-4">{t('set.addCat')}</h3>
      <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label={t('set.color', { name: name || t('set.newName') })}
        className="size-11 cursor-pointer rounded-lg border border-line bg-transparent p-1" />
      <Field label={t('set.newName')} id="cat-name"><input id="cat-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className="input" /></Field>
      <Field label={t('set.kind')} id="cat-kind">
        <select id="cat-kind" value={kind} onChange={(e) => setKind(e.target.value as 'expense' | 'income')} className="input">
          <option value="expense">{t('tx.expense')}</option><option value="income">{t('tx.income')}</option>
        </select>
      </Field>
      <button type="submit" className="h-11 rounded-[10px] bg-accent px-5 text-sm font-semibold text-on-accent">{t('set.add')}</button>
      <div className="sm:col-span-4"><Status msg={msg} /></div>
    </form>
  );
}

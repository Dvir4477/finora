import { useEffect, useState } from 'react';
import { useSettings } from './settings.tsx';
import { applyUpdate, onUpdateReady, updateReady } from '../lib/pwa.ts';

export function UpdateBanner() {
  const { t } = useSettings();
  const [ready, setReady] = useState(updateReady);
  useEffect(() => onUpdateReady(() => setReady(true)), []);
  if (!ready) return null;
  return (
    <div role="status" className="pop fixed inset-x-3 top-3 z-30 mx-auto flex max-w-md items-center justify-between gap-4 rounded-xl border border-line bg-card px-4 py-3 text-sm shadow-lg">
      <span>{t('pwa.updateReady')}</span>
      <button type="button" onClick={applyUpdate} className="h-10 rounded-lg bg-accent px-4 font-semibold text-on-accent">{t('pwa.update')}</button>
    </div>
  );
}

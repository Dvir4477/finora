/**
 * Pilot feedback: a small floating button for signed-in testers. Sends a 1–5 rating, free text,
 * the screen it was sent from, the language and the app version — nothing financial.
 */
import { useEffect, useRef, useState } from 'react';
import { useSettings } from '../../app/settings.tsx';
import { useCloud } from '../../cloud/CloudProvider.tsx';
import { errorKey } from '../../cloud/types.ts';
import { APP_VERSION } from '../../lib/version.ts';
import { Button } from '../../ui/Button.tsx';
import { Status } from '../../ui/Field.tsx';

export function FeedbackButton({ screen }: { screen: string }) {
  const { t, lang } = useSettings();
  const c = useCloud();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => { const d = dialog.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  if (!c.enabled || !c.user || c.access !== 'ok') return null;

  const send = async () => {
    setBusy(true); setMsg(null);
    try {
      await c.cloud!.sendFeedback({ rating, text: text.trim(), screen, lang, version: APP_VERSION });
      setMsg({ text: t('fb.thanks') }); setRating(0); setText('');
      setTimeout(() => { setOpen(false); setMsg(null); }, 1200);
    } catch (e) { setMsg({ text: t(errorKey(e)), error: true }); } finally { setBusy(false); }
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className="fixed bottom-24 end-4 z-20 h-11 rounded-full border border-accent/50 bg-card px-4 text-sm font-semibold shadow-lg hover:border-accent md:bottom-6">
        {t('fb.button')}
      </button>
      <dialog ref={dialog} onClose={() => setOpen(false)} aria-labelledby="fb-title"
        className="m-auto w-[min(92vw,420px)] rounded-2xl border border-line bg-card p-0 text-fg backdrop:bg-black/50">
        <form method="dialog" className="flex flex-col gap-4 p-5" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <h2 id="fb-title" className="text-lg font-semibold">{t('fb.title')}</h2>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm text-muted">{t('fb.rate')}</legend>
            <div className="flex justify-center gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n} className="cursor-pointer">
                  <input type="radio" name="fb-rating" value={n} className="peer sr-only" checked={rating === n} onChange={() => setRating(n)} />
                  <span className={`grid size-11 place-items-center rounded-xl text-2xl peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-accent ${n <= rating ? 'text-amber-400' : 'text-muted'}`} aria-hidden="true">★</span>
                  <span className="sr-only">{t('fb.stars', { count: n })}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex flex-col gap-1.5 text-xs font-medium text-muted" htmlFor="fb-text">{t('fb.text')}
            <textarea id="fb-text" className="input min-h-28 py-2 text-sm text-fg" maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('fb.placeholder')} />
          </label>
          <p className="text-xs text-muted">{t('fb.privacy')}</p>
          <div className="flex gap-2">
            <Button type="submit" busy={busy} disabled={!rating} className="flex-1">{t('support.send')}</Button>
            <Button kind="secondary" onClick={() => setOpen(false)}>{t('accounts.cancel')}</Button>
          </div>
          <Status msg={msg} />
        </form>
      </dialog>
    </>
  );
}

/**
 * Legal pages: DRAFTS. They describe only what the app actually does today, and leave every
 * business detail the owner must supply as a [bracketed placeholder]. A lawyer reviews them before launch.
 */
import { useSettings } from '../../app/settings.tsx';
import { LEGAL, type LegalDoc } from './content.ts';

export function LegalPage({ doc }: { doc: LegalDoc }) {
  const { t, lang } = useSettings();
  const page = LEGAL[doc][lang];
  return (
    <article className="card rise mx-auto max-w-3xl p-6 md:p-8">
      <p role="note" className="mb-5 rounded-lg border border-dashed border-warn px-3 py-2 text-sm text-warn">{t('legal.draft')}</p>
      <p className="mb-6 text-xs text-muted">{page.updated}</p>
      {page.sections.map((s) => (
        <section key={s.h} className="mb-6">
          <h2 className="mb-2 text-lg font-semibold">{s.h}</h2>
          {s.p.map((para, i) => <p key={i} className="mb-2 text-sm leading-7">{para}</p>)}
        </section>
      ))}
      <a href="#/settings" className="text-sm text-accent">{t('legal.back')}</a>
    </article>
  );
}

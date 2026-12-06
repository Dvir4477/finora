import { useEffect, useState, type ReactNode } from 'react';
import { useSettings } from './settings.tsx';
import { Dashboard } from '../features/dashboard/Dashboard.tsx';
import { Transactions } from '../features/transactions/Transactions.tsx';
import { UpdateBanner } from './UpdateBanner.tsx';
import { Accounts } from '../features/accounts/Accounts.tsx';
import { Cards } from '../features/cards/Cards.tsx';
import { Recurring } from '../features/recurring/Recurring.tsx';
import { Budget } from '../features/budget/Budget.tsx';
import { ImportExport } from '../features/importExport/ImportExport.tsx';

export type ScreenId =
  | 'dashboard' | 'transactions' | 'budget' | 'recurring' | 'accounts' | 'cards'
  | 'goals' | 'loans' | 'forecast' | 'simulators' | 'networth' | 'reports' | 'importExport' | 'settings' | 'more';

interface NavItem { id: ScreenId; phase: number }
interface NavGroup { group: string; items: NavItem[] }

/** Navigation: 20 spec items in 6 groups. `phase` marks screens not built yet. */
export const NAV: NavGroup[] = [
  { group: 'nav.group.overview', items: [{ id: 'dashboard', phase: 1 }] },
  { group: 'nav.group.daily', items: [{ id: 'transactions', phase: 1 }, { id: 'budget', phase: 1 }, { id: 'recurring', phase: 1 }] },
  { group: 'nav.group.accounts', items: [{ id: 'accounts', phase: 1 }, { id: 'cards', phase: 1 }] },
  { group: 'nav.group.future', items: [{ id: 'goals', phase: 2 }, { id: 'loans', phase: 2 }, { id: 'forecast', phase: 2 }, { id: 'simulators', phase: 2 }] },
  { group: 'nav.group.assets', items: [{ id: 'networth', phase: 2 }, { id: 'reports', phase: 2 }] },
  { group: 'nav.group.settings', items: [{ id: 'importExport', phase: 1 }, { id: 'settings', phase: 1 }] },
];

const ALL: NavItem[] = [...NAV.flatMap((g) => g.items), { id: 'more', phase: 1 }];
const SCREENS: Partial<Record<ScreenId, () => ReactNode>> = {
  dashboard: () => <Dashboard />,
  transactions: () => <Transactions />,
  accounts: () => <Accounts />,
  cards: () => <Cards />,
  recurring: () => <Recurring />,
  budget: () => <Budget />,
  importExport: () => <ImportExport />,
  more: () => <MoreMenu />,
};

/** Screen from the address (#/transactions), so refresh and the back button work. */
function screenFromHash(): ScreenId {
  if (typeof location === 'undefined') return 'dashboard';
  const id = location.hash.replace(/^#\/?/, '');
  return ALL.find((i) => i.id === id)?.id ?? 'dashboard';
}

export function App({ initialScreen }: { initialScreen?: ScreenId }) {
  const { t, lang, setLang, theme, setTheme, privacy, setPrivacy } = useSettings();
  const [screen, setScreen] = useState<ScreenId>(() => initialScreen ?? screenFromHash());

  useEffect(() => {
    const onHash = () => { setScreen(screenFromHash()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const phase = ALL.find((i) => i.id === screen)?.phase ?? 1;
  const render = SCREENS[screen];
  const title = screen === 'dashboard' ? t('top.greeting') : screen === 'more' ? t('mnav.more') : t(`nav.${screen}`);

  return (
    <div className="flex min-h-screen flex-wrap bg-bg text-fg">
      <aside className="hidden w-60 shrink-0 flex-col gap-6 border-e border-line bg-side px-3.5 py-6 md:flex">
        <div className="px-2">
          <p className="num text-[15px] font-bold tracking-[.12em]">FINORA</p>
          <p className="text-xs text-muted">{t('app.slogan')}</p>
        </div>
        <nav aria-label={t('nav.label')} className="flex flex-col gap-3.5">
          {NAV.map((g) => (
            <div key={g.group} className="flex flex-col gap-0.5">
              <p className="px-2.5 pb-1 text-[11px] font-semibold text-muted">{t(g.group)}</p>
              {g.items.map((it) => (
                <a key={it.id} href={`#/${it.id}`} aria-current={screen === it.id ? 'page' : undefined}
                  className={`rounded-lg px-2.5 py-2 text-sm no-underline ${screen === it.id ? 'bg-track font-semibold' : 'text-muted hover:text-fg'}`}>
                  {t(`nav.${it.id}`)}
                </a>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      <main className="min-w-0 flex-1 px-4 pb-28 pt-5 md:px-8 md:pb-12 md:pt-7">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">{title}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <IconButton label={t('top.privacy')} pressed={privacy} onClick={() => setPrivacy(!privacy)}>
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />
            </IconButton>
            <button type="button" aria-label={t('top.language')} onClick={() => setLang(lang === 'he' ? 'en' : 'he')}
              className="num size-11 rounded-[10px] border border-line bg-card text-[13px] font-semibold">{t('top.languageShort')}</button>
            <IconButton label={t('top.theme')} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
              <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
            </IconButton>
            <a href="#/transactions" className="hidden h-11 items-center rounded-[10px] bg-accent px-4 text-sm font-semibold text-on-accent no-underline md:flex">+ {t('top.add')}</a>
          </div>
        </header>

        {render ? render() : (
          <section className="card p-8" role="status">
            <h2 className="text-lg font-semibold">{t('planned.title')}</h2>
            <p className="mt-1 text-sm text-muted">{t('planned.body', { phase })}</p>
          </section>
        )}
      </main>

      <MobileNav screen={screen} />
      <UpdateBanner />
    </div>
  );
}

function MobileNav({ screen }: { screen: ScreenId }) {
  const { t } = useSettings();
  const items: { id: ScreenId; label: string; main?: boolean }[] = [
    { id: 'dashboard', label: t('nav.dashboard') },
    { id: 'transactions', label: t('nav.transactions') },
    { id: 'transactions', label: t('mnav.add'), main: true },
    { id: 'budget', label: t('nav.budget') },
    { id: 'more', label: t('mnav.more') },
  ];
  return (
    <nav aria-label={t('mnav.label')} className="fixed inset-x-0 bottom-0 z-10 flex h-[72px] items-center justify-around border-t border-line bg-side px-2 pb-[env(safe-area-inset-bottom)] md:hidden">
      {items.map((it, i) => (
        <a key={i} href={`#/${it.id}`} aria-current={!it.main && screen === it.id ? 'page' : undefined}
          className={`flex h-14 min-w-14 flex-col items-center justify-center gap-0.5 rounded-2xl px-2 text-[11px] no-underline ${it.main ? 'bg-accent font-semibold text-on-accent' : screen === it.id ? 'font-semibold text-fg' : 'text-muted'}`}>
          {it.main && <span className="text-xl leading-none" aria-hidden="true">+</span>}
          {it.label}
        </a>
      ))}
    </nav>
  );
}

/** Mobile: every screen, grouped like the desktop sidebar. */
function MoreMenu() {
  const { t } = useSettings();
  return (
    <nav aria-label={t('nav.label')} className="flex flex-col gap-4">
      {NAV.map((g) => (
        <section key={g.group} className="card p-2">
          <h2 className="px-3 pb-1 pt-2 text-xs font-semibold text-muted">{t(g.group)}</h2>
          <ul>
            {g.items.map((it) => (
              <li key={it.id}>
                <a href={`#/${it.id}`} className="flex h-12 items-center justify-between rounded-lg px-3 text-sm no-underline hover:bg-track">
                  <span>{t(`nav.${it.id}`)}</span>
                  {!SCREENS[it.id] && <span className="text-xs text-muted">{t('tx.planned')}</span>}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </nav>
  );
}

function IconButton({ label, onClick, pressed, children }: { label: string; onClick: () => void; pressed?: boolean; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} aria-pressed={pressed} onClick={onClick}
      className={`grid size-11 place-items-center rounded-[10px] border border-line ${pressed ? 'bg-track' : 'bg-card'}`}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">{children}</svg>
    </button>
  );
}

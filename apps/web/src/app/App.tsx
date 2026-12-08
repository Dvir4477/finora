import { useEffect, useState, type ReactNode } from 'react';
import { Icon, Logo, type IconName } from '../ui/Icon.tsx';
import { useSettings } from './settings.tsx';
import { Dashboard } from '../features/dashboard/Dashboard.tsx';
import { Transactions } from '../features/transactions/Transactions.tsx';
import { UpdateBanner } from './UpdateBanner.tsx';
import { Accounts } from '../features/accounts/Accounts.tsx';
import { Cards } from '../features/cards/Cards.tsx';
import { Recurring } from '../features/recurring/Recurring.tsx';
import { Budget } from '../features/budget/Budget.tsx';
import { ImportExport } from '../features/importExport/ImportExport.tsx';
import { Settings } from '../features/settings/Settings.tsx';
import { LegalPage } from '../features/legal/Legal.tsx';
import { Account } from '../features/account/Account.tsx';
import { Admin } from '../features/admin/Admin.tsx';
import { useCloud } from '../cloud/CloudProvider.tsx';
import { FeedbackButton } from '../features/feedback/Feedback.tsx';

export type ScreenId =
  | 'dashboard' | 'transactions' | 'budget' | 'recurring' | 'accounts' | 'cards'
  | 'goals' | 'loans' | 'forecast' | 'simulators' | 'networth' | 'reports' | 'importExport' | 'settings' | 'more'
  | 'privacy' | 'terms' | 'accessibility' | 'account' | 'admin';

interface NavItem { id: ScreenId; phase: number }
interface NavGroup { group: string; items: NavItem[] }

/** Navigation: 20 spec items in 6 groups. `phase` marks screens not built yet. */
export const NAV: NavGroup[] = [
  { group: 'nav.group.overview', items: [{ id: 'dashboard', phase: 1 }] },
  { group: 'nav.group.daily', items: [{ id: 'transactions', phase: 1 }, { id: 'budget', phase: 1 }, { id: 'recurring', phase: 1 }] },
  { group: 'nav.group.accounts', items: [{ id: 'accounts', phase: 1 }, { id: 'cards', phase: 1 }] },
  { group: 'nav.group.future', items: [{ id: 'goals', phase: 2 }, { id: 'loans', phase: 2 }, { id: 'forecast', phase: 2 }, { id: 'simulators', phase: 2 }] },
  { group: 'nav.group.assets', items: [{ id: 'networth', phase: 2 }, { id: 'reports', phase: 2 }] },
  { group: 'nav.group.settings', items: [{ id: 'account', phase: 1 }, { id: 'importExport', phase: 1 }, { id: 'settings', phase: 1 }, { id: 'admin', phase: 1 }] },
];

const ALL: NavItem[] = [...NAV.flatMap((g) => g.items), ...(['more', 'privacy', 'terms', 'accessibility'] as const).map((id) => ({ id, phase: 1 }))];
const SCREENS: Partial<Record<ScreenId, () => ReactNode>> = {
  dashboard: () => <Dashboard />,
  transactions: () => <Transactions />,
  accounts: () => <Accounts />,
  cards: () => <Cards />,
  recurring: () => <Recurring />,
  budget: () => <Budget />,
  importExport: () => <ImportExport />,
  more: () => <MoreMenu />,
  settings: () => <Settings />,
  privacy: () => <LegalPage doc="privacy" />,
  terms: () => <LegalPage doc="terms" />,
  accessibility: () => <LegalPage doc="accessibility" />,
  account: () => <Account />,
  admin: () => <Admin />,
};

/** Account appears only when cloud features are configured; Admin only for admins. */
function useVisible() {
  const c = useCloud();
  return (id: ScreenId) => (id === 'account' ? c.enabled : id === 'admin' ? c.isAdmin : true);
}

/** Screen from the address (#/transactions), so refresh and the back button work. */
function screenFromHash(): ScreenId {
  if (typeof location === 'undefined') return 'dashboard';
  const id = location.hash.replace(/^#\/?/, '');
  return ALL.find((i) => i.id === id)?.id ?? 'dashboard';
}

export function App({ initialScreen }: { initialScreen?: ScreenId }) {
  const { t, lang, setLang, theme, setTheme, privacy, setPrivacy } = useSettings();
  const visible = useVisible();
  const cloud = useCloud();
  const notes = cloud.announcements.filter((a) => a.active && (a.lang === 'all' || a.lang === lang));
  const [screen, setScreen] = useState<ScreenId>(() => initialScreen ?? screenFromHash());

  useEffect(() => {
    const onHash = () => { setScreen(screenFromHash()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Pilot site (cloud on): nothing but sign-in until the user is signed in, invited, active and has
  // unlocked their encryption. Legal pages stay reachable from the sign-in screen.
  const isLegal = screen === 'privacy' || screen === 'terms' || screen === 'accessibility';
  const allowed = !cloud.enabled || (cloud.user && cloud.access === 'ok' && cloud.vault === 'unlocked' && !cloud.pendingRecovery && cloud.profile?.status !== 'blocked');
  if (!allowed && !isLegal) return <Gate />;

  const phase = ALL.find((i) => i.id === screen)?.phase ?? 1;
  const render = SCREENS[screen];
  const hour = new Date().getHours();
  const greet = hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 17 ? 'noon' : hour >= 17 && hour < 21 ? 'evening' : 'night';
  const title = screen === 'dashboard' ? t(`top.greeting.${greet}`) : screen === 'more' ? t('mnav.more')
    : screen === 'privacy' || screen === 'terms' || screen === 'accessibility' ? t(`legal.${screen}`) : t(`nav.${screen}`);

  return (
    <div className="flex min-h-screen flex-wrap bg-bg text-fg">
      <aside className="hidden w-60 shrink-0 flex-col gap-6 border-e border-line bg-side px-3.5 py-6 md:flex">
        <a href="#/dashboard" className="flex items-center gap-2.5 px-2 no-underline">
          <Logo />
          <span>
            <span className="num block text-[15px] font-bold tracking-[.12em]">FINORA</span>
            <span className="block text-[11px] text-muted">{t('app.slogan')}</span>
          </span>
        </a>
        <nav aria-label={t('nav.label')} className="flex flex-col gap-3.5">
          {NAV.map((g) => (
            <div key={g.group} className="flex flex-col gap-0.5">
              <p className="px-2.5 pb-1 text-[11px] font-semibold text-muted">{t(g.group)}</p>
              {g.items.filter((it) => visible(it.id)).map((it) => (
                <a key={it.id} href={`#/${it.id}`} aria-current={screen === it.id ? 'page' : undefined}
                  className={`nav-item flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm no-underline ${screen === it.id ? 'bg-track font-semibold text-fg' : 'text-muted hover:bg-track/60 hover:text-fg'}`}>
                  <Icon name={it.id as IconName} size={17} className={screen === it.id ? 'text-accent' : ''} />
                  <span className="flex-1">{t(`nav.${it.id}`)}</span>
                  {!SCREENS[it.id] && <span className="text-[10px] text-muted">{t('nav.soon')}</span>}
                </a>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      <main className="min-w-0 flex-1 px-4 pb-28 pt-5 md:px-8 md:pb-12 md:pt-7">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="md:hidden"><Logo size={30} /></span>
            <h1 key={screen} className="screen-enter text-2xl font-bold">{title}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <IconButton label={privacy ? t('top.privacyOn') : t('top.privacy')} pressed={privacy} onClick={() => setPrivacy(!privacy)} icon={privacy ? 'eyeOff' : 'eye'} />
            <button type="button" aria-label={t('top.language')} onClick={() => setLang(lang === 'he' ? 'en' : 'he')}
              className="num size-11 rounded-[10px] border border-line bg-card text-[13px] font-semibold">{t('top.languageShort')}</button>
            <IconButton label={theme === 'dark' ? t('top.themeLight') : t('top.themeDark')} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} icon={theme === 'dark' ? 'sun' : 'moon'} />
            <a href="#/transactions" className="hidden h-11 items-center gap-1.5 rounded-[10px] bg-accent px-4 text-sm font-semibold text-on-accent no-underline shadow-[0_6px_20px_-8px_var(--accent)] hover:brightness-110 md:flex"><Icon name="plus" size={16} strokeWidth={2.4} />{t('top.add')}</a>
          </div>
        </header>

        {notes.length > 0 && (
          <div className="mb-4 flex flex-col gap-2" role="region" aria-label={t('ann.label')}>
            {notes.map((n) => <p key={n.id} className="rounded-xl border border-accent/40 bg-accent/10 px-4 py-3 text-sm">{n.text}</p>)}
          </div>
        )}
        <div key={screen} className="screen-enter">
        {render ? render() : (
          <section className="card p-8" role="status">
            <h2 className="text-lg font-semibold">{t('planned.title')}</h2>
            <p className="mt-1 text-sm text-muted">{t('planned.body', { phase })}</p>
          </section>
        )}
        </div>
      </main>

      <MobileNav screen={screen} />
      <FeedbackButton screen={screen} />
      <UpdateBanner />
    </div>
  );
}

function MobileNav({ screen }: { screen: ScreenId }) {
  const { t } = useSettings();
  const items: { id: ScreenId; label: string; icon: IconName; main?: boolean }[] = [
    { id: 'dashboard', label: t('nav.dashboard'), icon: 'dashboard' },
    { id: 'transactions', label: t('nav.transactions'), icon: 'transactions' },
    { id: 'transactions', label: t('mnav.add'), icon: 'plus', main: true },
    { id: 'budget', label: t('nav.budget'), icon: 'budget' },
    { id: 'more', label: t('mnav.more'), icon: 'more' },
  ];
  return (
    <nav aria-label={t('mnav.label')} className="fixed inset-x-0 bottom-0 z-10 flex h-[72px] items-center justify-around border-t border-line bg-side/90 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden">
      {items.map((it, i) => (
        <a key={i} href={`#/${it.id}`} aria-current={!it.main && screen === it.id ? 'page' : undefined}
          className={`flex h-14 min-w-14 flex-col items-center justify-center gap-0.5 rounded-2xl px-2 text-[11px] no-underline ${it.main ? '-mt-6 size-16 bg-accent font-semibold text-on-accent shadow-[0_8px_24px_-8px_var(--accent)]' : screen === it.id ? 'font-semibold text-fg' : 'text-muted'}`}>
          <Icon name={it.icon} size={it.main ? 22 : 20} strokeWidth={it.main ? 2.4 : 1.8} className={!it.main && screen === it.id ? 'text-accent' : ''} />
          {it.label}
        </a>
      ))}
    </nav>
  );
}

/** Mobile: every screen, grouped like the desktop sidebar. */
function MoreMenu() {
  const { t } = useSettings();
  const visible = useVisible();
  return (
    <nav aria-label={t('nav.label')} className="flex flex-col gap-4">
      {NAV.map((g) => (
        <section key={g.group} className="card rise p-2">
          <h2 className="px-3 pb-1 pt-2 text-xs font-semibold text-muted">{t(g.group)}</h2>
          <ul>
            {g.items.filter((it) => visible(it.id)).map((it) => (
              <li key={it.id}>
                <a href={`#/${it.id}`} className="flex h-12 items-center gap-3 rounded-lg px-3 text-sm no-underline hover:bg-track">
                  <Icon name={it.id as IconName} size={18} className="text-muted" />
                  <span className="flex-1">{t(`nav.${it.id}`)}</span>
                  {!SCREENS[it.id] && <span className="text-xs text-muted">{t('nav.soon')}</span>}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </nav>
  );
}

/** Full-screen sign-in shown instead of the app until the user is let in (see App). */
function Gate() {
  const { t, lang, setLang, theme, setTheme } = useSettings();
  return (
    <div className="flex min-h-screen flex-col bg-bg text-fg">
      <header className="flex items-center justify-between gap-3 px-4 py-4 md:px-8">
        <span className="flex items-center gap-2.5">
          <Logo />
          <span>
            <span className="num block text-[15px] font-bold tracking-[.12em]">FINORA</span>
            <span className="block text-[11px] text-muted">{t('app.slogan')}</span>
          </span>
        </span>
        <span className="flex gap-2">
          <button type="button" aria-label={t('top.language')} onClick={() => setLang(lang === 'he' ? 'en' : 'he')}
            className="num size-11 rounded-[10px] border border-line bg-card text-[13px] font-semibold">{t('top.languageShort')}</button>
          <IconButton label={theme === 'dark' ? t('top.themeLight') : t('top.themeDark')} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} icon={theme === 'dark' ? 'sun' : 'moon'} />
        </span>
      </header>
      <main id="main" className="flex flex-1 flex-col justify-center px-4 pb-10 md:px-8">
        <div className="mx-auto w-full max-w-5xl"><Account /></div>
      </main>
    </div>
  );
}

function IconButton({ label, onClick, pressed, icon }: { label: string; onClick: () => void; pressed?: boolean; icon: IconName }) {
  return (
    <button type="button" aria-label={label} aria-pressed={pressed} onClick={onClick}
      className={`grid size-11 place-items-center rounded-[10px] border border-line hover:border-accent/50 ${pressed ? 'bg-track text-accent' : 'bg-card'}`}>
      <span key={icon} className="pop grid place-items-center"><Icon name={icon} /></span>
    </button>
  );
}

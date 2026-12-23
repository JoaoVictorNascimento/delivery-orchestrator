import { cn } from 'cn';
import {
  FlaskConical,
  GitPullRequestArrow,
  Inbox,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  TriangleAlert,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, useLocation } from 'react-router';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatTime } from '../../i18n/index.js';
import { actionItems } from '../../lib/model.js';
import { isDark, readTheme, saveTheme, type Theme, THEMES } from '../../lib/theme.js';
import { useControlCenter } from './control-center.js';

function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => readTheme(localStorage));
  useEffect(() => {
    const system = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = isDark(theme, system.matches);
      document.documentElement.classList.toggle('dark', dark);
      document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    };
    apply();
    system.addEventListener('change', apply);
    return () => system.removeEventListener('change', apply);
  }, [theme]);
  return [
    theme,
    (next: Theme) => {
      saveTheme(localStorage, next);
      setTheme(next);
    },
  ] as const;
}

function ThemeSelect() {
  const { t } = useTranslation();
  const [theme, setTheme] = useTheme();
  return (
    <Select value={theme} onValueChange={(value) => setTheme(value as Theme)}>
      <SelectTrigger size="sm" aria-label={t('theme.label')}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {THEMES.map((value) => (
          <SelectItem key={value} value={value}>
            {t(`theme.${value}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Connection() {
  const { t } = useTranslation();
  const { status, receivedAt } = useControlCenter();
  const live = status === 'live';
  const Icon = live ? Wifi : WifiOff;
  return (
    <div className="flex items-center gap-1.5 text-xs">
      <Icon aria-hidden className={cn('size-3.5', live ? 'text-success' : 'text-destructive')} />
      <span role="status" className="font-semibold">
        {t(`connection.${status}`)}
      </span>
      {receivedAt !== undefined && (
        <span className="text-muted-foreground max-md:sr-only">
          · {t('connection.updated', { time: formatTime(receivedAt) })}
        </span>
      )}
    </div>
  );
}

function ConnectionNotice() {
  const { t } = useTranslation();
  const { status, receivedAt } = useControlCenter();
  if (status === 'live' || status === 'connecting') return null;
  const unauthorized = status === 'unauthorized';
  return (
    <Alert variant="destructive" className="mb-5">
      <TriangleAlert aria-hidden />
      <AlertTitle>{t(unauthorized ? 'connection.unauthorizedTitle' : 'connection.staleTitle')}</AlertTitle>
      <AlertDescription>
        {unauthorized
          ? t('connection.unauthorizedBody')
          : receivedAt === undefined
            ? t('connection.neverBody')
            : t('connection.staleBody', { time: formatTime(receivedAt) })}
      </AlertDescription>
    </Alert>
  );
}

function CommandNotice() {
  const { t } = useTranslation();
  const { outcome, sending } = useControlCenter();
  let message = '';
  if (sending) message = t('command.sending');
  else if (outcome?.kind === 'failed') message = t('command.failed', { message: outcome.message });
  else if (outcome?.kind === 'conflict' && outcome.message) message = t('command.failed', { message: outcome.message });
  else if (outcome?.kind === 'done') message = t(outcome.id ? 'command.started' : 'command.done');
  else if (outcome) message = t(`command.${outcome.kind}`);
  // The region stays mounted so that its changes are announced.
  return (
    <div role="status" aria-live="polite">
      {message && <p className="bg-muted mb-4 rounded-md border px-3 py-2 text-sm">{message}</p>}
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { snapshot, status, dismissOutcome } = useControlCenter();
  const [collapsed, setCollapsed] = useState(false);
  const { pathname } = useLocation();
  // A result belongs to the screen it was produced on. Choosing a request is not leaving it.
  const screen = pathname.split('/')[1];
  useEffect(() => dismissOutcome(), [screen]); // eslint-disable-line react-hooks/exhaustive-deps
  const pending = actionItems(snapshot?.deliveries ?? []).filter((item) => item.required).length;

  const section = pathname.startsWith('/actions') ? 'actions' : pathname.startsWith('/deliveries') ? 'deliveries' : 'overview';
  const links = [
    { to: '/', key: 'overview', Icon: LayoutDashboard },
    { to: '/deliveries', key: 'deliveries', Icon: GitPullRequestArrow },
    { to: '/actions', key: 'actions', Icon: Inbox },
  ] as const;
  const label = cn('max-md:sr-only', collapsed && 'sr-only');

  return (
    <div className={cn('grid min-h-screen grid-cols-[3.75rem_minmax(0,1fr)]', !collapsed && 'md:grid-cols-[14rem_minmax(0,1fr)]')}>
      <a href="#content" className="bg-background sr-only z-50 rounded-md p-2 focus:not-sr-only focus:fixed">
        {t('app.skipToContent')}
      </a>
      <aside className="bg-sidebar text-sidebar-foreground sticky top-0 flex h-screen flex-col gap-4 border-r p-2">
        <div className="flex h-12 items-center justify-center px-1">
          <img src="/favicon.svg" alt={t('app.name')} className={cn('size-8', !collapsed && 'md:hidden')} />
          {!collapsed && (
            <>
              <img src="/logo-light.svg" alt={t('app.name')} className="w-full max-md:hidden dark:hidden" />
              <img src="/logo-dark.svg" alt={t('app.name')} className="hidden w-full md:dark:block" />
            </>
          )}
        </div>
        <nav aria-label={t('nav.label')} className="flex flex-col gap-1">
          {links.map(({ to, key, Icon }) => (
            <NavLink
              key={key}
              to={to}
              end={to === '/'}
              title={t(`nav.${key}`)}
              className={({ isActive }) =>
                cn(
                  'text-muted-foreground hover:bg-sidebar-accent flex items-center gap-2.5 rounded-md px-3 py-2 text-sm',
                  isActive && 'bg-sidebar-accent text-sidebar-accent-foreground font-semibold',
                )
              }
            >
              <Icon aria-hidden className="size-4 shrink-0" />
              <span className={label}>{t(`nav.${key}`)}</span>
              {key === 'actions' && pending > 0 && (
                <span className={cn('bg-background text-warning ml-auto rounded px-1.5 text-xs font-semibold', label)}>
                  <span aria-hidden>{pending}</span>
                  <span className="sr-only">{t('nav.pending', { count: pending })}</span>
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <Button
          variant="ghost"
          size="icon"
          className="mt-auto self-center max-md:hidden"
          aria-label={t(collapsed ? 'nav.expand' : 'nav.collapse')}
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
        </Button>
      </aside>
      <div className="min-w-0">
        <header className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b px-4 py-2 md:px-6">
          <p className="text-sm font-semibold">{t(`nav.${section}`)}</p>
          <div className="flex flex-wrap items-center gap-3">
            {snapshot?.simulated !== false && (
              <span
                title={t('app.simulatedDetail')}
                className="border-warning text-warning inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold"
              >
                <FlaskConical aria-hidden className="size-3.5" />
                {t('app.simulated')}
              </span>
            )}
            <Connection />
            <ThemeSelect />
          </div>
        </header>
        <main id="content" className="mx-auto max-w-6xl p-4 md:p-6">
          <ConnectionNotice />
          <CommandNotice />
          {snapshot ? (
            children
          ) : (
            status === 'connecting' && <p className="text-muted-foreground">{t('connection.loading')}</p>
          )}
          {snapshot?.simulated !== false && (
            <p className="text-muted-foreground mt-8 text-xs">
              {t('app.simulated')} · {t('app.simulatedDetail')}
            </p>
          )}
        </main>
      </div>
    </div>
  );
}

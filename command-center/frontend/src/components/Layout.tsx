import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Activity, BarChart3, Bot, ExternalLink, LayoutDashboard, ListChecks, Menu, Moon, Settings,
  Sparkles, Sun, TriangleAlert, X,
} from 'lucide-react';
import { applyTheme, readTheme, type Theme } from '../services/theme';
import { ALLURE_URL } from '../services/api';
import { Badge } from './ui';
import type { ConnectionState } from '../hooks/useLiveRun';
import type { LiveRunState } from '../types';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/suites', label: 'Test Suites', icon: ListChecks },
  { to: '/runs', label: 'Test Runs', icon: Activity },
  { to: '/failures', label: 'Failures', icon: TriangleAlert },
  { to: '/insights', label: 'AI Insights', icon: Sparkles },
  { to: '/trends', label: 'Trends', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Layout({
  children, activeRun, connection,
}: { children: ReactNode; activeRun: LiveRunState | null; connection: ConnectionState }) {
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [navOpen, setNavOpen] = useState(false);
  const location = useLocation();

  useEffect(() => applyTheme(theme), [theme]);
  useEffect(() => setNavOpen(false), [location.pathname]);

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur dark:border-neutral-800 dark:bg-neutral-900/95">
        <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
          <button
            className="rounded-md p-1.5 text-neutral-600 hover:bg-neutral-100 lg:hidden dark:text-neutral-300 dark:hover:bg-neutral-800"
            onClick={() => setNavOpen((v) => !v)}
            aria-label={navOpen ? 'Close navigation' : 'Open navigation'}
          >
            {navOpen ? <X size={18} /> : <Menu size={18} />}
          </button>

          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-md bg-brand-600 text-white">
              <Bot size={17} />
            </span>
            <div className="min-w-0 leading-tight">
              <h1 className="truncate text-[15px] font-semibold text-neutral-900 dark:text-neutral-100">
                AI QA Command Center
              </h1>
              <p className="hidden truncate text-[11px] text-neutral-500 sm:block dark:text-neutral-400">
                AI-Powered Test Execution &amp; Insights Platform
              </p>
            </div>
          </div>

          <div className="ml-auto flex items-center gap-2">
            {activeRun && (
              <NavLink
                to={`/runs/${activeRun.runId}`}
                className="hidden items-center gap-1.5 rounded-md border border-brand-500/30 bg-brand-50 px-2.5 py-1.5 text-[12px] font-medium text-brand-700 sm:inline-flex dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-200"
              >
                <span className="size-1.5 rounded-full bg-brand-600 cc-pulse" />
                {activeRun.suiteName} running · {activeRun.completed}/{activeRun.total}
              </NavLink>
            )}

            <a
              href={ALLURE_URL}
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 text-[12px] font-medium text-neutral-700 hover:bg-neutral-50 sm:inline-flex dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              Allure Report <ExternalLink size={12} />
            </a>

            <ConnectionDot connection={connection} />

            <button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="rounded-md p-1.5 text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </div>
      </header>

      <div className="flex flex-1">
        <nav
          className={`${
            navOpen ? 'block' : 'hidden'
          } fixed inset-x-0 top-14 z-20 border-b border-line bg-white p-3 lg:static lg:block lg:w-56 lg:shrink-0 lg:border-b-0 lg:border-r lg:bg-transparent lg:p-4 dark:border-neutral-800 dark:bg-neutral-900 lg:dark:bg-transparent`}
        >
          <ul className="space-y-0.5">
            {NAV.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors ${
                      isActive
                        ? 'bg-brand-50 text-brand-700 dark:bg-blue-950/60 dark:text-blue-200'
                        : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800'
                    }`
                  }
                >
                  <item.icon size={16} />
                  {item.label}
                  {item.to === '/runs' && activeRun && (
                    <Badge tone="running" className="ml-auto">live</Badge>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>

          <p className="mt-6 hidden px-2.5 text-[11px] leading-relaxed text-neutral-400 lg:block dark:text-neutral-600">
            Playwright runs the tests. Allure holds the detailed report. This console adds execution
            control and intelligence on top.
          </p>
        </nav>

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6">{children}</main>
      </div>
    </div>
  );
}

function ConnectionDot({ connection }: { connection: ConnectionState }) {
  const map: Record<ConnectionState, { color: string; label: string }> = {
    open: { color: 'bg-pass', label: 'Live updates connected' },
    connecting: { color: 'bg-warn', label: 'Connecting to live updates…' },
    closed: { color: 'bg-fail', label: 'Live updates disconnected — falling back to polling' },
  };
  const { color, label } = map[connection];
  return (
    <span className="flex items-center gap-1.5 px-1" title={label}>
      <span className={`size-2 rounded-full ${color} ${connection === 'connecting' ? 'cc-pulse' : ''}`} />
      <span className="sr-only">{label}</span>
    </span>
  );
}

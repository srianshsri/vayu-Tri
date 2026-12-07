import { Moon, Radio, Sun, WifiOff, Wind } from 'lucide-react';
import { useVayuStore } from '../store/useVayuStore';

export function Header() {
  const status = useVayuStore((s) => s.status);
  const isOffline = useVayuStore((s) => s.isOffline);
  const theme = useVayuStore((s) => s.theme);
  const toggleTheme = useVayuStore((s) => s.toggleTheme);
  const setMode = useVayuStore((s) => s.setMode);

  const mode = status?.mode ?? 'AUTO';
  const estop = status?.estop ?? false;
  const source = status?.source ?? 'simulator';

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-500/15 text-teal-500 ring-1 ring-teal-500/30">
            <Wind className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
                Vayu-tri
              </h1>
              <span className="hidden rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600 sm:inline-block dark:bg-slate-800 dark:text-slate-400">
                Lucknow Unit
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Clean air, on the move.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Connection Badge */}
          {isOffline || !status ? (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-3 py-1.5 text-xs font-semibold text-red-600 ring-1 ring-red-500/30 dark:text-red-400"
            >
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
              OFFLINE
            </span>
          ) : source === 'hardware' ? (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-500/30 dark:text-emerald-300"
            >
              <Radio className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
              HARDWARE LIVE
            </span>
          ) : (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-700 ring-1 ring-cyan-500/30 dark:text-cyan-300"
            >
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              SIMULATOR
            </span>
          )}

          {/* Master Mode Toggle */}
          <div
            role="group"
            aria-label="Master operating mode"
            className="inline-flex rounded-lg bg-slate-200 p-1 dark:bg-slate-800"
          >
            <button
              type="button"
              disabled={estop || isOffline}
              onClick={() => setMode('AUTO')}
              aria-pressed={mode === 'AUTO'}
              className={`min-h-[36px] rounded-md px-3 text-xs font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 disabled:cursor-not-allowed disabled:opacity-50 ${
                mode === 'AUTO'
                  ? 'bg-teal-500 text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              AUTO
            </button>
            <button
              type="button"
              disabled={estop || isOffline}
              onClick={() => setMode('MANUAL')}
              aria-pressed={mode === 'MANUAL'}
              className={`min-h-[36px] rounded-md px-3 text-xs font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:cursor-not-allowed disabled:opacity-50 ${
                mode === 'MANUAL'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              MANUAL
            </button>
          </div>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-700 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}

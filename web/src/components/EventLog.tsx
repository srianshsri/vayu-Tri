import { useMemo, useState } from 'react';
import { AlertTriangle, Info, ScrollText, ShieldAlert } from 'lucide-react';
import { useVayuStore } from '../store/useVayuStore';
import type { EventLevel } from '../types';

export function EventLog() {
  const events = useVayuStore((s) => s.events);
  const [filter, setFilter] = useState<'all' | EventLevel>('all');

  const filtered = useMemo(() => {
    const list = filter === 'all' ? events : events.filter((e) => e.level === filter);
    return [...list].reverse();
  }, [events, filter]);

  return (
    <section
      aria-labelledby="events-heading"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ScrollText className="h-5 w-5 text-teal-500" aria-hidden="true" />
          <h2
            id="events-heading"
            className="text-sm font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200"
          >
            Event Log
          </h2>
        </div>

        <div className="flex gap-1 rounded-lg bg-slate-200 p-0.5 dark:bg-slate-800">
          {(['all', 'info', 'warning', 'fault'] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setFilter(lvl)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-bold uppercase transition ${
                filter === lvl
                  ? 'bg-teal-500 text-slate-950'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {lvl}
            </button>
          ))}
        </div>
      </div>

      <div
        data-testid="event-log-list"
        className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1"
      >
        {filtered.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No matching events recorded.
          </p>
        ) : (
          filtered.map((ev) => {
            const time = new Date(ev.ts).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
              hour12: false,
            });
            const badge =
              ev.level === 'fault'
                ? 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30'
                : ev.level === 'warning'
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                  : 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/20';

            return (
              <div
                key={ev.id}
                className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${badge}`}
              >
                {ev.level === 'fault' ? (
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : ev.level === 'warning' ? (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-500" aria-hidden="true" />
                )}
                <span className="shrink-0 font-mono text-[11px] opacity-75">{time}</span>
                <span className="font-medium">{ev.message}</span>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}

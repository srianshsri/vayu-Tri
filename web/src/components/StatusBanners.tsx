import { useState } from 'react';
import { AlertTriangle, Clock, OctagonAlert, ShieldAlert, X } from 'lucide-react';
import { useVayuStore } from '../store/useVayuStore';

export function StatusBanners() {
  const status = useVayuStore((s) => s.status);
  const errorMsg = useVayuStore((s) => s.errorMsg);
  const clearError = useVayuStore((s) => s.clearError);
  const resetEstop = useVayuStore((s) => s.resetEstop);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const handleConfirmReset = async () => {
    await resetEstop();
    setConfirmOpen(false);
  };

  return (
    <div className="space-y-2">
      {status?.estop && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/60 bg-red-600/20 px-4 py-3 text-red-100 shadow-lg"
        >
          <div className="flex items-center gap-3">
            <OctagonAlert className="h-6 w-6 shrink-0 text-red-400" aria-hidden="true" />
            <div>
              <p className="text-sm font-extrabold tracking-wide text-red-600 dark:text-red-300">
                E-STOP ACTIVE — ALL ACTUATORS FORCED OFF
              </p>
              <p className="text-xs text-red-700 dark:text-red-200">
                Controls are latched and disabled. Reset E-Stop to resume in MANUAL mode.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            className="min-h-[40px] rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white shadow hover:bg-red-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            Reset E-Stop
          </button>
        </div>
      )}

      {status?.sensorFault && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-red-700 dark:text-red-300"
        >
          <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
          <p className="text-xs font-semibold sm:text-sm">
            SENSOR FAULT (PMS5003): Particulate readings are untrusted. AUTO mode disabled; manual control remains available.
          </p>
        </div>
      )}

      {status && !status.estop && !status.sensorFault && status.warmupRemainingS > 0 && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-amber-800 dark:text-amber-300"
        >
          <Clock className="h-5 w-5 shrink-0 animate-pulse" aria-hidden="true" />
          <p className="text-xs font-semibold sm:text-sm">
            Sensor warming up ({status.warmupRemainingS} s) — AUTO decisions paused until PMS5003 stabilizes.
          </p>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/50 bg-amber-500/15 px-4 py-2.5 text-amber-900 dark:text-amber-200"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="text-xs font-semibold sm:text-sm">{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={clearError}
            aria-label="Dismiss error message"
            className="rounded p-1 hover:bg-amber-500/20"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {confirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-estop-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 text-slate-100 shadow-2xl">
            <h2 id="reset-estop-title" className="text-lg font-bold text-white">
              Confirm E-Stop Reset
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              Verify the spray line, pump, and blower are safe to re-energize. After reset, Vayu-tri will enter{' '}
              <span className="font-semibold text-amber-400">MANUAL</span> mode with all actuators{' '}
              <span className="font-semibold">OFF</span>.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="min-h-[40px] rounded-lg border border-slate-700 px-4 text-sm font-semibold text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="min-h-[40px] rounded-lg bg-red-600 px-4 text-sm font-bold text-white hover:bg-red-500"
              >
                Confirm Reset
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

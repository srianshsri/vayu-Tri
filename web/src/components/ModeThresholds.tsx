import { useEffect, useState } from 'react';
import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useVayuStore } from '../store/useVayuStore';
import { DEFAULT_CONFIG, type SystemConfig } from '../types';

export function ModeThresholds() {
  const status = useVayuStore((s) => s.status);
  const config = useVayuStore((s) => s.config);
  const setMode = useVayuStore((s) => s.setMode);
  const updateConfig = useVayuStore((s) => s.updateConfig);
  const resetConfigDefaults = useVayuStore((s) => s.resetConfigDefaults);

  const [draft, setDraft] = useState<SystemConfig>(config);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraft(config);
  }, [config]);

  const mode = status?.mode ?? 'AUTO';
  const estop = status?.estop ?? false;

  const handleSprayOnChange = (val: number) => {
    const nextOff = Math.min(draft.sprayOffPm10, val - 10);
    setDraft({ ...draft, sprayOnPm10: val, sprayOffPm10: Math.max(30, nextOff) });
  };

  const handleSprayOffChange = (val: number, fromSlider = false) => {
    const next = fromSlider ? Math.min(val, draft.sprayOnPm10 - 10) : val;
    setDraft({ ...draft, sprayOffPm10: Math.max(30, next) });
  };

  const handleFilterOnChange = (val: number) => {
    const nextOff = Math.min(draft.filterOffPm25, val - 5);
    setDraft({ ...draft, filterOnPm25: val, filterOffPm25: Math.max(10, nextOff) });
  };

  const handleFilterOffChange = (val: number, fromSlider = false) => {
    const next = fromSlider ? Math.min(val, draft.filterOnPm25 - 5) : val;
    setDraft({ ...draft, filterOffPm25: Math.max(10, next) });
  };

  const handleApply = async () => {
    const ok = await updateConfig(draft);
    if (ok) {
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    }
  };

  const handleReset = async () => {
    setDraft({ ...DEFAULT_CONFIG });
    const ok = await resetConfigDefaults();
    if (ok) {
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    }
  };

  return (
    <section
      aria-labelledby="thresholds-heading"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-5 w-5 text-teal-500" aria-hidden="true" />
          <h2
            id="thresholds-heading"
            className="text-sm font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200"
          >
            Mode & Thresholds
          </h2>
        </div>

        <div
          role="group"
          aria-label="Operating mode segmented control"
          className="inline-flex rounded-lg bg-slate-200 p-1 dark:bg-slate-800"
        >
          <button
            type="button"
            disabled={estop}
            onClick={() => setMode('AUTO')}
            className={`min-h-[34px] rounded-md px-3 text-xs font-bold transition disabled:opacity-50 ${
              mode === 'AUTO'
                ? 'bg-teal-500 text-slate-950'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            AUTO
          </button>
          <button
            type="button"
            disabled={estop}
            onClick={() => setMode('MANUAL')}
            className={`min-h-[34px] rounded-md px-3 text-xs font-bold transition disabled:opacity-50 ${
              mode === 'MANUAL'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            MANUAL
          </button>
        </div>
      </div>

      <div className="mt-4 space-y-4">
        {/* Spray ON PM10 */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="spray-on-pm10" className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Spray ON when PM10 above
            </label>
            <input
              id="spray-on-pm10-num"
              type="number"
              min={50}
              max={500}
              value={draft.sprayOnPm10}
              onChange={(e) => handleSprayOnChange(Number(e.target.value))}
              className="w-20 rounded border border-slate-300 bg-slate-50 px-2 py-1 text-right font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <input
            id="spray-on-pm10"
            type="range"
            min={50}
            max={500}
            value={draft.sprayOnPm10}
            onChange={(e) => handleSprayOnChange(Number(e.target.value))}
            className="mt-1 w-full accent-teal-500"
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Starts water spray sequence (valve then pump) above this PM10 µg/m³ level.
          </p>
        </div>

        {/* Spray OFF PM10 */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="spray-off-pm10" className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Spray OFF when PM10 below
            </label>
            <input
              id="spray-off-pm10-num"
              type="number"
              min={30}
              max={450}
              value={draft.sprayOffPm10}
              onChange={(e) => handleSprayOffChange(Number(e.target.value), false)}
              className="w-20 rounded border border-slate-300 bg-slate-50 px-2 py-1 text-right font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <input
            id="spray-off-pm10"
            type="range"
            min={30}
            max={Math.max(30, Math.min(450, draft.sprayOnPm10 - 10))}
            value={Math.min(draft.sprayOffPm10, Math.max(30, draft.sprayOnPm10 - 10))}
            onChange={(e) => handleSprayOffChange(Number(e.target.value), true)}
            className="mt-1 w-full accent-teal-500"
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Hysteresis lower bound (enforced ≥ 10 µg/m³ below Spray ON).
          </p>
        </div>

        {/* Filter ON PM2.5 */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="filter-on-pm25" className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Filter ON when PM2.5 above
            </label>
            <input
              id="filter-on-pm25-num"
              type="number"
              min={20}
              max={250}
              value={draft.filterOnPm25}
              onChange={(e) => handleFilterOnChange(Number(e.target.value))}
              className="w-20 rounded border border-slate-300 bg-slate-50 px-2 py-1 text-right font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <input
            id="filter-on-pm25"
            type="range"
            min={20}
            max={250}
            value={draft.filterOnPm25}
            onChange={(e) => handleFilterOnChange(Number(e.target.value))}
            className="mt-1 w-full accent-cyan-500"
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Turns BLOWER on to pull air through pre-filter, HEPA, and carbon stages.
          </p>
        </div>

        {/* Filter OFF PM2.5 */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="filter-off-pm25" className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Filter OFF when PM2.5 below
            </label>
            <input
              id="filter-off-pm25-num"
              type="number"
              min={10}
              max={240}
              value={draft.filterOffPm25}
              onChange={(e) => handleFilterOffChange(Number(e.target.value), false)}
              className="w-20 rounded border border-slate-300 bg-slate-50 px-2 py-1 text-right font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <input
            id="filter-off-pm25"
            type="range"
            min={10}
            max={Math.max(10, Math.min(240, draft.filterOnPm25 - 5))}
            value={Math.min(draft.filterOffPm25, Math.max(10, draft.filterOnPm25 - 5))}
            onChange={(e) => handleFilterOffChange(Number(e.target.value), true)}
            className="mt-1 w-full accent-cyan-500"
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Hysteresis lower bound (enforced ≥ 5 µg/m³ below Filter ON).
          </p>
        </div>

        {/* Min speed & checkbox */}
        <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="min-speed" className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Minimum speed to spray (km/h)
            </label>
            <input
              id="min-speed-num"
              type="number"
              min={0}
              max={30}
              value={draft.minSpeedKmh}
              onChange={(e) => setDraft({ ...draft, minSpeedKmh: Number(e.target.value) })}
              className="w-20 rounded border border-slate-300 bg-slate-50 px-2 py-1 text-right font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <input
            id="min-speed"
            type="range"
            min={0}
            max={30}
            value={draft.minSpeedKmh}
            onChange={(e) => setDraft({ ...draft, minSpeedKmh: Number(e.target.value) })}
            className="w-full accent-teal-500"
          />
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={draft.requireMovement}
              onChange={(e) => setDraft({ ...draft, requireMovement: e.target.checked })}
              className="h-4 w-4 rounded accent-teal-500"
            />
            Require movement to spray
          </label>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Prevents pooling water while parked; if GPS is lost, speed is treated as 0.
          </p>
        </div>

        {/* Min ON / OFF timings */}
        <div className="grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 dark:border-slate-800">
          <div>
            <label htmlFor="min-on-s" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Min ON time (s)
            </label>
            <input
              id="min-on-s"
              type="number"
              min={0}
              max={300}
              value={draft.minOnS}
              onChange={(e) => setDraft({ ...draft, minOnS: Number(e.target.value) })}
              className="mt-1 w-full rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
              Anti-chatter hold ON
            </p>
          </div>
          <div>
            <label htmlFor="min-off-s" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Min OFF time (s)
            </label>
            <input
              id="min-off-s"
              type="number"
              min={0}
              max={300}
              value={draft.minOffS}
              onChange={(e) => setDraft({ ...draft, minOffS: Number(e.target.value) })}
              className="mt-1 w-full rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
              Anti-chatter hold OFF
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handleApply}
            className="min-h-[40px] flex-1 rounded-lg bg-teal-500 px-4 text-xs font-bold text-slate-950 transition hover:bg-teal-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-300"
          >
            {savedNotice ? 'Applied!' : 'Apply'}
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset to defaults
          </button>
        </div>
      </div>
    </section>
  );
}

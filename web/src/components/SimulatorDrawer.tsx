import { useState } from 'react';
import { ChevronLeft, ChevronRight, FlaskConical } from 'lucide-react';
import { useVayuStore } from '../store/useVayuStore';

export function SimulatorDrawer() {
  const status = useVayuStore((s) => s.status);
  const sim = useVayuStore((s) => s.sim);
  const updateSim = useVayuStore((s) => s.updateSim);
  const [open, setOpen] = useState(true);

  // Hidden in HARDWARE mode
  if (status?.source === 'hardware' || !sim) {
    return null;
  }

  return (
    <aside
      aria-label="Sensor and Fault Simulator"
      className={`shrink-0 transition-all duration-200 ${
        open ? 'w-full lg:w-80' : 'w-full lg:w-12'
      }`}
    >
      <div className="rounded-2xl border border-cyan-500/30 bg-white p-3 shadow-sm dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          {open && (
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-cyan-500" aria-hidden="true" />
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-cyan-600 dark:text-cyan-400">
                Simulator Controls
              </h2>
            </div>
          )}
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-label={open ? 'Collapse simulator drawer' : 'Expand simulator drawer'}
            className="ml-auto flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            {open ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {open && (
          <div className="mt-3 space-y-4">
            {/* Presets */}
            <div>
              <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Air Quality Presets
              </span>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => updateSim({ preset: 'clean' })}
                  className="min-h-[36px] rounded-lg bg-emerald-500/15 px-2 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300"
                >
                  Clean air
                </button>
                <button
                  type="button"
                  onClick={() => updateSim({ preset: 'dust' })}
                  className="min-h-[36px] rounded-lg bg-amber-500/15 px-2 py-1.5 text-[11px] font-bold text-amber-700 hover:bg-amber-500/25 dark:text-amber-300"
                >
                  Construction dust
                </button>
                <button
                  type="button"
                  onClick={() => updateSim({ preset: 'smog' })}
                  className="min-h-[36px] rounded-lg bg-red-500/15 px-2 py-1.5 text-[11px] font-bold text-red-700 hover:bg-red-500/25 dark:text-red-300"
                >
                  Heavy smog
                </button>
              </div>
            </div>

            {/* Sliders */}
            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs font-semibold">
                  <label htmlFor="sim-pm25">PM2.5 (µg/m³)</label>
                  <span className="font-mono text-cyan-500">{Math.round(sim.pm25)}</span>
                </div>
                <input
                  id="sim-pm25"
                  type="range"
                  min={0}
                  max={400}
                  value={sim.pm25}
                  onChange={(e) => updateSim({ pm25: Number(e.target.value) })}
                  className="mt-1 w-full accent-cyan-500"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold">
                  <label htmlFor="sim-pm10">PM10 (µg/m³)</label>
                  <span className="font-mono text-amber-500">{Math.round(sim.pm10)}</span>
                </div>
                <input
                  id="sim-pm10"
                  type="range"
                  min={0}
                  max={600}
                  value={sim.pm10}
                  onChange={(e) => updateSim({ pm10: Number(e.target.value) })}
                  className="mt-1 w-full accent-amber-500"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold">
                  <label htmlFor="sim-speed">Vehicle Speed (km/h)</label>
                  <span className="font-mono text-teal-500">{Math.round(sim.speedKmh)}</span>
                </div>
                <input
                  id="sim-speed"
                  type="range"
                  min={0}
                  max={60}
                  value={sim.speedKmh}
                  onChange={(e) => updateSim({ speedKmh: Number(e.target.value) })}
                  className="mt-1 w-full accent-teal-500"
                />
              </div>
            </div>

            {/* GPS & Drift */}
            <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="sim-lat" className="block text-[11px] text-slate-500">
                    Latitude
                  </label>
                  <input
                    id="sim-lat"
                    type="number"
                    step="0.0001"
                    value={sim.lat}
                    onChange={(e) => updateSim({ lat: Number(e.target.value) })}
                    className="mt-0.5 w-full rounded border border-slate-300 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label htmlFor="sim-lon" className="block text-[11px] text-slate-500">
                    Longitude
                  </label>
                  <input
                    id="sim-lon"
                    type="number"
                    step="0.0001"
                    value={sim.lon}
                    onChange={(e) => updateSim({ lon: Number(e.target.value) })}
                    className="mt-0.5 w-full rounded border border-slate-300 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold dark:bg-slate-800">
                <span>Drive route (Lucknow loop)</span>
                <input
                  type="checkbox"
                  checked={sim.driveRoute}
                  onChange={(e) => updateSim({ driveRoute: e.target.checked })}
                  className="h-4 w-4 accent-teal-500"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold dark:bg-slate-800">
                <span>Auto-drift PM values</span>
                <input
                  type="checkbox"
                  checked={sim.autoDrift}
                  onChange={(e) => updateSim({ autoDrift: e.target.checked })}
                  className="h-4 w-4 accent-teal-500"
                />
              </label>
            </div>

            {/* Fault Injectors */}
            <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-red-500">
                Fault Injectors
              </span>

              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-red-500/20 bg-red-500/5 px-3 py-2 text-xs font-semibold">
                <span>Tank LOW</span>
                <input
                  type="checkbox"
                  checked={sim.tankLow}
                  onChange={(e) => updateSim({ tankLow: e.target.checked })}
                  className="h-4 w-4 accent-red-500"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-red-500/20 bg-red-500/5 px-3 py-2 text-xs font-semibold">
                <span>PMS5003 disconnected</span>
                <input
                  type="checkbox"
                  checked={sim.pmsDisconnected}
                  onChange={(e) => updateSim({ pmsDisconnected: e.target.checked })}
                  className="h-4 w-4 accent-red-500"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-red-500/20 bg-red-500/5 px-3 py-2 text-xs font-semibold">
                <span>GPS signal lost</span>
                <input
                  type="checkbox"
                  checked={sim.gpsLost}
                  onChange={(e) => updateSim({ gpsLost: e.target.checked })}
                  className="h-4 w-4 accent-red-500"
                />
              </label>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

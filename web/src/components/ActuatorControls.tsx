import {
  CheckCircle2,
  CircleOff,
  Droplets,
  Fan,
  GitCommitHorizontal,
  Loader2,
  Lock,
  Waves,
} from 'lucide-react';
import { useVayuStore } from '../store/useVayuStore';
import type { ActuatorStatus, ActuatorVisualState, SprayLineState } from '../types';

function formatRuntime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

function StatusBadge({ state }: { state: ActuatorVisualState }) {
  switch (state) {
    case 'ON':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-500/40 dark:text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
          ON
        </span>
      );
    case 'PENDING':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-2.5 py-1 text-xs font-bold text-amber-700 ring-1 ring-amber-500/40 animate-pulse dark:text-amber-300">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          PENDING
        </span>
      );
    case 'LOCKED':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/20 px-2.5 py-1 text-xs font-bold text-red-700 ring-1 ring-red-500/40 dark:text-red-300">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          LOCKED
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-500/20 px-2.5 py-1 text-xs font-bold text-slate-600 ring-1 ring-slate-500/30 dark:text-slate-400">
          <CircleOff className="h-3.5 w-3.5" aria-hidden="true" />
          OFF
        </span>
      );
  }
}

const SPRAY_LINE_LABELS: Record<SprayLineState, { label: string; style: string }> = {
  idle: {
    label: 'Idle',
    style: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 ring-slate-500/30',
  },
  valve_opening: {
    label: 'Valve opening (1s)',
    style: 'bg-amber-500/20 text-amber-700 dark:text-amber-300 ring-amber-500/40 animate-pulse',
  },
  spraying: {
    label: 'Spraying active',
    style: 'bg-teal-500/20 text-teal-700 dark:text-teal-300 ring-teal-500/40',
  },
  pump_stopping: {
    label: 'Pump stopping',
    style: 'bg-amber-500/20 text-amber-700 dark:text-amber-300 ring-amber-500/40 animate-pulse',
  },
  valve_closing: {
    label: 'Valve closing (3s relief)',
    style: 'bg-amber-500/20 text-amber-700 dark:text-amber-300 ring-amber-500/40 animate-pulse',
  },
};

export function ActuatorControls() {
  const status = useVayuStore((s) => s.status);
  const isOffline = useVayuStore((s) => s.isOffline);
  const controlActuator = useVayuStore((s) => s.controlActuator);

  const isManual = status?.mode === 'MANUAL';
  const estop = status?.estop ?? false;

  const cards: Array<{
    key: 'blower' | 'pump' | 'valve';
    title: string;
    subtitle: string;
    icon: typeof Fan;
    data: ActuatorStatus;
  }> = [
    {
      key: 'blower',
      title: 'BLOWER',
      subtitle: 'Pre-filter + HEPA + Carbon',
      icon: Fan,
      data: status?.actuators.blower ?? {
        on: false,
        state: 'OFF',
        lockReason: null,
        runTodayS: 0,
      },
    },
    {
      key: 'pump',
      title: 'PUMP',
      subtitle: 'High-pressure water pump',
      icon: Droplets,
      data: status?.actuators.pump ?? {
        on: false,
        state: 'OFF',
        lockReason: null,
        runTodayS: 0,
      },
    },
    {
      key: 'valve',
      title: 'VALVE',
      subtitle: 'Solenoid spray line valve',
      icon: GitCommitHorizontal,
      data: status?.actuators.valve ?? {
        on: false,
        state: 'OFF',
        lockReason: null,
        runTodayS: 0,
      },
    },
  ];

  const sprayLine = status?.sprayLine ?? 'idle';
  const sprayMeta = SPRAY_LINE_LABELS[sprayLine];

  return (
    <section
      aria-labelledby="actuators-heading"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="actuators-heading"
          className="text-sm font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200"
        >
          Actuator Controls
        </h2>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {isManual ? 'MANUAL: Tap to toggle' : 'AUTO: Controlled by ESP32'}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {cards.map((card) => {
          const Icon = card.icon;
          const disabled = !isManual || estop || isOffline || card.data.state === 'LOCKED';
          const isOn = card.data.on;

          return (
            <div
              key={card.key}
              data-testid={`actuator-card-${card.key}`}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-lg ${
                      isOn
                        ? 'bg-emerald-500/20 text-emerald-500'
                        : 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <Icon
                      className={`h-5 w-5 ${isOn && card.key === 'blower' ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {card.title}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {card.subtitle}
                    </p>
                  </div>
                </div>
                <StatusBadge state={card.data.state} />
              </div>

              {card.data.lockReason && (
                <p className="mt-2 rounded bg-red-500/10 px-2 py-1 text-xs font-semibold text-red-600 dark:text-red-400">
                  Locked: {card.data.lockReason}
                </p>
              )}

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-200 pt-2.5 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Today:{' '}
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                    {formatRuntime(card.data.runTodayS)}
                  </span>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={isOn}
                  aria-label={`Toggle ${card.title}`}
                  disabled={disabled}
                  onClick={() => controlActuator(card.key, !isOn)}
                  className={`min-h-[40px] min-w-[84px] rounded-lg px-3 text-xs font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 disabled:cursor-not-allowed disabled:opacity-45 ${
                    isOn
                      ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                      : 'bg-slate-700 text-slate-100 hover:bg-slate-600'
                  }`}
                >
                  {isOn ? 'TURN OFF' : 'TURN ON'}
                </button>
              </div>
            </div>
          );
        })}

        {/* Fourth read-only SPRAY LINE state card */}
        <div
          data-testid="spray-line-card"
          className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-500">
                <Waves className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  SPRAY LINE
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Interlock sequence state
                </p>
              </div>
            </div>
            <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-400">
              Read-only
            </span>
          </div>

          <div className="mt-4 flex items-center justify-between">
            <span
              data-testid="spray-line-state"
              className={`inline-flex items-center rounded-full px-3 py-1.5 text-xs font-bold ring-1 ${sprayMeta.style}`}
            >
              {sprayMeta.label}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              1s open / 3s relief
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

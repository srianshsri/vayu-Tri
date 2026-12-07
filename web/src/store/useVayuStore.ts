import { create } from 'zustand';
import {
  DEFAULT_CONFIG,
  type ChartPoint,
  type EventLogEntry,
  type OperatingMode,
  type ReadingRecord,
  type SimulatorState,
  type StatusResponse,
  type SystemConfig,
} from '../types';

export const API_BASE =
  (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') ||
  'http://localhost:8080';

function toWsUrl(httpBase: string): string {
  if (httpBase.startsWith('https://')) {
    return httpBase.replace('https://', 'wss://') + '/ws';
  }
  return httpBase.replace('http://', 'ws://') + '/ws';
}

function formatTimeLabel(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

interface VayuStore {
  status: StatusResponse | null;
  config: SystemConfig;
  events: EventLogEntry[];
  readings: ReadingRecord[];
  chartHistory: ChartPoint[];
  sim: SimulatorState | null;
  lastDataAt: number;
  wsConnected: boolean;
  isOffline: boolean;
  theme: 'dark' | 'light';
  errorMsg: string | null;

  connect: () => () => void;
  toggleTheme: () => void;
  clearError: () => void;
  setMode: (mode: OperatingMode) => Promise<void>;
  controlActuator: (target: 'blower' | 'pump' | 'valve', on: boolean) => Promise<void>;
  updateConfig: (next: SystemConfig) => Promise<boolean>;
  resetConfigDefaults: () => Promise<boolean>;
  triggerEstop: () => Promise<void>;
  resetEstop: () => Promise<void>;
  updateSim: (patch: Partial<SimulatorState> & { preset?: 'clean' | 'dust' | 'smog' }) => Promise<void>;
}

export const useVayuStore = create<VayuStore>((set, get) => {
  let ws: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  let pollTimer: number | null = null;
  let offlineTimer: number | null = null;
  let disposed = false;

  const ingestStatus = (status: StatusResponse) => {
    const now = Date.now();
    const cutoff = now - 5 * 60 * 1000;
    const prevChart = get().chartHistory;
    const nextChart = [
      ...prevChart.filter((p) => p.ts >= cutoff),
      {
        ts: status.ts,
        timeLabel: formatTimeLabel(status.ts),
        pm25: status.readings.pm25,
        pm10: status.readings.pm10,
      },
    ];

    const prevReadings = get().readings;
    const lastRec = prevReadings[prevReadings.length - 1];
    let nextReadings = prevReadings;
    if (!lastRec || status.ts - lastRec.ts >= 900) {
      const rec: ReadingRecord = {
        timestamp: new Date(status.ts).toISOString(),
        ts: status.ts,
        lat: status.readings.lat,
        lon: status.readings.lon,
        speed_kmh: status.readings.speedKmh,
        pm25: status.readings.pm25,
        pm10: status.readings.pm10,
        aqi: status.readings.aqi,
        aqiCategory: status.readings.aqiCategory,
        blower: status.actuators.blower.on,
        pump: status.actuators.pump.on,
        valve: status.actuators.valve.on,
        mode: status.mode,
      };
      nextReadings = [...prevReadings.slice(-499), rec];
    }

    set({
      status,
      chartHistory: nextChart,
      readings: nextReadings,
      lastDataAt: now,
      isOffline: false,
    });
  };

  const fetchInitialMeta = async () => {
    try {
      const [cfgRes, evRes, rdRes] = await Promise.all([
        fetch(`${API_BASE}/api/config`),
        fetch(`${API_BASE}/api/events?limit=200`),
        fetch(`${API_BASE}/api/readings?limit=500`),
      ]);
      if (cfgRes.ok) {
        set({ config: await cfgRes.json() });
      }
      if (evRes.ok) {
        set({ events: await evRes.json() });
      }
      if (rdRes.ok) {
        const readings: ReadingRecord[] = await rdRes.json();
        const cutoff = Date.now() - 5 * 60 * 1000;
        const chartHistory: ChartPoint[] = readings
          .filter((r) => r.ts >= cutoff)
          .map((r) => ({
            ts: r.ts,
            timeLabel: formatTimeLabel(r.ts),
            pm25: r.pm25,
            pm10: r.pm10,
          }));
        set({ readings, chartHistory });
      }
    } catch {
      // Handled by offline monitor
    }
  };

  const pollStatus = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/status`);
      if (res.ok) {
        const status: StatusResponse = await res.json();
        ingestStatus(status);
      }
    } catch {
      // Handled by offline monitor
    }
  };

  const startPolling = () => {
    if (pollTimer !== null) return;
    pollStatus();
    pollTimer = window.setInterval(pollStatus, 2000);
  };

  const stopPolling = () => {
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  const connectWs = () => {
    if (disposed) return;
    try {
      ws = new WebSocket(toWsUrl(API_BASE));
      ws.onopen = () => {
        set({ wsConnected: true });
        stopPolling();
        fetchInitialMeta();
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'init') {
            if (msg.status) ingestStatus(msg.status);
            if (Array.isArray(msg.events)) set({ events: msg.events });
            if (Array.isArray(msg.readings)) {
              const readings: ReadingRecord[] = msg.readings;
              const cutoff = Date.now() - 5 * 60 * 1000;
              set({
                readings,
                chartHistory: readings
                  .filter((r) => r.ts >= cutoff)
                  .map((r) => ({
                    ts: r.ts,
                    timeLabel: formatTimeLabel(r.ts),
                    pm25: r.pm25,
                    pm10: r.pm10,
                  })),
              });
            }
            if (msg.sim !== undefined) set({ sim: msg.sim });
          } else if (msg.type === 'status' && msg.status) {
            ingestStatus(msg.status);
          } else if (msg.type === 'event' && msg.event) {
            set((s) => {
              if (s.events.some((e) => e.id === msg.event.id)) {
                return s;
              }
              return {
                events: [...s.events.slice(-499), msg.event],
              };
            });
          }
        } catch {
          // Ignore malformed message
        }
      };
      ws.onclose = () => {
        set({ wsConnected: false });
        if (!disposed) {
          startPolling();
          reconnectTimer = window.setTimeout(connectWs, 3000);
        }
      };
      ws.onerror = () => {
        ws?.close();
      };
    } catch {
      startPolling();
      if (!disposed) {
        reconnectTimer = window.setTimeout(connectWs, 3000);
      }
    }
  };

  return {
    status: null,
    config: DEFAULT_CONFIG,
    events: [],
    readings: [],
    chartHistory: [],
    sim: null,
    lastDataAt: 0,
    wsConnected: false,
    isOffline: false,
    theme: 'dark',
    errorMsg: null,

    connect: () => {
      disposed = false;
      fetchInitialMeta();
      connectWs();
      offlineTimer = window.setInterval(() => {
        const { lastDataAt } = get();
        if (lastDataAt === 0 || Date.now() - lastDataAt > 6000) {
          set({ isOffline: true });
        }
      }, 1000);

      return () => {
        disposed = true;
        ws?.close();
        stopPolling();
        if (reconnectTimer !== null) clearTimeout(reconnectTimer);
        if (offlineTimer !== null) clearInterval(offlineTimer);
      };
    },

    toggleTheme: () => {
      const next = get().theme === 'dark' ? 'light' : 'dark';
      document.documentElement.classList.remove('dark', 'light');
      document.documentElement.classList.add(next);
      set({ theme: next });
    },

    clearError: () => set({ errorMsg: null }),

    setMode: async (mode) => {
      const res = await fetch(`${API_BASE}/api/mode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      });
      const data = await res.json();
      if (!res.ok) {
        set({ errorMsg: data.error || 'Failed to change mode' });
        return;
      }
      ingestStatus(data);
    },

    controlActuator: async (target, on) => {
      const res = await fetch(`${API_BASE}/api/control`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target, on }),
      });
      const data = await res.json();
      if (!res.ok) {
        set({ errorMsg: data.error || `Failed to set ${target}` });
        return;
      }
      ingestStatus(data);
    },

    updateConfig: async (next) => {
      const res = await fetch(`${API_BASE}/api/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      const data = await res.json();
      if (!res.ok) {
        set({ errorMsg: data.error || 'Invalid configuration' });
        return false;
      }
      set({ config: data, errorMsg: null });
      return true;
    },

    resetConfigDefaults: async () => {
      return get().updateConfig({ ...DEFAULT_CONFIG });
    },

    triggerEstop: async () => {
      const res = await fetch(`${API_BASE}/api/estop`, { method: 'POST' });
      if (res.ok) {
        ingestStatus(await res.json());
      }
    },

    resetEstop: async () => {
      const res = await fetch(`${API_BASE}/api/estop/reset`, { method: 'POST' });
      if (res.ok) {
        ingestStatus(await res.json());
      }
    },

    updateSim: async (patch) => {
      const res = await fetch(`${API_BASE}/api/sim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        set({ sim: await res.json() });
      }
    },
  };
});

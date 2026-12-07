import http from 'node:http';
import cors from 'cors';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  applyManualControl,
  buildStatusResponse,
  createInitialState,
  decide,
  resetEstop,
  setMode,
  triggerEstop,
  type PendingEvent,
} from './logic.js';
import { createInitialSimulator, SIM_PRESETS, stepSimulator } from './simulator.js';
import {
  DEFAULT_CONFIG,
  type EventLogEntry,
  type OperatingMode,
  type ReadingRecord,
  type SystemConfig,
} from './types.js';

const SOURCE: 'simulator' | 'hardware' =
  process.env.SOURCE === 'hardware' ? 'hardware' : 'simulator';
const PORT = Number(process.env.PORT ?? 8080);

const MAX_READINGS = 5000;
const MAX_EVENTS = 500;

let config: SystemConfig = { ...DEFAULT_CONFIG };
let state = createInitialState(Date.now());
const sim = createInitialSimulator();
const readingsHistory: ReadingRecord[] = [];
const eventLog: EventLogEntry[] = [];
let eventSeq = 1;

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function broadcastJson(payload: unknown): void {
  const data = JSON.stringify(payload);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  }
}

function pushEvents(pending: PendingEvent[], ts = Date.now()): void {
  for (const ev of pending) {
    const entry: EventLogEntry = {
      id: `ev-${ts}-${eventSeq++}`,
      ts,
      level: ev.level,
      message: ev.message,
    };
    eventLog.push(entry);
    if (eventLog.length > MAX_EVENTS) {
      eventLog.shift();
    }
    broadcastJson({ type: 'event', event: entry });
  }
}

pushEvents([
  {
    level: 'info',
    message: `Vayu-tri controller started in ${SOURCE.toUpperCase()} mode (30s sensor warm-up)`,
  },
]);

function pushStatus(nowMs = Date.now()): void {
  const status = buildStatusResponse(state, SOURCE, nowMs);
  broadcastJson({ type: 'status', status });
}

// REST Endpoints
app.get('/api/status', (_req, res) => {
  res.json(buildStatusResponse(state, SOURCE, Date.now()));
});

app.post('/api/control', (req, res) => {
  const { target, on } = req.body ?? {};
  if (
    (target !== 'blower' && target !== 'pump' && target !== 'valve') ||
    typeof on !== 'boolean'
  ) {
    res.status(400).json({ error: 'Invalid body: expected { target: "blower"|"pump"|"valve", on: boolean }' });
    return;
  }

  const nowMs = Date.now();
  const result = applyManualControl(state, config, target, on, nowMs);
  if (!result.ok) {
    pushEvents([result.event], nowMs);
    res.status(409).json({ error: result.error });
    return;
  }

  state = result.nextState;
  pushEvents(result.events, nowMs);
  pushStatus(nowMs);
  res.json(buildStatusResponse(state, SOURCE, nowMs));
});

app.post('/api/mode', (req, res) => {
  const { mode } = req.body ?? {};
  if (mode !== 'AUTO' && mode !== 'MANUAL') {
    res.status(400).json({ error: 'Invalid body: expected { mode: "AUTO"|"MANUAL" }' });
    return;
  }

  const nowMs = Date.now();
  const result = setMode(state, mode as OperatingMode);
  if (!result.ok) {
    pushEvents([{ level: 'warning', message: result.error }], nowMs);
    res.status(409).json({ error: result.error });
    return;
  }

  state = result.nextState;
  pushEvents(result.events, nowMs);

  // Immediately evaluate AUTO logic when switching to AUTO
  if (mode === 'AUTO') {
    const dec = decide(state, config, nowMs);
    state = dec.nextState;
    pushEvents(dec.events, nowMs);
  }

  pushStatus(nowMs);
  res.json(buildStatusResponse(state, SOURCE, nowMs));
});

app.get('/api/config', (_req, res) => {
  res.json(config);
});

app.post('/api/config', (req, res) => {
  const body = req.body ?? {};
  const next: SystemConfig = {
    sprayOnPm10: Number(body.sprayOnPm10 ?? config.sprayOnPm10),
    sprayOffPm10: Number(body.sprayOffPm10 ?? config.sprayOffPm10),
    filterOnPm25: Number(body.filterOnPm25 ?? config.filterOnPm25),
    filterOffPm25: Number(body.filterOffPm25 ?? config.filterOffPm25),
    minSpeedKmh: Number(body.minSpeedKmh ?? config.minSpeedKmh),
    requireMovement:
      typeof body.requireMovement === 'boolean'
        ? body.requireMovement
        : config.requireMovement,
    minOnS: Number(body.minOnS ?? config.minOnS),
    minOffS: Number(body.minOffS ?? config.minOffS),
  };

  if (
    !Number.isFinite(next.sprayOnPm10) ||
    !Number.isFinite(next.sprayOffPm10) ||
    !Number.isFinite(next.filterOnPm25) ||
    !Number.isFinite(next.filterOffPm25) ||
    !Number.isFinite(next.minSpeedKmh) ||
    !Number.isFinite(next.minOnS) ||
    !Number.isFinite(next.minOffS)
  ) {
    res.status(422).json({ error: 'All numeric config values must be finite numbers' });
    return;
  }

  if (next.sprayOnPm10 <= next.sprayOffPm10) {
    res.status(422).json({ error: 'Spray ON threshold must be greater than Spray OFF threshold' });
    return;
  }

  if (next.filterOnPm25 <= next.filterOffPm25) {
    res.status(422).json({ error: 'Filter ON threshold must be greater than Filter OFF threshold' });
    return;
  }

  if (next.minOnS < 0 || next.minOffS < 0 || next.minSpeedKmh < 0) {
    res.status(422).json({ error: 'Timings and minimum speed must be non-negative' });
    return;
  }

  config = next;
  const nowMs = Date.now();
  pushEvents(
    [
      {
        level: 'info',
        message: `Config updated: Spray ${config.sprayOnPm10}/${config.sprayOffPm10}, Filter ${config.filterOnPm25}/${config.filterOffPm25}, MinSpd ${config.minSpeedKmh}km/h`,
      },
    ],
    nowMs
  );
  res.json(config);
});

app.post('/api/estop', (_req, res) => {
  const nowMs = Date.now();
  const result = triggerEstop(state, nowMs);
  state = result.nextState;
  pushEvents(result.events, nowMs);
  pushStatus(nowMs);
  res.json(buildStatusResponse(state, SOURCE, nowMs));
});

app.post('/api/estop/reset', (_req, res) => {
  const nowMs = Date.now();
  const result = resetEstop(state);
  state = result.nextState;
  pushEvents(result.events, nowMs);
  pushStatus(nowMs);
  res.json(buildStatusResponse(state, SOURCE, nowMs));
});

app.get('/api/readings', (req, res) => {
  const limitRaw = Number(req.query.limit ?? 500);
  const limit = Number.isFinite(limitRaw)
    ? Math.max(1, Math.min(MAX_READINGS, Math.floor(limitRaw)))
    : 500;
  res.json(readingsHistory.slice(-limit));
});

app.get('/api/readings.csv', (_req, res) => {
  const header =
    'timestamp,lat,lon,speed_kmh,pm25,pm10,aqi,blower,pump,valve,mode';
  const rows = readingsHistory.map((r) =>
    [
      r.timestamp,
      r.lat,
      r.lon,
      r.speed_kmh,
      r.pm25,
      r.pm10,
      r.aqi,
      r.blower ? 1 : 0,
      r.pump ? 1 : 0,
      r.valve ? 1 : 0,
      r.mode,
    ].join(',')
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="vayu-tri-readings.csv"');
  res.send([header, ...rows].join('\n'));
});

app.get('/api/events', (req, res) => {
  const limitRaw = Number(req.query.limit ?? 200);
  const limit = Number.isFinite(limitRaw)
    ? Math.max(1, Math.min(MAX_EVENTS, Math.floor(limitRaw)))
    : 200;
  res.json(eventLog.slice(-limit));
});

app.get('/api/sim', (_req, res) => {
  if (SOURCE !== 'simulator') {
    res.status(404).json({ error: 'Simulator disabled in hardware mode' });
    return;
  }
  res.json(sim);
});

app.post('/api/sim', (req, res) => {
  if (SOURCE !== 'simulator') {
    res.status(404).json({ error: 'Simulator disabled in hardware mode' });
    return;
  }

  const body = req.body ?? {};
  const nowMs = Date.now();

  if (body.preset && body.preset in SIM_PRESETS) {
    const p = SIM_PRESETS[body.preset as keyof typeof SIM_PRESETS];
    sim.pm25 = p.pm25;
    sim.pm10 = p.pm10;
    pushEvents([{ level: 'info', message: `Simulator preset applied: ${body.preset}` }], nowMs);
  }

  if (typeof body.pm25 === 'number' && Number.isFinite(body.pm25)) {
    sim.pm25 = Math.max(0, Math.min(400, body.pm25));
  }
  if (typeof body.pm10 === 'number' && Number.isFinite(body.pm10)) {
    sim.pm10 = Math.max(0, Math.min(600, body.pm10));
  }
  if (typeof body.speedKmh === 'number' && Number.isFinite(body.speedKmh)) {
    sim.speedKmh = Math.max(0, Math.min(60, body.speedKmh));
  }
  if (typeof body.lat === 'number' && Number.isFinite(body.lat)) {
    sim.lat = body.lat;
  }
  if (typeof body.lon === 'number' && Number.isFinite(body.lon)) {
    sim.lon = body.lon;
  }
  if (typeof body.driveRoute === 'boolean') {
    sim.driveRoute = body.driveRoute;
  }
  if (typeof body.autoDrift === 'boolean') {
    sim.autoDrift = body.autoDrift;
  }
  if (typeof body.tankLow === 'boolean') {
    if (sim.tankLow !== body.tankLow) {
      pushEvents(
        [
          {
            level: body.tankLow ? 'warning' : 'info',
            message: body.tankLow ? 'Simulator: Tank LOW fault injected' : 'Simulator: Tank level restored',
          },
        ],
        nowMs
      );
    }
    sim.tankLow = body.tankLow;
  }
  if (typeof body.pmsDisconnected === 'boolean') {
    if (sim.pmsDisconnected !== body.pmsDisconnected) {
      pushEvents(
        [
          {
            level: body.pmsDisconnected ? 'warning' : 'info',
            message: body.pmsDisconnected
              ? 'Simulator: PMS5003 disconnected (5s timeout pending)'
              : 'Simulator: PMS5003 reconnected',
          },
        ],
        nowMs
      );
    }
    sim.pmsDisconnected = body.pmsDisconnected;
  }
  if (typeof body.gpsLost === 'boolean') {
    if (sim.gpsLost !== body.gpsLost) {
      pushEvents(
        [
          {
            level: body.gpsLost ? 'warning' : 'info',
            message: body.gpsLost ? 'Simulator: GPS signal lost' : 'Simulator: GPS fix restored',
          },
        ],
        nowMs
      );
    }
    sim.gpsLost = body.gpsLost;
  }

  // Sync immediate simulator changes to state
  state.tankLow = sim.tankLow;
  state.readings.gpsFix = !sim.gpsLost;
  state.readings.speedKmh = sim.gpsLost ? 0 : sim.speedKmh;
  state.readings.lat = sim.lat;
  state.readings.lon = sim.lon;
  if (!sim.pmsDisconnected) {
    state.readings.pm25 = sim.pm25;
    state.readings.pm10 = sim.pm10;
    state.lastValidPmAt = nowMs;
  }

  pushStatus(nowMs);
  res.json(sim);
});

wss.on('connection', (ws) => {
  ws.send(
    JSON.stringify({
      type: 'init',
      status: buildStatusResponse(state, SOURCE, Date.now()),
      events: eventLog.slice(-200),
      readings: readingsHistory.slice(-500),
      sim: SOURCE === 'simulator' ? sim : null,
    })
  );
});

// 1 Hz main control & telemetry loop (500ms decision sub-tick for crisp 1.0s/3.0s interlocks)
let subTick = 0;
setInterval(() => {
  const nowMs = Date.now();
  subTick++;

  if (SOURCE === 'simulator' && subTick % 2 === 0) {
    stepSimulator(sim, 1);
    state.tankLow = sim.tankLow;
    state.readings.gpsFix = !sim.gpsLost;
    state.readings.speedKmh = sim.gpsLost ? 0 : sim.speedKmh;
    state.readings.lat = sim.lat;
    state.readings.lon = sim.lon;
    if (!sim.pmsDisconnected) {
      state.readings.pm25 = sim.pm25;
      state.readings.pm10 = sim.pm10;
      state.lastValidPmAt = nowMs;
    }
  }

  const dec = decide(state, config, nowMs);
  state = dec.nextState;
  pushEvents(dec.events, nowMs);

  // Record & broadcast every 1s
  if (subTick % 2 === 0) {
    const status = buildStatusResponse(state, SOURCE, nowMs);
    const rec: ReadingRecord = {
      timestamp: new Date(nowMs).toISOString(),
      ts: nowMs,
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
    readingsHistory.push(rec);
    if (readingsHistory.length > MAX_READINGS) {
      readingsHistory.shift();
    }
    broadcastJson({ type: 'status', status });
  }
}, 500);

server.listen(PORT, () => {
  console.log(`Vayu-tri server listening on http://localhost:${PORT} (SOURCE=${SOURCE})`);
});

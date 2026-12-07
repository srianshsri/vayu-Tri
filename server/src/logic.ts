import { computeAqi } from './aqi.js';
import type {
  ActuatorInternal,
  ActuatorStatus,
  EventLevel,
  OperatingMode,
  SprayLineState,
  StatusResponse,
  SystemConfig,
  SystemState,
} from './types.js';

export const VALVE_BEFORE_PUMP_MS = 1000;
export const PUMP_BEFORE_VALVE_RELIEF_MS = 3000;
export const SENSOR_FAULT_TIMEOUT_MS = 5000;
export const SENSOR_WARMUP_MS = 30000;

export interface PendingEvent {
  level: EventLevel;
  message: string;
}

export interface DecideResult {
  nextState: SystemState;
  events: PendingEvent[];
}

export function getDayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function createInitialState(nowMs: number): SystemState {
  const initialChangedAt = nowMs - 60_000;
  return {
    mode: 'AUTO',
    estop: false,
    startedAt: nowMs,
    warmupUntil: nowMs + SENSOR_WARMUP_MS,
    lastValidPmAt: nowMs,
    sensorFault: false,
    tankLow: false,
    readings: {
      pm25: 20,
      pm10: 40,
      lat: 26.8467,
      lon: 80.9462,
      speedKmh: 20,
      gpsFix: true,
    },
    actuators: {
      blower: { on: false, changedAt: initialChangedAt, runTodayS: 0 },
      pump: { on: false, changedAt: initialChangedAt, runTodayS: 0 },
      valve: { on: false, changedAt: initialChangedAt, runTodayS: 0 },
    },
    sprayGoal: 'OFF',
    valveOpenedAt: null,
    pumpStoppedAt: null,
    lastTickAt: nowMs,
    dayKey: getDayKey(nowMs),
  };
}

function cloneState(state: SystemState): SystemState {
  return {
    ...state,
    readings: { ...state.readings },
    actuators: {
      blower: { ...state.actuators.blower },
      pump: { ...state.actuators.pump },
      valve: { ...state.actuators.valve },
    },
  };
}

export function canTurnOn(
  actuator: ActuatorInternal,
  config: SystemConfig,
  nowMs: number
): boolean {
  if (actuator.on) return true;
  return nowMs - actuator.changedAt >= config.minOffS * 1000;
}

export function canTurnOff(
  actuator: ActuatorInternal,
  config: SystemConfig,
  nowMs: number
): boolean {
  if (!actuator.on) return true;
  return nowMs - actuator.changedAt >= config.minOnS * 1000;
}

function accumulateRuntime(state: SystemState, nowMs: number): void {
  const currentDay = getDayKey(nowMs);
  if (currentDay !== state.dayKey) {
    state.dayKey = currentDay;
    state.actuators.blower.runTodayS = 0;
    state.actuators.pump.runTodayS = 0;
    state.actuators.valve.runTodayS = 0;
  }

  const dtSec = Math.max(0, (nowMs - state.lastTickAt) / 1000);
  if (dtSec > 0 && dtSec <= 10) {
    if (state.actuators.blower.on) state.actuators.blower.runTodayS += dtSec;
    if (state.actuators.pump.on) state.actuators.pump.runTodayS += dtSec;
    if (state.actuators.valve.on) state.actuators.valve.runTodayS += dtSec;
  }
  state.lastTickAt = nowMs;
}

export function decide(
  state: SystemState,
  config: SystemConfig,
  nowMs: number
): DecideResult {
  const next = cloneState(state);
  const events: PendingEvent[] = [];

  accumulateRuntime(next, nowMs);

  // 1. E-STOP LATCH: highest priority, overrides everything immediately
  if (next.estop) {
    next.actuators.pump.on = false;
    next.actuators.blower.on = false;
    next.actuators.valve.on = false;
    next.sprayGoal = 'OFF';
    next.valveOpenedAt = null;
    next.pumpStoppedAt = null;
    return { nextState: next, events };
  }

  // 2. SENSOR-FAULT FAILSAFE: 5s without valid PMS5003 data
  const pmTimedOut = nowMs - next.lastValidPmAt >= SENSOR_FAULT_TIMEOUT_MS;
  if (pmTimedOut) {
    if (!next.sensorFault) {
      next.sensorFault = true;
      events.push({
        level: 'fault',
        message: 'PMS5003 timeout (>5s): SENSOR FAULT active',
      });
    }
    if (next.mode === 'AUTO') {
      next.mode = 'MANUAL';
      next.sprayGoal = 'OFF';
      if (next.actuators.blower.on) {
        next.actuators.blower.on = false;
        next.actuators.blower.changedAt = nowMs;
      }
      if (next.actuators.pump.on) {
        next.actuators.pump.on = false;
        next.actuators.pump.changedAt = nowMs;
        next.pumpStoppedAt = nowMs;
      }
      events.push({
        level: 'fault',
        message:
          'SENSOR FAULT failsafe: spray & blower turned OFF, switched to MANUAL',
      });
    }
  } else if (next.sensorFault) {
    next.sensorFault = false;
    next.warmupUntil = nowMs + SENSOR_WARMUP_MS;
    events.push({
      level: 'info',
      message: 'PMS5003 signal restored: starting 30s sensor warm-up',
    });
  }

  // 3. DRY-RUN PROTECTION: Tank LOW forces pump off (valve closes after 3s relief)
  if (next.tankLow) {
    if (next.sprayGoal === 'ON') {
      next.sprayGoal = 'OFF';
    }
    if (next.actuators.pump.on) {
      next.actuators.pump.on = false;
      next.actuators.pump.changedAt = nowMs;
      next.pumpStoppedAt = nowMs;
      events.push({
        level: 'warning',
        message: 'Tank LOW dry-run protection: PUMP forced OFF (3s valve relief)',
      });
    }
  }

  // 4. AUTO LOGIC (only when AUTO, no sensor fault, and warm-up complete)
  const warmupDone = nowMs >= next.warmupUntil;
  if (next.mode === 'AUTO' && !next.sensorFault && warmupDone) {
    const effectiveSpeed = next.readings.gpsFix ? next.readings.speedKmh : 0;
    const speedOk = !config.requireMovement || effectiveSpeed >= config.minSpeedKmh;

    // Spray line decision
    if (next.readings.pm10 > config.sprayOnPm10 && !next.tankLow && speedOk) {
      if (next.sprayGoal !== 'ON') {
        if (
          canTurnOn(next.actuators.valve, config, nowMs) &&
          canTurnOn(next.actuators.pump, config, nowMs)
        ) {
          next.sprayGoal = 'ON';
          events.push({
            level: 'info',
            message: `AUTO: PM10 (${Math.round(next.readings.pm10)}) > ${config.sprayOnPm10} ug/m3, starting spray line`,
          });
        }
      }
    } else if (
      next.readings.pm10 < config.sprayOffPm10 ||
      next.tankLow ||
      !speedOk
    ) {
      if (next.sprayGoal === 'ON') {
        const mustStopImmediately = next.tankLow || !speedOk;
        const pumpMinOnMet = canTurnOff(next.actuators.pump, config, nowMs);
        if (mustStopImmediately || !next.actuators.pump.on || pumpMinOnMet) {
          next.sprayGoal = 'OFF';
          const reason = next.tankLow
            ? 'Tank LOW'
            : !speedOk
              ? next.readings.gpsFix
                ? `speed ${effectiveSpeed.toFixed(1)} < ${config.minSpeedKmh} km/h`
                : 'GPS signal lost (speed treated as 0)'
              : `PM10 (${Math.round(next.readings.pm10)}) < ${config.sprayOffPm10} ug/m3`;
          events.push({
            level: !speedOk || next.tankLow ? 'warning' : 'info',
            message: `AUTO: stopping spray line (${reason})`,
          });
        }
      }
    }

    // Blower decision
    if (next.readings.pm25 > config.filterOnPm25) {
      if (!next.actuators.blower.on && canTurnOn(next.actuators.blower, config, nowMs)) {
        next.actuators.blower.on = true;
        next.actuators.blower.changedAt = nowMs;
        events.push({
          level: 'info',
          message: `AUTO: PM2.5 (${Math.round(next.readings.pm25)}) > ${config.filterOnPm25} ug/m3, BLOWER ON`,
        });
      }
    } else if (next.readings.pm25 < config.filterOffPm25) {
      if (next.actuators.blower.on && canTurnOff(next.actuators.blower, config, nowMs)) {
        next.actuators.blower.on = false;
        next.actuators.blower.changedAt = nowMs;
        events.push({
          level: 'info',
          message: `AUTO: PM2.5 (${Math.round(next.readings.pm25)}) < ${config.filterOffPm25} ug/m3, BLOWER OFF`,
        });
      }
    }
  }

  // 5. SPRAY LINE INTERLOCK SEQUENCE (VALVE-BEFORE-PUMP & PUMP-BEFORE-VALVE)
  const wantSpray = next.sprayGoal === 'ON' && !next.tankLow;

  if (wantSpray) {
    next.pumpStoppedAt = null;
    if (!next.actuators.valve.on) {
      if (canTurnOn(next.actuators.valve, config, nowMs)) {
        next.actuators.valve.on = true;
        next.actuators.valve.changedAt = nowMs;
        next.valveOpenedAt = nowMs;
        events.push({
          level: 'info',
          message: 'Spray sequence: VALVE opened (1.0s delay before PUMP)',
        });
      }
    } else {
      const openedAt = next.valveOpenedAt ?? next.actuators.valve.changedAt;
      if (
        !next.actuators.pump.on &&
        nowMs - openedAt >= VALVE_BEFORE_PUMP_MS &&
        canTurnOn(next.actuators.pump, config, nowMs)
      ) {
        next.actuators.pump.on = true;
        next.actuators.pump.changedAt = nowMs;
        events.push({
          level: 'info',
          message: 'Spray sequence: PUMP started after 1.0s valve pre-open',
        });
      }
    }
  } else {
    if (next.actuators.pump.on) {
      next.actuators.pump.on = false;
      next.actuators.pump.changedAt = nowMs;
      next.pumpStoppedAt = nowMs;
      events.push({
        level: 'info',
        message: 'Spray shutdown: PUMP stopped, holding VALVE open 3.0s for pressure relief',
      });
    }

    if (next.actuators.valve.on && next.pumpStoppedAt !== null) {
      if (nowMs - next.pumpStoppedAt >= PUMP_BEFORE_VALVE_RELIEF_MS) {
        next.actuators.valve.on = false;
        next.actuators.valve.changedAt = nowMs;
        next.valveOpenedAt = null;
        next.pumpStoppedAt = null;
        events.push({
          level: 'info',
          message: 'Spray shutdown: VALVE closed after 3.0s pressure relief',
        });
      }
    } else if (
      next.mode === 'AUTO' &&
      next.actuators.valve.on &&
      !next.actuators.pump.on &&
      next.pumpStoppedAt === null &&
      canTurnOff(next.actuators.valve, config, nowMs)
    ) {
      next.actuators.valve.on = false;
      next.actuators.valve.changedAt = nowMs;
      next.valveOpenedAt = null;
      events.push({
        level: 'info',
        message: 'AUTO: VALVE closed (spray idle)',
      });
    }
  }

  return { nextState: next, events };
}

export function triggerEstop(state: SystemState, nowMs: number): DecideResult {
  const next = cloneState(state);
  // Pump off first, then blower & valve immediately
  next.actuators.pump.on = false;
  next.actuators.pump.changedAt = nowMs;
  next.actuators.blower.on = false;
  next.actuators.blower.changedAt = nowMs;
  next.actuators.valve.on = false;
  next.actuators.valve.changedAt = nowMs;
  next.estop = true;
  next.sprayGoal = 'OFF';
  next.valveOpenedAt = null;
  next.pumpStoppedAt = null;
  return {
    nextState: next,
    events: [
      {
        level: 'fault',
        message: 'EMERGENCY STOP triggered: PUMP, BLOWER, and VALVE forced OFF',
      },
    ],
  };
}

export function resetEstop(state: SystemState): DecideResult {
  const next = cloneState(state);
  next.estop = false;
  next.mode = 'MANUAL';
  next.sprayGoal = 'OFF';
  next.actuators.blower.on = false;
  next.actuators.pump.on = false;
  next.actuators.valve.on = false;
  next.valveOpenedAt = null;
  next.pumpStoppedAt = null;
  return {
    nextState: next,
    events: [
      {
        level: 'warning',
        message: 'E-STOP reset: system returned to MANUAL mode with all actuators OFF',
      },
    ],
  };
}

export function setMode(
  state: SystemState,
  mode: OperatingMode
): { ok: true; nextState: SystemState; events: PendingEvent[] } | { ok: false; error: string } {
  if (state.estop) {
    return { ok: false, error: 'Cannot change mode while E-STOP is active' };
  }
  if (state.mode === mode) {
    return { ok: true, nextState: state, events: [] };
  }
  const next = cloneState(state);
  next.mode = mode;
  // AUTO -> MANUAL keeps actuators in current state; sync sprayGoal with pump/valve
  if (mode === 'MANUAL') {
    next.sprayGoal = next.actuators.pump.on ? 'ON' : 'OFF';
  }
  return {
    ok: true,
    nextState: next,
    events: [
      {
        level: 'info',
        message: `Mode changed to ${mode}`,
      },
    ],
  };
}

export function applyManualControl(
  state: SystemState,
  config: SystemConfig,
  target: 'blower' | 'pump' | 'valve',
  on: boolean,
  nowMs: number
):
  | { ok: true; nextState: SystemState; events: PendingEvent[] }
  | { ok: false; error: string; event: PendingEvent } {
  if (state.estop) {
    const msg = 'E-STOP is latched: reset E-STOP before controlling actuators';
    return { ok: false, error: msg, event: { level: 'warning', message: msg } };
  }
  if (state.mode !== 'MANUAL') {
    const msg = 'Manual control rejected: switch to MANUAL mode first';
    return { ok: false, error: msg, event: { level: 'warning', message: msg } };
  }

  const next = cloneState(state);
  const events: PendingEvent[] = [];

  if (target === 'blower') {
    if (on === next.actuators.blower.on) {
      return { ok: true, nextState: next, events };
    }
    if (on && !canTurnOn(next.actuators.blower, config, nowMs)) {
      const msg = `BLOWER anti-chatter: wait ${config.minOffS}s minimum OFF time`;
      return { ok: false, error: msg, event: { level: 'warning', message: msg } };
    }
    if (!on && !canTurnOff(next.actuators.blower, config, nowMs)) {
      const msg = `BLOWER anti-chatter: wait ${config.minOnS}s minimum ON time`;
      return { ok: false, error: msg, event: { level: 'warning', message: msg } };
    }
    next.actuators.blower.on = on;
    next.actuators.blower.changedAt = nowMs;
    events.push({
      level: 'info',
      message: `MANUAL: BLOWER turned ${on ? 'ON' : 'OFF'}`,
    });
    return { ok: true, nextState: next, events };
  }

  if (target === 'pump') {
    if (on) {
      if (next.tankLow) {
        const msg = 'Tank low: PUMP cannot start (dry-run protection)';
        return { ok: false, error: msg, event: { level: 'warning', message: msg } };
      }
      if (!canTurnOn(next.actuators.pump, config, nowMs)) {
        const msg = `PUMP anti-chatter: wait ${config.minOffS}s minimum OFF time`;
        return { ok: false, error: msg, event: { level: 'warning', message: msg } };
      }
      next.sprayGoal = 'ON';
      next.pumpStoppedAt = null;
      if (!next.actuators.valve.on) {
        if (!canTurnOn(next.actuators.valve, config, nowMs)) {
          const msg = `VALVE anti-chatter: wait ${config.minOffS}s minimum OFF time`;
          return { ok: false, error: msg, event: { level: 'warning', message: msg } };
        }
        next.actuators.valve.on = true;
        next.actuators.valve.changedAt = nowMs;
        next.valveOpenedAt = nowMs;
        events.push({
          level: 'info',
          message: 'MANUAL PUMP ON: opening VALVE first (1.0s delay before PUMP)',
        });
      } else {
        const openedAt = next.valveOpenedAt ?? next.actuators.valve.changedAt;
        if (nowMs - openedAt >= VALVE_BEFORE_PUMP_MS) {
          next.actuators.pump.on = true;
          next.actuators.pump.changedAt = nowMs;
          events.push({ level: 'info', message: 'MANUAL: PUMP turned ON' });
        } else {
          events.push({
            level: 'info',
            message: 'MANUAL PUMP ON: waiting for 1.0s valve-open delay',
          });
        }
      }
      return { ok: true, nextState: next, events };
    } else {
      if (next.actuators.pump.on && !canTurnOff(next.actuators.pump, config, nowMs)) {
        const msg = `PUMP anti-chatter: wait ${config.minOnS}s minimum ON time`;
        return { ok: false, error: msg, event: { level: 'warning', message: msg } };
      }
      next.sprayGoal = 'OFF';
      if (next.actuators.pump.on) {
        next.actuators.pump.on = false;
        next.actuators.pump.changedAt = nowMs;
        next.pumpStoppedAt = nowMs;
        events.push({
          level: 'info',
          message: 'MANUAL: PUMP turned OFF (3.0s valve pressure relief started)',
        });
      } else {
        events.push({
          level: 'info',
          message: 'MANUAL: PUMP request cancelled',
        });
      }
      return { ok: true, nextState: next, events };
    }
  }

  // target === 'valve'
  if (on) {
    if (next.actuators.valve.on) {
      return { ok: true, nextState: next, events };
    }
    if (!canTurnOn(next.actuators.valve, config, nowMs)) {
      const msg = `VALVE anti-chatter: wait ${config.minOffS}s minimum OFF time`;
      return { ok: false, error: msg, event: { level: 'warning', message: msg } };
    }
    next.actuators.valve.on = true;
    next.actuators.valve.changedAt = nowMs;
    next.valveOpenedAt = nowMs;
    next.pumpStoppedAt = null;
    events.push({ level: 'info', message: 'MANUAL: VALVE turned ON' });
    return { ok: true, nextState: next, events };
  } else {
    if (next.actuators.pump.on || next.sprayGoal === 'ON') {
      const msg = 'Stop pump first';
      return { ok: false, error: msg, event: { level: 'warning', message: `VALVE OFF rejected: ${msg}` } };
    }
    if (next.pumpStoppedAt !== null && nowMs - next.pumpStoppedAt < PUMP_BEFORE_VALVE_RELIEF_MS) {
      const msg = 'Pressure relief in progress (wait 3s after pump stop)';
      return { ok: false, error: msg, event: { level: 'warning', message: `VALVE OFF rejected: ${msg}` } };
    }
    if (next.actuators.valve.on && !canTurnOff(next.actuators.valve, config, nowMs)) {
      const msg = `VALVE anti-chatter: wait ${config.minOnS}s minimum ON time`;
      return { ok: false, error: msg, event: { level: 'warning', message: msg } };
    }
    next.actuators.valve.on = false;
    next.actuators.valve.changedAt = nowMs;
    next.valveOpenedAt = null;
    next.pumpStoppedAt = null;
    events.push({ level: 'info', message: 'MANUAL: VALVE turned OFF' });
    return { ok: true, nextState: next, events };
  }
}

export function getSprayLineState(state: SystemState, nowMs: number): SprayLineState {
  if (state.actuators.pump.on && state.actuators.valve.on) {
    return 'spraying';
  }
  if (!state.actuators.pump.on && state.actuators.valve.on) {
    if (state.pumpStoppedAt !== null) {
      return nowMs - state.pumpStoppedAt < 1000 ? 'pump_stopping' : 'valve_closing';
    }
    if (state.sprayGoal === 'ON') {
      return 'valve_opening';
    }
  }
  return 'idle';
}

function pad16(text: string): string {
  return text.slice(0, 16).padEnd(16, ' ');
}

export function formatLcd(
  state: SystemState,
  aqi: number,
  category: string,
  nowMs: number
): { line1: string; line2: string } {
  if (state.estop) {
    return {
      line1: pad16('** E-STOP **'),
      line2: pad16('ALL OFF'),
    };
  }
  if (state.sensorFault) {
    return {
      line1: pad16('SENSOR FAULT'),
      line2: pad16('CHECK PMS5003'),
    };
  }

  // 6s cycle: 0..4s Page 1, 4..6s Page 2
  const elapsedSec = Math.floor((nowMs - state.startedAt) / 1000) % 6;
  const normalizedSec = elapsedSec < 0 ? elapsedSec + 6 : elapsedSec;

  if (normalizedSec < 4) {
    const shortCat = category === 'Satisfactory' ? 'Satisf.' : category;
    const speed = state.readings.gpsFix ? Math.round(state.readings.speedKmh) : 0;
    return {
      line1: pad16(`AQI:${aqi} ${shortCat}`),
      line2: pad16(`${speed}km/h ${state.mode}`),
    };
  }

  return {
    line1: pad16(`PM2.5:${Math.round(state.readings.pm25)}`),
    line2: pad16(`PM10:${Math.round(state.readings.pm10)}`),
  };
}

export function buildStatusResponse(
  state: SystemState,
  source: 'simulator' | 'hardware',
  nowMs: number
): StatusResponse {
  const { aqi, category } = computeAqi(state.readings.pm25, state.readings.pm10);
  const warmupRemainingS = Math.max(0, Math.ceil((state.warmupUntil - nowMs) / 1000));
  const sprayLine = getSprayLineState(state, nowMs);

  const blowerStatus: ActuatorStatus = {
    on: state.actuators.blower.on,
    state: state.estop
      ? 'LOCKED'
      : state.actuators.blower.on
        ? 'ON'
        : 'OFF',
    lockReason: state.estop ? 'E-STOP active' : null,
    runTodayS: Math.round(state.actuators.blower.runTodayS),
  };

  const pumpPending =
    !state.estop &&
    !state.tankLow &&
    !state.actuators.pump.on &&
    state.sprayGoal === 'ON' &&
    state.actuators.valve.on;

  const pumpStatus: ActuatorStatus = {
    on: state.actuators.pump.on,
    state: state.estop
      ? 'LOCKED'
      : state.tankLow
        ? 'LOCKED'
        : state.actuators.pump.on
          ? 'ON'
          : pumpPending
            ? 'PENDING'
            : 'OFF',
    lockReason: state.estop ? 'E-STOP active' : state.tankLow ? 'Tank low' : null,
    runTodayS: Math.round(state.actuators.pump.runTodayS),
  };

  const valvePending =
    !state.estop &&
    state.actuators.valve.on &&
    !state.actuators.pump.on &&
    state.pumpStoppedAt !== null;

  const valveStatus: ActuatorStatus = {
    on: state.actuators.valve.on,
    state: state.estop
      ? 'LOCKED'
      : valvePending
        ? 'PENDING'
        : state.actuators.valve.on
          ? 'ON'
          : 'OFF',
    lockReason: state.estop ? 'E-STOP active' : null,
    runTodayS: Math.round(state.actuators.valve.runTodayS),
  };

  return {
    ts: nowMs,
    source,
    mode: state.mode,
    estop: state.estop,
    warmupRemainingS,
    sensorFault: state.sensorFault,
    readings: {
      pm25: Math.round(state.readings.pm25 * 10) / 10,
      pm10: Math.round(state.readings.pm10 * 10) / 10,
      aqi,
      aqiCategory: category,
      lat: state.readings.lat,
      lon: state.readings.lon,
      speedKmh: Math.round(state.readings.speedKmh * 10) / 10,
      gpsFix: state.readings.gpsFix,
    },
    actuators: {
      blower: blowerStatus,
      pump: pumpStatus,
      valve: valveStatus,
    },
    sprayLine,
    tankLow: state.tankLow,
    lcd: formatLcd(state, aqi, category, nowMs),
  };
}

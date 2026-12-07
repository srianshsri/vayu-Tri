import { describe, expect, it } from 'vitest';
import { computeAqi, getAqiCategory } from '../aqi.js';
import {
  applyManualControl,
  createInitialState,
  decide,
  formatLcd,
  resetEstop,
  setMode,
  triggerEstop,
} from '../logic.js';
import { DEFAULT_CONFIG } from '../types.js';

describe('CPCB AQI calculation', () => {
  it('computes exact PM2.5 breakpoints at every band edge and clamps at 500', () => {
    expect(computeAqi(0, 0).aqi).toBe(0);
    expect(computeAqi(30, 0).aqi).toBe(50);
    expect(computeAqi(31, 0).aqi).toBe(51);
    expect(computeAqi(60, 0).aqi).toBe(100);
    expect(computeAqi(61, 0).aqi).toBe(101);
    expect(computeAqi(90, 0).aqi).toBe(200);
    expect(computeAqi(91, 0).aqi).toBe(201);
    expect(computeAqi(120, 0).aqi).toBe(300);
    expect(computeAqi(121, 0).aqi).toBe(301);
    expect(computeAqi(250, 0).aqi).toBe(400);
    expect(computeAqi(251, 0).aqi).toBe(401);
    expect(computeAqi(380, 0).aqi).toBe(500);
    expect(computeAqi(450, 0).aqi).toBe(500);
  });

  it('computes exact PM10 breakpoints at every band edge and takes max sub-index', () => {
    expect(computeAqi(0, 50).aqi).toBe(50);
    expect(computeAqi(0, 51).aqi).toBe(51);
    expect(computeAqi(0, 100).aqi).toBe(100);
    expect(computeAqi(0, 101).aqi).toBe(101);
    expect(computeAqi(0, 250).aqi).toBe(200);
    expect(computeAqi(0, 251).aqi).toBe(201);
    expect(computeAqi(0, 350).aqi).toBe(300);
    expect(computeAqi(0, 351).aqi).toBe(301);
    expect(computeAqi(0, 430).aqi).toBe(400);
    expect(computeAqi(0, 431).aqi).toBe(401);
    expect(computeAqi(0, 510).aqi).toBe(500);
    expect(computeAqi(0, 600).aqi).toBe(500);

    // Higher of PM2.5 and PM10 wins
    expect(computeAqi(20, 250).aqi).toBe(200);
    expect(getAqiCategory(200)).toBe('Moderate');
    expect(getAqiCategory(201)).toBe('Poor');
  });
});

describe('Control logic & safety interlocks', () => {
  const t0 = 1_700_000_000_000;
  const afterWarmup = t0 + 31_000;

  function stepWithValidPm(
    s: ReturnType<typeof createInitialState>,
    now: number
  ) {
    s.lastValidPmAt = now;
    return decide(s, DEFAULT_CONFIG, now).nextState;
  }

  it('pauses AUTO decisions during 30s sensor warm-up', () => {
    const s0 = createInitialState(t0);
    s0.readings.pm25 = 180;
    s0.readings.pm10 = 320;
    const nextState = stepWithValidPm(s0, t0 + 10_000);
    expect(nextState.actuators.blower.on).toBe(false);
    expect(nextState.actuators.valve.on).toBe(false);
    expect(nextState.actuators.pump.on).toBe(false);
  });

  it('enforces valve-before-pump (1.0s) and pump-before-valve (3.0s) in AUTO with hysteresis', () => {
    let s = createInitialState(t0);
    s.readings.pm10 = 200;
    s.readings.pm25 = 80;
    s.readings.speedKmh = 20;

    // At 31s, valve opens and blower turns on, but pump stays OFF
    s = stepWithValidPm(s, afterWarmup);
    expect(s.actuators.blower.on).toBe(true);
    expect(s.actuators.valve.on).toBe(true);
    expect(s.actuators.pump.on).toBe(false);

    // At 31.5s (< 1s), pump still OFF
    s = stepWithValidPm(s, afterWarmup + 500);
    expect(s.actuators.pump.on).toBe(false);

    // At 32.0s (>= 1s), pump turns ON
    s = stepWithValidPm(s, afterWarmup + 1000);
    expect(s.actuators.pump.on).toBe(true);

    // Hysteresis: PM10 drops to 120 (between OFF=100 and ON=150) -> stays ON
    s.readings.pm10 = 120;
    s.readings.pm25 = 50; // between OFF=45 and ON=60 -> blower stays ON
    s = stepWithValidPm(s, afterWarmup + 15_000);
    expect(s.actuators.pump.on).toBe(true);
    expect(s.actuators.blower.on).toBe(true);

    // PM10 drops below 100 and PM2.5 below 45 -> pump & blower stop, valve stays open 3s
    s.readings.pm10 = 90;
    s.readings.pm25 = 40;
    s = stepWithValidPm(s, afterWarmup + 16_000);
    expect(s.actuators.blower.on).toBe(false);
    expect(s.actuators.pump.on).toBe(false);
    expect(s.actuators.valve.on).toBe(true);

    // 2s later (< 3s relief), valve still open
    s = stepWithValidPm(s, afterWarmup + 18_000);
    expect(s.actuators.valve.on).toBe(true);

    // 3s later, valve closes
    s = stepWithValidPm(s, afterWarmup + 19_000);
    expect(s.actuators.valve.on).toBe(false);
  });

  it('enforces minimum ON and OFF anti-chatter times', () => {
    let s = createInitialState(t0);
    s.readings.pm25 = 90;
    s = stepWithValidPm(s, afterWarmup);
    expect(s.actuators.blower.on).toBe(true);

    // Drop PM2.5 below OFF threshold 2s later (< 10s minOnS) -> stays ON
    s.readings.pm25 = 20;
    s = stepWithValidPm(s, afterWarmup + 2_000);
    expect(s.actuators.blower.on).toBe(true);

    // At 10s -> turns OFF
    s = stepWithValidPm(s, afterWarmup + 10_000);
    expect(s.actuators.blower.on).toBe(false);

    // Spike PM2.5 3s later (< 10s minOffS) -> stays OFF
    s.readings.pm25 = 120;
    s = stepWithValidPm(s, afterWarmup + 13_000);
    expect(s.actuators.blower.on).toBe(false);

    // At 20s (10s after turn off) -> turns ON
    s = stepWithValidPm(s, afterWarmup + 20_000);
    expect(s.actuators.blower.on).toBe(true);
  });

  it('blocks AUTO spray when speed is below minimum or GPS is lost', () => {
    let s = createInitialState(t0);
    s.readings.pm10 = 250;
    s.readings.speedKmh = 2;
    s = stepWithValidPm(s, afterWarmup);
    expect(s.actuators.valve.on).toBe(false);
    expect(s.actuators.pump.on).toBe(false);

    // Increase speed >= 5 -> starts spray
    s.readings.speedKmh = 10;
    s = stepWithValidPm(s, afterWarmup + 1_000);
    expect(s.actuators.valve.on).toBe(true);
    s = stepWithValidPm(s, afterWarmup + 2_000);
    expect(s.actuators.pump.on).toBe(true);

    // GPS lost -> speed treated as 0 -> stops pump immediately
    s.readings.gpsFix = false;
    s = stepWithValidPm(s, afterWarmup + 3_000);
    expect(s.actuators.pump.on).toBe(false);
  });

  it('locks pump on Tank LOW and forces pump off with 3s valve relief', () => {
    let s = createInitialState(t0);
    s.readings.pm10 = 250;
    s = stepWithValidPm(s, afterWarmup);
    s = stepWithValidPm(s, afterWarmup + 1_000);
    expect(s.actuators.pump.on).toBe(true);

    s.tankLow = true;
    s = stepWithValidPm(s, afterWarmup + 2_000);
    expect(s.actuators.pump.on).toBe(false);
    expect(s.actuators.valve.on).toBe(true);

    s = stepWithValidPm(s, afterWarmup + 5_000);
    expect(s.actuators.valve.on).toBe(false);

    // Manual pump start also rejected when Tank LOW
    s = (setMode(s, 'MANUAL') as { ok: true; nextState: typeof s }).nextState;
    const res = applyManualControl(s, DEFAULT_CONFIG, 'pump', true, afterWarmup + 20_000);
    expect(res.ok).toBe(false);
  });

  it('triggers SENSOR FAULT after 5s without PM data and falls back to MANUAL', () => {
    let s = createInitialState(t0);
    s.readings.pm25 = 100;
    s.readings.pm10 = 200;
    s.lastValidPmAt = afterWarmup;
    s = decide(s, DEFAULT_CONFIG, afterWarmup).nextState;
    s = decide(s, DEFAULT_CONFIG, afterWarmup + 1_000).nextState;
    expect(s.actuators.blower.on).toBe(true);
    expect(s.actuators.pump.on).toBe(true);

    // 5s later with no new valid PM timestamp
    const faultRes = decide(s, DEFAULT_CONFIG, afterWarmup + 5_000);
    expect(faultRes.nextState.sensorFault).toBe(true);
    expect(faultRes.nextState.mode).toBe('MANUAL');
    expect(faultRes.nextState.actuators.blower.on).toBe(false);
    expect(faultRes.nextState.actuators.pump.on).toBe(false);
  });

  it('enforces E-STOP latch and returns to MANUAL with all OFF on reset', () => {
    let s = createInitialState(t0);
    s.readings.pm25 = 100;
    s.readings.pm10 = 200;
    s = decide(s, DEFAULT_CONFIG, afterWarmup).nextState;
    s = decide(s, DEFAULT_CONFIG, afterWarmup + 1_000).nextState;

    s = triggerEstop(s, afterWarmup + 2_000).nextState;
    expect(s.estop).toBe(true);
    expect(s.actuators.blower.on).toBe(false);
    expect(s.actuators.pump.on).toBe(false);
    expect(s.actuators.valve.on).toBe(false);

    // Mode change blocked while latched
    expect(setMode(s, 'MANUAL').ok).toBe(false);

    // Reset returns to MANUAL with everything OFF
    s = resetEstop(s).nextState;
    expect(s.estop).toBe(false);
    expect(s.mode).toBe('MANUAL');
    expect(s.actuators.blower.on).toBe(false);
  });

  it('rejects manual VALVE OFF while pump is running', () => {
    let s = createInitialState(t0);
    s = (setMode(s, 'MANUAL') as { ok: true; nextState: typeof s }).nextState;
    s = (applyManualControl(s, DEFAULT_CONFIG, 'pump', true, afterWarmup) as { ok: true; nextState: typeof s }).nextState;
    expect(s.actuators.valve.on).toBe(true);
    s = decide(s, DEFAULT_CONFIG, afterWarmup + 1_000).nextState;
    expect(s.actuators.pump.on).toBe(true);

    const valveOff = applyManualControl(s, DEFAULT_CONFIG, 'valve', false, afterWarmup + 2_000);
    expect(valveOff.ok).toBe(false);
    if (!valveOff.ok) {
      expect(valveOff.error).toBe('Stop pump first');
    }
  });

  it('formats 16x2 LCD pages and overrides for E-STOP and SENSOR FAULT', () => {
    const s = createInitialState(t0);
    const p1 = formatLcd(s, 187, 'Poor', t0 + 1_000);
    expect(p1.line1).toHaveLength(16);
    expect(p1.line2).toHaveLength(16);
    expect(p1.line1.trim()).toBe('AQI:187 Poor');
    expect(p1.line2.trim()).toBe('20km/h AUTO');

    const p2 = formatLcd(s, 187, 'Poor', t0 + 4_000);
    expect(p2.line1.trim()).toBe('PM2.5:20');
    expect(p2.line2.trim()).toBe('PM10:40');

    s.sensorFault = true;
    const faultLcd = formatLcd(s, 187, 'Poor', t0 + 1_000);
    expect(faultLcd.line1.trim()).toBe('SENSOR FAULT');
    expect(faultLcd.line2.trim()).toBe('CHECK PMS5003');

    s.estop = true;
    const estopLcd = formatLcd(s, 187, 'Poor', t0 + 1_000);
    expect(estopLcd.line1.trim()).toBe('** E-STOP **');
    expect(estopLcd.line2.trim()).toBe('ALL OFF');
  });
});

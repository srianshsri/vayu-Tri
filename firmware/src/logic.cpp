#include "logic.h"

#include <cmath>
#include <cstdio>

namespace vayutri {

namespace {

std::string pad16(const std::string& s) {
  std::string out = s.substr(0, 16);
  if (out.size() < 16) {
    out.append(16 - out.size(), ' ');
  }
  return out;
}

void accumulateRuntime(SystemState& state, uint64_t nowMs) {
  if (nowMs > state.lastTickAtMs) {
    float dtSec = static_cast<float>(nowMs - state.lastTickAtMs) / 1000.0f;
    if (dtSec > 0.0f && dtSec <= 10.0f) {
      if (state.blower.on) state.blower.runTodayS += dtSec;
      if (state.pump.on) state.pump.runTodayS += dtSec;
      if (state.valve.on) state.valve.runTodayS += dtSec;
    }
  }
  state.lastTickAtMs = nowMs;
}

}  // namespace

SystemState createInitialState(uint64_t nowMs) {
  SystemState s;
  s.mode = OperatingMode::MANUAL;  // Always boot in MANUAL with all actuators OFF
  s.estop = false;
  s.startedAtMs = nowMs;
  s.warmupUntilMs = nowMs + kSensorWarmupMs;
  s.lastValidPmAtMs = nowMs;
  s.sensorFault = false;
  s.tankLow = false;
  // Pre-seed changedAtMs in the past relative to boot only if nowMs >= 60000
  uint64_t initChanged = (nowMs >= 60000ULL) ? (nowMs - 60000ULL) : 0ULL;
  s.blower.on = false;
  s.blower.changedAtMs = initChanged;
  s.blower.runTodayS = 0.0f;
  s.pump.on = false;
  s.pump.changedAtMs = initChanged;
  s.pump.runTodayS = 0.0f;
  s.valve.on = false;
  s.valve.changedAtMs = initChanged;
  s.valve.runTodayS = 0.0f;
  s.sprayGoal = SprayGoal::OFF;
  s.hasValveOpenedAt = false;
  s.hasPumpStoppedAt = false;
  s.lastTickAtMs = nowMs;
  return s;
}

bool canTurnOn(const ActuatorInternal& act, const SystemConfig& cfg, uint64_t nowMs) {
  if (act.on) return true;
  if (nowMs < act.changedAtMs) return false;
  return (nowMs - act.changedAtMs) >= (static_cast<uint64_t>(cfg.minOffS) * 1000ULL);
}

bool canTurnOff(const ActuatorInternal& act, const SystemConfig& cfg, uint64_t nowMs) {
  if (!act.on) return true;
  if (nowMs < act.changedAtMs) return false;
  return (nowMs - act.changedAtMs) >= (static_cast<uint64_t>(cfg.minOnS) * 1000ULL);
}

DecideResult decide(const SystemState& state, const SystemConfig& config, uint64_t nowMs) {
  SystemState next = state;
  std::vector<PendingEvent> events;

  accumulateRuntime(next, nowMs);

  // 1. E-STOP LATCH: highest priority
  if (next.estop) {
    next.pump.on = false;
    next.blower.on = false;
    next.valve.on = false;
    next.sprayGoal = SprayGoal::OFF;
    next.hasValveOpenedAt = false;
    next.hasPumpStoppedAt = false;
    return {next, events};
  }

  // 2. SENSOR-FAULT FAILSAFE: 5s without valid PMS5003 frame
  bool pmTimedOut = (nowMs >= next.lastValidPmAtMs) &&
                    ((nowMs - next.lastValidPmAtMs) >= kSensorFaultTimeoutMs);
  if (pmTimedOut) {
    if (!next.sensorFault) {
      next.sensorFault = true;
      events.push_back({EventLevel::FAULT, "PMS5003 timeout (>5s): SENSOR FAULT active"});
    }
    if (next.mode == OperatingMode::AUTO) {
      next.mode = OperatingMode::MANUAL;
      next.sprayGoal = SprayGoal::OFF;
      if (next.blower.on) {
        next.blower.on = false;
        next.blower.changedAtMs = nowMs;
      }
      if (next.pump.on) {
        next.pump.on = false;
        next.pump.changedAtMs = nowMs;
        next.hasPumpStoppedAt = true;
        next.pumpStoppedAtMs = nowMs;
      }
      events.push_back(
          {EventLevel::FAULT, "SENSOR FAULT failsafe: spray & blower turned OFF, switched to MANUAL"});
    }
  } else if (next.sensorFault) {
    next.sensorFault = false;
    next.warmupUntilMs = nowMs + kSensorWarmupMs;
    events.push_back({EventLevel::INFO, "PMS5003 signal restored: starting 30s sensor warm-up"});
  }

  // 3. DRY-RUN PROTECTION: Tank LOW forces pump off immediately
  if (next.tankLow) {
    if (next.sprayGoal == SprayGoal::ON) {
      next.sprayGoal = SprayGoal::OFF;
    }
    if (next.pump.on) {
      next.pump.on = false;
      next.pump.changedAtMs = nowMs;
      next.hasPumpStoppedAt = true;
      next.pumpStoppedAtMs = nowMs;
      events.push_back(
          {EventLevel::WARNING, "Tank LOW dry-run protection: PUMP forced OFF (3s valve relief)"});
    }
  }

  // 4. AUTO LOGIC (when AUTO, no sensor fault, warm-up complete)
  bool warmupDone = nowMs >= next.warmupUntilMs;
  if (next.mode == OperatingMode::AUTO && !next.sensorFault && warmupDone) {
    float effectiveSpeed = next.readings.gpsFix ? next.readings.speedKmh : 0.0f;
    bool speedOk = !config.requireMovement || (effectiveSpeed >= config.minSpeedKmh);

    // Spray line decision
    if (next.readings.pm10 > config.sprayOnPm10 && !next.tankLow && speedOk) {
      if (next.sprayGoal != SprayGoal::ON) {
        if (canTurnOn(next.valve, config, nowMs) && canTurnOn(next.pump, config, nowMs)) {
          next.sprayGoal = SprayGoal::ON;
          events.push_back({EventLevel::INFO, "AUTO: PM10 above threshold, starting spray line"});
        }
      }
    } else if (next.readings.pm10 < config.sprayOffPm10 || next.tankLow || !speedOk) {
      if (next.sprayGoal == SprayGoal::ON) {
        bool mustStopImmediately = next.tankLow || !speedOk;
        bool pumpMinOnMet = canTurnOff(next.pump, config, nowMs);
        if (mustStopImmediately || !next.pump.on || pumpMinOnMet) {
          next.sprayGoal = SprayGoal::OFF;
          events.push_back(
              {(!speedOk || next.tankLow) ? EventLevel::WARNING : EventLevel::INFO,
               !speedOk ? "AUTO: stopping spray line (speed/GPS rule)"
                        : "AUTO: stopping spray line"});
        }
      }
    }

    // Blower decision
    if (next.readings.pm25 > config.filterOnPm25) {
      if (!next.blower.on && canTurnOn(next.blower, config, nowMs)) {
        next.blower.on = true;
        next.blower.changedAtMs = nowMs;
        events.push_back({EventLevel::INFO, "AUTO: PM2.5 above threshold, BLOWER ON"});
      }
    } else if (next.readings.pm25 < config.filterOffPm25) {
      if (next.blower.on && canTurnOff(next.blower, config, nowMs)) {
        next.blower.on = false;
        next.blower.changedAtMs = nowMs;
        events.push_back({EventLevel::INFO, "AUTO: PM2.5 below OFF threshold, BLOWER OFF"});
      }
    }
  }

  // 5. SPRAY LINE INTERLOCKS (VALVE-BEFORE-PUMP 1.0s & PUMP-BEFORE-VALVE 3.0s)
  bool wantSpray = (next.sprayGoal == SprayGoal::ON) && !next.tankLow;
  if (wantSpray) {
    next.hasPumpStoppedAt = false;
    if (!next.valve.on) {
      if (canTurnOn(next.valve, config, nowMs)) {
        next.valve.on = true;
        next.valve.changedAtMs = nowMs;
        next.hasValveOpenedAt = true;
        next.valveOpenedAtMs = nowMs;
        events.push_back({EventLevel::INFO, "Spray sequence: VALVE opened (1.0s delay before PUMP)"});
      }
    } else {
      uint64_t openedAt = next.hasValveOpenedAt ? next.valveOpenedAtMs : next.valve.changedAtMs;
      if (!next.pump.on && (nowMs >= openedAt) &&
          ((nowMs - openedAt) >= kValveBeforePumpMs) &&
          canTurnOn(next.pump, config, nowMs)) {
        next.pump.on = true;
        next.pump.changedAtMs = nowMs;
        events.push_back({EventLevel::INFO, "Spray sequence: PUMP started after 1.0s valve pre-open"});
      }
    }
  } else {
    if (next.pump.on) {
      next.pump.on = false;
      next.pump.changedAtMs = nowMs;
      next.hasPumpStoppedAt = true;
      next.pumpStoppedAtMs = nowMs;
      events.push_back(
          {EventLevel::INFO, "Spray shutdown: PUMP stopped, holding VALVE open 3.0s for pressure relief"});
    }

    if (next.valve.on && next.hasPumpStoppedAt) {
      if (nowMs >= next.pumpStoppedAtMs &&
          (nowMs - next.pumpStoppedAtMs) >= kPumpBeforeValveReliefMs) {
        next.valve.on = false;
        next.valve.changedAtMs = nowMs;
        next.hasValveOpenedAt = false;
        next.hasPumpStoppedAt = false;
        events.push_back({EventLevel::INFO, "Spray shutdown: VALVE closed after 3.0s pressure relief"});
      }
    } else if (next.mode == OperatingMode::AUTO && next.valve.on && !next.pump.on &&
               !next.hasPumpStoppedAt && canTurnOff(next.valve, config, nowMs)) {
      next.valve.on = false;
      next.valve.changedAtMs = nowMs;
      next.hasValveOpenedAt = false;
      events.push_back({EventLevel::INFO, "AUTO: VALVE closed (spray idle)"});
    }
  }

  return {next, events};
}

DecideResult triggerEstop(const SystemState& state, uint64_t nowMs) {
  SystemState next = state;
  next.pump.on = false;
  next.pump.changedAtMs = nowMs;
  next.blower.on = false;
  next.blower.changedAtMs = nowMs;
  next.valve.on = false;
  next.valve.changedAtMs = nowMs;
  next.estop = true;
  next.sprayGoal = SprayGoal::OFF;
  next.hasValveOpenedAt = false;
  next.hasPumpStoppedAt = false;
  return {next, {{EventLevel::FAULT, "EMERGENCY STOP triggered: PUMP, BLOWER, and VALVE forced OFF"}}};
}

ControlResult resetEstop(const SystemState& state, bool physicalButtonHeld) {
  if (physicalButtonHeld) {
    return {false, state, "Physical E-STOP button is still pressed",
            {{EventLevel::WARNING, "E-STOP reset rejected: physical button held"}}};
  }
  SystemState next = state;
  next.estop = false;
  next.mode = OperatingMode::MANUAL;
  next.sprayGoal = SprayGoal::OFF;
  next.blower.on = false;
  next.pump.on = false;
  next.valve.on = false;
  next.hasValveOpenedAt = false;
  next.hasPumpStoppedAt = false;
  return {true, next, "",
          {{EventLevel::WARNING, "E-STOP reset: system returned to MANUAL mode with all actuators OFF"}}};
}

ControlResult setMode(const SystemState& state, OperatingMode mode) {
  if (state.estop) {
    return {false, state, "Cannot change mode while E-STOP is active",
            {{EventLevel::WARNING, "Mode change rejected: E-STOP active"}}};
  }
  if (state.mode == mode) {
    return {true, state, "", {}};
  }
  SystemState next = state;
  next.mode = mode;
  if (mode == OperatingMode::MANUAL) {
    next.sprayGoal = next.pump.on ? SprayGoal::ON : SprayGoal::OFF;
  }
  return {true, next, "",
          {{EventLevel::INFO,
            mode == OperatingMode::AUTO ? "Mode changed to AUTO" : "Mode changed to MANUAL"}}};
}

ControlResult applyManualControl(const SystemState& state,
                                 const SystemConfig& config,
                                 ActuatorTarget target,
                                 bool on,
                                 uint64_t nowMs) {
  if (state.estop) {
    return {false, state, "E-STOP is latched: reset E-STOP before controlling actuators",
            {{EventLevel::WARNING, "Control rejected: E-STOP latched"}}};
  }
  if (state.mode != OperatingMode::MANUAL) {
    return {false, state, "Manual control rejected: switch to MANUAL mode first",
            {{EventLevel::WARNING, "Control rejected: not in MANUAL mode"}}};
  }

  SystemState next = state;
  std::vector<PendingEvent> events;

  if (target == ActuatorTarget::BLOWER) {
    if (on == next.blower.on) return {true, next, "", events};
    if (on && !canTurnOn(next.blower, config, nowMs)) {
      return {false, state, "BLOWER anti-chatter: minimum OFF time active",
              {{EventLevel::WARNING, "BLOWER ON rejected: anti-chatter"}}};
    }
    if (!on && !canTurnOff(next.blower, config, nowMs)) {
      return {false, state, "BLOWER anti-chatter: minimum ON time active",
              {{EventLevel::WARNING, "BLOWER OFF rejected: anti-chatter"}}};
    }
    next.blower.on = on;
    next.blower.changedAtMs = nowMs;
    events.push_back({EventLevel::INFO, on ? "MANUAL: BLOWER turned ON" : "MANUAL: BLOWER turned OFF"});
    return {true, next, "", events};
  }

  if (target == ActuatorTarget::PUMP) {
    if (on) {
      if (next.tankLow) {
        return {false, state, "Tank low: PUMP cannot start (dry-run protection)",
                {{EventLevel::WARNING, "PUMP ON rejected: Tank low"}}};
      }
      if (!canTurnOn(next.pump, config, nowMs)) {
        return {false, state, "PUMP anti-chatter: minimum OFF time active",
                {{EventLevel::WARNING, "PUMP ON rejected: anti-chatter"}}};
      }
      next.sprayGoal = SprayGoal::ON;
      next.hasPumpStoppedAt = false;
      if (!next.valve.on) {
        if (!canTurnOn(next.valve, config, nowMs)) {
          return {false, state, "VALVE anti-chatter: minimum OFF time active",
                  {{EventLevel::WARNING, "PUMP ON rejected: valve anti-chatter"}}};
        }
        next.valve.on = true;
        next.valve.changedAtMs = nowMs;
        next.hasValveOpenedAt = true;
        next.valveOpenedAtMs = nowMs;
        events.push_back({EventLevel::INFO, "MANUAL PUMP ON: opening VALVE first (1.0s delay before PUMP)"});
      } else {
        uint64_t openedAt = next.hasValveOpenedAt ? next.valveOpenedAtMs : next.valve.changedAtMs;
        if (nowMs >= openedAt && (nowMs - openedAt) >= kValveBeforePumpMs) {
          next.pump.on = true;
          next.pump.changedAtMs = nowMs;
          events.push_back({EventLevel::INFO, "MANUAL: PUMP turned ON"});
        } else {
          events.push_back({EventLevel::INFO, "MANUAL PUMP ON: waiting for 1.0s valve-open delay"});
        }
      }
      return {true, next, "", events};
    } else {
      if (next.pump.on && !canTurnOff(next.pump, config, nowMs)) {
        return {false, state, "PUMP anti-chatter: minimum ON time active",
                {{EventLevel::WARNING, "PUMP OFF rejected: anti-chatter"}}};
      }
      next.sprayGoal = SprayGoal::OFF;
      if (next.pump.on) {
        next.pump.on = false;
        next.pump.changedAtMs = nowMs;
        next.hasPumpStoppedAt = true;
        next.pumpStoppedAtMs = nowMs;
        events.push_back({EventLevel::INFO, "MANUAL: PUMP turned OFF (3.0s valve pressure relief started)"});
      } else {
        events.push_back({EventLevel::INFO, "MANUAL: PUMP request cancelled"});
      }
      return {true, next, "", events};
    }
  }

  // VALVE
  if (on) {
    if (next.valve.on) return {true, next, "", events};
    if (!canTurnOn(next.valve, config, nowMs)) {
      return {false, state, "VALVE anti-chatter: minimum OFF time active",
              {{EventLevel::WARNING, "VALVE ON rejected: anti-chatter"}}};
    }
    next.valve.on = true;
    next.valve.changedAtMs = nowMs;
    next.hasValveOpenedAt = true;
    next.valveOpenedAtMs = nowMs;
    next.hasPumpStoppedAt = false;
    events.push_back({EventLevel::INFO, "MANUAL: VALVE turned ON"});
    return {true, next, "", events};
  } else {
    if (next.pump.on || next.sprayGoal == SprayGoal::ON) {
      return {false, state, "Stop pump first",
              {{EventLevel::WARNING, "VALVE OFF rejected: Stop pump first"}}};
    }
    if (next.hasPumpStoppedAt && nowMs >= next.pumpStoppedAtMs &&
        (nowMs - next.pumpStoppedAtMs) < kPumpBeforeValveReliefMs) {
      return {false, state, "Pressure relief in progress (wait 3s after pump stop)",
              {{EventLevel::WARNING, "VALVE OFF rejected: relief in progress"}}};
    }
    if (next.valve.on && !canTurnOff(next.valve, config, nowMs)) {
      return {false, state, "VALVE anti-chatter: minimum ON time active",
              {{EventLevel::WARNING, "VALVE OFF rejected: anti-chatter"}}};
    }
    next.valve.on = false;
    next.valve.changedAtMs = nowMs;
    next.hasValveOpenedAt = false;
    next.hasPumpStoppedAt = false;
    events.push_back({EventLevel::INFO, "MANUAL: VALVE turned OFF"});
    return {true, next, "", events};
  }
}

DecideResult checkManualLinkTimeout(const SystemState& state,
                                    uint64_t nowMs,
                                    uint64_t lastClientActivityMs) {
  SystemState next = state;
  std::vector<PendingEvent> events;
  if (next.mode != OperatingMode::MANUAL || next.estop) {
    return {next, events};
  }
  bool anyOn = next.blower.on || next.pump.on || next.valve.on;
  if (!anyOn) {
    return {next, events};
  }
  if (nowMs >= lastClientActivityMs && (nowMs - lastClientActivityMs) >= kManualLinkTimeoutMs) {
    next.sprayGoal = SprayGoal::OFF;
    if (next.pump.on) {
      next.pump.on = false;
      next.pump.changedAtMs = nowMs;
      next.hasPumpStoppedAt = true;
      next.pumpStoppedAtMs = nowMs;
    }
    if (next.blower.on) {
      next.blower.on = false;
      next.blower.changedAtMs = nowMs;
    }
    events.push_back({EventLevel::WARNING, "Manual timeout, link lost"});
  }
  return {next, events};
}

SprayLineState getSprayLineState(const SystemState& state, uint64_t nowMs) {
  if (state.pump.on && state.valve.on) {
    return SprayLineState::SPRAYING;
  }
  if (!state.pump.on && state.valve.on) {
    if (state.hasPumpStoppedAt) {
      return (nowMs >= state.pumpStoppedAtMs && (nowMs - state.pumpStoppedAtMs) < 1000ULL)
                 ? SprayLineState::PUMP_STOPPING
                 : SprayLineState::VALVE_CLOSING;
    }
    if (state.sprayGoal == SprayGoal::ON) {
      return SprayLineState::VALVE_OPENING;
    }
  }
  return SprayLineState::IDLE;
}

ActuatorVisualState getActuatorVisualState(const SystemState& state, ActuatorTarget target) {
  if (state.estop) return ActuatorVisualState::LOCKED;
  if (target == ActuatorTarget::BLOWER) {
    return state.blower.on ? ActuatorVisualState::ON : ActuatorVisualState::OFF;
  }
  if (target == ActuatorTarget::PUMP) {
    if (state.tankLow) return ActuatorVisualState::LOCKED;
    if (state.pump.on) return ActuatorVisualState::ON;
    if (state.sprayGoal == SprayGoal::ON && state.valve.on) return ActuatorVisualState::PENDING;
    return ActuatorVisualState::OFF;
  }
  // VALVE
  if (state.valve.on && !state.pump.on && state.hasPumpStoppedAt) {
    return ActuatorVisualState::PENDING;
  }
  return state.valve.on ? ActuatorVisualState::ON : ActuatorVisualState::OFF;
}

LcdLines formatLcd(const SystemState& state, int aqi, AqiCategory category, uint64_t nowMs) {
  if (state.estop) {
    return {pad16("** E-STOP **"), pad16("ALL OFF")};
  }
  if (state.sensorFault) {
    return {pad16("SENSOR FAULT"), pad16("CHECK PMS5003")};
  }

  uint64_t elapsedSec = (nowMs >= state.startedAtMs) ? ((nowMs - state.startedAtMs) / 1000ULL) : 0ULL;
  uint64_t slot = elapsedSec % 6ULL;

  char buf1[24];
  char buf2[24];
  if (slot < 4ULL) {
    const char* catStr = (category == AqiCategory::Satisfactory) ? "Satisf." : aqiCategoryToString(category);
    int speed = state.readings.gpsFix ? static_cast<int>(std::lround(state.readings.speedKmh)) : 0;
    std::snprintf(buf1, sizeof(buf1), "AQI:%d %s", aqi, catStr);
    std::snprintf(buf2, sizeof(buf2), "%dkm/h %s", speed, modeToString(state.mode));
  } else {
    std::snprintf(buf1, sizeof(buf1), "PM2.5:%d", static_cast<int>(std::lround(state.readings.pm25)));
    std::snprintf(buf2, sizeof(buf2), "PM10:%d", static_cast<int>(std::lround(state.readings.pm10)));
  }
  return {pad16(buf1), pad16(buf2)};
}

const char* modeToString(OperatingMode m) {
  return (m == OperatingMode::AUTO) ? "AUTO" : "MANUAL";
}

const char* sprayLineToString(SprayLineState s) {
  switch (s) {
    case SprayLineState::IDLE:
      return "idle";
    case SprayLineState::VALVE_OPENING:
      return "valve_opening";
    case SprayLineState::SPRAYING:
      return "spraying";
    case SprayLineState::PUMP_STOPPING:
      return "pump_stopping";
    case SprayLineState::VALVE_CLOSING:
      return "valve_closing";
  }
  return "idle";
}

const char* visualStateToString(ActuatorVisualState s) {
  switch (s) {
    case ActuatorVisualState::OFF:
      return "OFF";
    case ActuatorVisualState::ON:
      return "ON";
    case ActuatorVisualState::PENDING:
      return "PENDING";
    case ActuatorVisualState::LOCKED:
      return "LOCKED";
  }
  return "OFF";
}

const char* eventLevelToString(EventLevel l) {
  switch (l) {
    case EventLevel::INFO:
      return "info";
    case EventLevel::WARNING:
      return "warning";
    case EventLevel::FAULT:
      return "fault";
  }
  return "info";
}

}  // namespace vayutri

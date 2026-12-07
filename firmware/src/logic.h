#pragma once

#include <cstdint>
#include <string>
#include <vector>

#include "aqi.h"

namespace vayutri {

enum class OperatingMode : uint8_t { AUTO = 0, MANUAL = 1 };
enum class SprayGoal : uint8_t { OFF = 0, ON = 1 };
enum class ActuatorTarget : uint8_t { BLOWER = 0, PUMP = 1, VALVE = 2 };
enum class EventLevel : uint8_t { INFO = 0, WARNING = 1, FAULT = 2 };
enum class ActuatorVisualState : uint8_t { OFF = 0, ON = 1, PENDING = 2, LOCKED = 3 };
enum class SprayLineState : uint8_t {
  IDLE = 0,
  VALVE_OPENING = 1,
  SPRAYING = 2,
  PUMP_STOPPING = 3,
  VALVE_CLOSING = 4
};

struct ActuatorInternal {
  bool on = false;
  uint64_t changedAtMs = 0;
  float runTodayS = 0.0f;
};

struct SensorReadings {
  float pm25 = 0.0f;
  float pm10 = 0.0f;
  double lat = 26.8467;
  double lon = 80.9462;
  float speedKmh = 0.0f;
  bool gpsFix = false;
};

struct SystemConfig {
  float sprayOnPm10 = 150.0f;
  float sprayOffPm10 = 100.0f;
  float filterOnPm25 = 60.0f;
  float filterOffPm25 = 45.0f;
  float minSpeedKmh = 5.0f;
  bool requireMovement = true;
  uint32_t minOnS = 10;
  uint32_t minOffS = 10;
};

struct SystemState {
  OperatingMode mode = OperatingMode::MANUAL;
  bool estop = false;
  uint64_t startedAtMs = 0;
  uint64_t warmupUntilMs = 0;
  uint64_t lastValidPmAtMs = 0;
  bool sensorFault = false;
  bool tankLow = false;
  SensorReadings readings;
  ActuatorInternal blower;
  ActuatorInternal pump;
  ActuatorInternal valve;
  SprayGoal sprayGoal = SprayGoal::OFF;
  bool hasValveOpenedAt = false;
  uint64_t valveOpenedAtMs = 0;
  bool hasPumpStoppedAt = false;
  uint64_t pumpStoppedAtMs = 0;
  uint64_t lastTickAtMs = 0;
};

struct PendingEvent {
  EventLevel level;
  std::string message;
};

struct DecideResult {
  SystemState nextState;
  std::vector<PendingEvent> events;
};

struct ControlResult {
  bool ok;
  SystemState nextState;
  std::string error;
  std::vector<PendingEvent> events;
};

struct LcdLines {
  std::string line1;
  std::string line2;
};

constexpr uint64_t kValveBeforePumpMs = 1000ULL;
constexpr uint64_t kPumpBeforeValveReliefMs = 3000ULL;
constexpr uint64_t kSensorFaultTimeoutMs = 5000ULL;
constexpr uint64_t kSensorWarmupMs = 30000ULL;
constexpr uint64_t kManualLinkTimeoutMs = 120000ULL;

SystemState createInitialState(uint64_t nowMs);
bool canTurnOn(const ActuatorInternal& act, const SystemConfig& cfg, uint64_t nowMs);
bool canTurnOff(const ActuatorInternal& act, const SystemConfig& cfg, uint64_t nowMs);

DecideResult decide(const SystemState& state, const SystemConfig& config, uint64_t nowMs);
DecideResult triggerEstop(const SystemState& state, uint64_t nowMs);
ControlResult resetEstop(const SystemState& state, bool physicalButtonHeld);
ControlResult setMode(const SystemState& state, OperatingMode mode);
ControlResult applyManualControl(const SystemState& state,
                                 const SystemConfig& config,
                                 ActuatorTarget target,
                                 bool on,
                                 uint64_t nowMs);
DecideResult checkManualLinkTimeout(const SystemState& state,
                                    uint64_t nowMs,
                                    uint64_t lastClientActivityMs);

SprayLineState getSprayLineState(const SystemState& state, uint64_t nowMs);
ActuatorVisualState getActuatorVisualState(const SystemState& state, ActuatorTarget target);
LcdLines formatLcd(const SystemState& state, int aqi, AqiCategory category, uint64_t nowMs);

const char* modeToString(OperatingMode m);
const char* sprayLineToString(SprayLineState s);
const char* visualStateToString(ActuatorVisualState s);
const char* eventLevelToString(EventLevel l);

}  // namespace vayutri

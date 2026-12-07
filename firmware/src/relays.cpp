#include "relays.h"

#include <Arduino.h>

#include "config.h"
#include "pins.h"

namespace vayutri {

namespace {

constexpr uint8_t RELAY_ON_LEVEL = (RELAY_ACTIVE_LOW != 0) ? LOW : HIGH;
constexpr uint8_t RELAY_OFF_LEVEL = (RELAY_ACTIVE_LOW != 0) ? HIGH : LOW;

inline void writeRelay(uint8_t pin, bool on) {
  digitalWrite(pin, on ? RELAY_ON_LEVEL : RELAY_OFF_LEVEL);
}

}  // namespace

void relaysInit() {
  // Drive OFF level before setting OUTPUT mode to prevent boot/brownout glitches
  writeRelay(PIN_RELAY_PUMP, false);
  writeRelay(PIN_RELAY_BLOWER, false);
  writeRelay(PIN_RELAY_VALVE, false);

  pinMode(PIN_RELAY_PUMP, OUTPUT);
  pinMode(PIN_RELAY_BLOWER, OUTPUT);
  pinMode(PIN_RELAY_VALVE, OUTPUT);

  writeRelay(PIN_RELAY_PUMP, false);
  writeRelay(PIN_RELAY_BLOWER, false);
  writeRelay(PIN_RELAY_VALVE, false);
}

void relaysApply(bool blowerOn, bool pumpOn, bool valveOn) {
  // Always turn pump off before valve/blower changes when stopping
  if (!pumpOn) {
    writeRelay(PIN_RELAY_PUMP, false);
  }
  writeRelay(PIN_RELAY_VALVE, valveOn);
  writeRelay(PIN_RELAY_BLOWER, blowerOn);
  if (pumpOn) {
    writeRelay(PIN_RELAY_PUMP, true);
  }
}

}  // namespace vayutri

#include "storage.h"

#include <Preferences.h>

namespace vayutri {

namespace {

Preferences prefs;
constexpr const char* kNamespace = "vayutri";

}  // namespace

void storageInit() {
  prefs.begin(kNamespace, false);
}

SystemConfig storageLoadConfig() {
  SystemConfig cfg;
  cfg.sprayOnPm10 = prefs.getFloat("sprayOn", cfg.sprayOnPm10);
  cfg.sprayOffPm10 = prefs.getFloat("sprayOff", cfg.sprayOffPm10);
  cfg.filterOnPm25 = prefs.getFloat("filterOn", cfg.filterOnPm25);
  cfg.filterOffPm25 = prefs.getFloat("filterOff", cfg.filterOffPm25);
  cfg.minSpeedKmh = prefs.getFloat("minSpd", cfg.minSpeedKmh);
  cfg.requireMovement = prefs.getBool("reqMove", cfg.requireMovement);
  cfg.minOnS = prefs.getUInt("minOnS", cfg.minOnS);
  cfg.minOffS = prefs.getUInt("minOffS", cfg.minOffS);
  return cfg;
}

void storageSaveConfig(const SystemConfig& cfg) {
  prefs.putFloat("sprayOn", cfg.sprayOnPm10);
  prefs.putFloat("sprayOff", cfg.sprayOffPm10);
  prefs.putFloat("filterOn", cfg.filterOnPm25);
  prefs.putFloat("filterOff", cfg.filterOffPm25);
  prefs.putFloat("minSpd", cfg.minSpeedKmh);
  prefs.putBool("reqMove", cfg.requireMovement);
  prefs.putUInt("minOnS", cfg.minOnS);
  prefs.putUInt("minOffS", cfg.minOffS);
}

OperatingMode storageLoadLastMode() {
  uint8_t m = prefs.getUChar("lastMode", static_cast<uint8_t>(OperatingMode::MANUAL));
  return (m == static_cast<uint8_t>(OperatingMode::AUTO)) ? OperatingMode::AUTO
                                                          : OperatingMode::MANUAL;
}

void storageSaveLastMode(OperatingMode mode) {
  prefs.putUChar("lastMode", static_cast<uint8_t>(mode));
}

}  // namespace vayutri

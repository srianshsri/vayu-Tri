#pragma once

#include <cstdint>

namespace vayutri {

struct PmsData {
  bool valid = false;
  float pm25 = 0.0f;
  float pm10 = 0.0f;
};

void sensorsInit();
bool sensorsPollPms(PmsData& out);
bool sensorsIsTankLow();
bool sensorsIsEstopButtonPressed();
bool sensorsPollEstopEdge();

}  // namespace vayutri

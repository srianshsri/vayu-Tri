#pragma once

#include <cstdint>

namespace vayutri {

enum class AqiCategory : uint8_t {
  Good = 0,
  Satisfactory = 1,
  Moderate = 2,
  Poor = 3,
  VeryPoor = 4,
  Severe = 5
};

struct AqiResult {
  int aqi;
  int pm25SubIndex;
  int pm10SubIndex;
  AqiCategory category;
};

AqiResult computeAqi(float pm25, float pm10);
AqiCategory getAqiCategory(int aqi);
const char* aqiCategoryToString(AqiCategory cat);

}  // namespace vayutri

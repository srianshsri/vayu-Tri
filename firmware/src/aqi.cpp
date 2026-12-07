#include "aqi.h"

#include <algorithm>
#include <cmath>

namespace vayutri {

namespace {

struct Breakpoint {
  float bLow;
  float bHigh;
  float iLow;
  float iHigh;
};

constexpr Breakpoint PM25_BREAKPOINTS[] = {
    {0.0f, 30.0f, 0.0f, 50.0f},
    {31.0f, 60.0f, 51.0f, 100.0f},
    {61.0f, 90.0f, 101.0f, 200.0f},
    {91.0f, 120.0f, 201.0f, 300.0f},
    {121.0f, 250.0f, 301.0f, 400.0f},
    {251.0f, 380.0f, 401.0f, 500.0f},
};

constexpr Breakpoint PM10_BREAKPOINTS[] = {
    {0.0f, 50.0f, 0.0f, 50.0f},
    {51.0f, 100.0f, 51.0f, 100.0f},
    {101.0f, 250.0f, 101.0f, 200.0f},
    {251.0f, 350.0f, 201.0f, 300.0f},
    {351.0f, 430.0f, 301.0f, 400.0f},
    {431.0f, 510.0f, 401.0f, 500.0f},
};

int computeSubIndex(float concentration, const Breakpoint* bps, size_t count) {
  if (!std::isfinite(concentration) || concentration <= 0.0f) {
    return 0;
  }

  for (size_t i = 0; i < count; ++i) {
    const auto& bp = bps[i];
    if (concentration <= bp.bHigh) {
      float clampedVal = std::max(bp.bLow, concentration);
      float ratio = (clampedVal - bp.bLow) / (bp.bHigh - bp.bLow);
      float raw = bp.iLow + ratio * (bp.iHigh - bp.iLow);
      int rounded = static_cast<int>(std::lround(raw));
      return std::min(500, std::max(0, rounded));
    }
  }

  return 500;
}

}  // namespace

AqiCategory getAqiCategory(int aqi) {
  if (aqi <= 50) return AqiCategory::Good;
  if (aqi <= 100) return AqiCategory::Satisfactory;
  if (aqi <= 200) return AqiCategory::Moderate;
  if (aqi <= 300) return AqiCategory::Poor;
  if (aqi <= 400) return AqiCategory::VeryPoor;
  return AqiCategory::Severe;
}

const char* aqiCategoryToString(AqiCategory cat) {
  switch (cat) {
    case AqiCategory::Good:
      return "Good";
    case AqiCategory::Satisfactory:
      return "Satisfactory";
    case AqiCategory::Moderate:
      return "Moderate";
    case AqiCategory::Poor:
      return "Poor";
    case AqiCategory::VeryPoor:
      return "Very Poor";
    case AqiCategory::Severe:
      return "Severe";
  }
  return "Good";
}

AqiResult computeAqi(float pm25, float pm10) {
  int pm25Sub = computeSubIndex(pm25, PM25_BREAKPOINTS, sizeof(PM25_BREAKPOINTS) / sizeof(PM25_BREAKPOINTS[0]));
  int pm10Sub = computeSubIndex(pm10, PM10_BREAKPOINTS, sizeof(PM10_BREAKPOINTS) / sizeof(PM10_BREAKPOINTS[0]));
  int aqi = std::min(500, std::max(pm25Sub, pm10Sub));
  return {aqi, pm25Sub, pm10Sub, getAqiCategory(aqi)};
}

}  // namespace vayutri

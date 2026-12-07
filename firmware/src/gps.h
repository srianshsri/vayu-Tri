#pragma once

namespace vayutri {

struct GpsData {
  bool fix = false;
  double lat = 26.8467;
  double lon = 80.9462;
  float speedKmh = 0.0f;
};

void gpsInit();
void gpsPoll(GpsData& out);

}  // namespace vayutri

#pragma once

#include <cstdint>
#include <vector>

#include <freertos/FreeRTOS.h>
#include <freertos/semphr.h>

#include "logic.h"

namespace vayutri {

struct ReadingRecord {
  uint64_t tsMs;
  double lat;
  double lon;
  float speedKmh;
  float pm25;
  float pm10;
  int aqi;
  AqiCategory aqiCategory;
  bool blower;
  bool pump;
  bool valve;
  OperatingMode mode;
};

struct EventRecord {
  std::string id;
  uint64_t tsMs;
  EventLevel level;
  std::string message;
};

struct SharedContext {
  SemaphoreHandle_t mutex = nullptr;
  SystemState state;
  SystemConfig config;
  uint64_t lastClientActivityMs = 0;
  std::vector<ReadingRecord> readings;
  std::vector<EventRecord> events;
  uint32_t eventSeq = 1;
};

void apiInit(SharedContext* ctx);
void apiPushEvents(SharedContext* ctx, const std::vector<PendingEvent>& pending, uint64_t tsMs);
void apiRecordReading(SharedContext* ctx, uint64_t tsMs);
void apiBroadcastStatus(SharedContext* ctx, uint64_t tsMs);
void apiCleanupWs();

}  // namespace vayutri

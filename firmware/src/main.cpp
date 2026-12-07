#include <Arduino.h>
#include <esp_task_wdt.h>

#include "api.h"
#include "aqi.h"
#include "config.h"
#include "gps.h"
#include "lcd.h"
#include "logic.h"
#include "pins.h"
#include "relays.h"
#include "sensors.h"
#include "storage.h"

using namespace vayutri;

namespace {

SharedContext ctx;

void taskSensorsGps(void* /*pv*/) {
  PmsData pms;
  GpsData gps;
  for (;;) {
    bool gotPms = sensorsPollPms(pms);
    gpsPoll(gps);
    bool tankLow = sensorsIsTankLow();
    bool estopEdge = sensorsPollEstopEdge();

    if (xSemaphoreTake(ctx.mutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      uint64_t nowMs = millis();
      if (gotPms && pms.valid) {
        ctx.state.readings.pm25 = pms.pm25;
        ctx.state.readings.pm10 = pms.pm10;
        ctx.state.lastValidPmAtMs = nowMs;
      }
      ctx.state.readings.gpsFix = gps.fix;
      ctx.state.readings.lat = gps.lat;
      ctx.state.readings.lon = gps.lon;
      ctx.state.readings.speedKmh = gps.speedKmh;
      ctx.state.tankLow = tankLow;

      if (estopEdge) {
        DecideResult res = triggerEstop(ctx.state, nowMs);
        ctx.state = res.nextState;
        relaysApply(false, false, false);
        apiPushEvents(&ctx, res.events, nowMs);
      }
      xSemaphoreGive(ctx.mutex);
    }
    vTaskDelay(pdMS_TO_TICKS(50));
  }
}

void taskControl(void* /*pv*/) {
  esp_task_wdt_init(CONTROL_WDT_TIMEOUT_S, true);
  esp_task_wdt_add(nullptr);

  TickType_t lastWake = xTaskGetTickCount();
  uint32_t ledTick = 0;

  for (;;) {
    esp_task_wdt_reset();
    ledTick++;

    bool estop = false;
    bool fault = false;

    if (xSemaphoreTake(ctx.mutex, pdMS_TO_TICKS(100)) == pdTRUE) {
      uint64_t nowMs = millis();

      DecideResult linkRes = checkManualLinkTimeout(ctx.state, nowMs, ctx.lastClientActivityMs);
      ctx.state = linkRes.nextState;
      apiPushEvents(&ctx, linkRes.events, nowMs);

      DecideResult dec = decide(ctx.state, ctx.config, nowMs);
      ctx.state = dec.nextState;
      apiPushEvents(&ctx, dec.events, nowMs);

      relaysApply(ctx.state.blower.on, ctx.state.pump.on, ctx.state.valve.on);
      apiRecordReading(&ctx, nowMs);

      estop = ctx.state.estop;
      fault = ctx.state.sensorFault || ctx.state.tankLow;
      xSemaphoreGive(ctx.mutex);
    }

    // Status LED: solid = E-stop, fast = fault, slow = OK
    if (estop) {
      digitalWrite(PIN_STATUS_LED, HIGH);
    } else if (fault) {
      digitalWrite(PIN_STATUS_LED, (ledTick % 2 == 0) ? HIGH : LOW);
    } else {
      digitalWrite(PIN_STATUS_LED, ((ledTick / 2) % 2 == 0) ? HIGH : LOW);
    }

    vTaskDelayUntil(&lastWake, pdMS_TO_TICKS(1000));
  }
}

void taskWebSocket(void* /*pv*/) {
  TickType_t lastWake = xTaskGetTickCount();
  for (;;) {
    apiCleanupWs();
    if (xSemaphoreTake(ctx.mutex, pdMS_TO_TICKS(100)) == pdTRUE) {
      apiBroadcastStatus(&ctx, millis());
      xSemaphoreGive(ctx.mutex);
    }
    vTaskDelayUntil(&lastWake, pdMS_TO_TICKS(1000));
  }
}

void taskLcd(void* /*pv*/) {
  TickType_t lastWake = xTaskGetTickCount();
  for (;;) {
    LcdLines lines{"VAYU-TRI INIT   ", "STARTING...     "};
    if (xSemaphoreTake(ctx.mutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      uint64_t nowMs = millis();
      AqiResult aqiRes = computeAqi(ctx.state.readings.pm25, ctx.state.readings.pm10);
      lines = formatLcd(ctx.state, aqiRes.aqi, aqiRes.category, nowMs);
      xSemaphoreGive(ctx.mutex);
    }
    lcdRender(lines.line1, lines.line2);
    vTaskDelayUntil(&lastWake, pdMS_TO_TICKS(500));
  }
}

}  // namespace

void setup() {
  // MUST be first: drive all relays OFF before any peripheral or WiFi init
  relaysInit();

  pinMode(PIN_STATUS_LED, OUTPUT);
  digitalWrite(PIN_STATUS_LED, LOW);

  Serial.begin(115200);

  ctx.mutex = xSemaphoreCreateMutex();
  uint64_t nowMs = millis();
  ctx.state = createInitialState(nowMs);
  ctx.lastClientActivityMs = nowMs;

  storageInit();
  ctx.config = storageLoadConfig();
  OperatingMode savedMode = storageLoadLastMode();
  (void)savedMode;  // Boot always starts in MANUAL with all actuators OFF

  sensorsInit();
  gpsInit();
  lcdInit();
  apiInit(&ctx);

  apiPushEvents(&ctx, {{EventLevel::INFO, "Vayu-tri ESP32 booted in MANUAL mode (all relays OFF)"}}, millis());

  xTaskCreatePinnedToCore(taskSensorsGps, "SensorsGPS", 4096, nullptr, 2, nullptr, 1);
  xTaskCreatePinnedToCore(taskControl, "ControlLoop", 4096, nullptr, 3, nullptr, 1);
  xTaskCreatePinnedToCore(taskWebSocket, "WebSocket", 4096, nullptr, 1, nullptr, 0);
  xTaskCreatePinnedToCore(taskLcd, "LcdDisplay", 3072, nullptr, 1, nullptr, 0);
}

void loop() {
  vTaskDelay(pdMS_TO_TICKS(1000));
}

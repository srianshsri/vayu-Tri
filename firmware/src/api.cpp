#include "api.h"

#include <Arduino.h>
#include <ArduinoJson.h>
#include <AsyncTCP.h>
#include <ESPAsyncWebServer.h>
#include <ESPmDNS.h>
#include <WiFi.h>
#include <cmath>
#include <cstdio>

#include "aqi.h"
#include "config.h"
#include "relays.h"
#include "sensors.h"
#include "storage.h"

namespace vayutri {

namespace {

AsyncWebServer server(80);
AsyncWebSocket ws("/ws");
SharedContext* gCtx = nullptr;

void touchActivity(SharedContext* ctx) {
  ctx->lastClientActivityMs = millis();
}

void fillStatusJson(JsonObject obj, const SystemState& st, uint64_t nowMs) {
  AqiResult aqiRes = computeAqi(st.readings.pm25, st.readings.pm10);
  uint32_t warmupRem =
      (st.warmupUntilMs > nowMs) ? static_cast<uint32_t>((st.warmupUntilMs - nowMs + 999ULL) / 1000ULL) : 0U;
  LcdLines lcd = formatLcd(st, aqiRes.aqi, aqiRes.category, nowMs);

  obj["ts"] = nowMs;
  obj["source"] = "hardware";
  obj["mode"] = modeToString(st.mode);
  obj["estop"] = st.estop;
  obj["warmupRemainingS"] = warmupRem;
  obj["sensorFault"] = st.sensorFault;

  JsonObject r = obj["readings"].to<JsonObject>();
  r["pm25"] = std::round(st.readings.pm25 * 10.0f) / 10.0f;
  r["pm10"] = std::round(st.readings.pm10 * 10.0f) / 10.0f;
  r["aqi"] = aqiRes.aqi;
  r["aqiCategory"] = aqiCategoryToString(aqiRes.category);
  r["lat"] = st.readings.lat;
  r["lon"] = st.readings.lon;
  r["speedKmh"] = std::round(st.readings.speedKmh * 10.0f) / 10.0f;
  r["gpsFix"] = st.readings.gpsFix;

  JsonObject acts = obj["actuators"].to<JsonObject>();
  auto fillAct = [&](const char* name, const ActuatorInternal& a, ActuatorTarget t) {
    JsonObject ao = acts[name].to<JsonObject>();
    ao["on"] = a.on;
    ActuatorVisualState vs = getActuatorVisualState(st, t);
    ao["state"] = visualStateToString(vs);
    if (st.estop) {
      ao["lockReason"] = "E-STOP active";
    } else if (t == ActuatorTarget::PUMP && st.tankLow) {
      ao["lockReason"] = "Tank low";
    } else {
      ao["lockReason"] = nullptr;
    }
    ao["runTodayS"] = static_cast<uint32_t>(std::lround(a.runTodayS));
  };
  fillAct("blower", st.blower, ActuatorTarget::BLOWER);
  fillAct("pump", st.pump, ActuatorTarget::PUMP);
  fillAct("valve", st.valve, ActuatorTarget::VALVE);

  obj["sprayLine"] = sprayLineToString(getSprayLineState(st, nowMs));
  obj["tankLow"] = st.tankLow;

  JsonObject l = obj["lcd"].to<JsonObject>();
  l["line1"] = lcd.line1;
  l["line2"] = lcd.line2;
}

void fillConfigJson(JsonObject obj, const SystemConfig& cfg) {
  obj["sprayOnPm10"] = cfg.sprayOnPm10;
  obj["sprayOffPm10"] = cfg.sprayOffPm10;
  obj["filterOnPm25"] = cfg.filterOnPm25;
  obj["filterOffPm25"] = cfg.filterOffPm25;
  obj["minSpeedKmh"] = cfg.minSpeedKmh;
  obj["requireMovement"] = cfg.requireMovement;
  obj["minOnS"] = cfg.minOnS;
  obj["minOffS"] = cfg.minOffS;
}

void appendEventsLocked(SharedContext* ctx, const std::vector<PendingEvent>& pending, uint64_t tsMs) {
  for (const auto& ev : pending) {
    char idBuf[40];
    std::snprintf(idBuf, sizeof(idBuf), "ev-%llu-%lu",
                  static_cast<unsigned long long>(tsMs),
                  static_cast<unsigned long>(ctx->eventSeq++));
    EventRecord rec{idBuf, tsMs, ev.level, ev.message};
    ctx->events.push_back(rec);
    if (ctx->events.size() > MAX_EVENTS) {
      ctx->events.erase(ctx->events.begin());
    }

    if (ws.count() > 0) {
      JsonDocument doc;
      doc["type"] = "event";
      JsonObject eo = doc["event"].to<JsonObject>();
      eo["id"] = rec.id;
      eo["ts"] = rec.tsMs;
      eo["level"] = eventLevelToString(rec.level);
      eo["message"] = rec.message;
      String out;
      serializeJson(doc, out);
      ws.textAll(out);
    }
  }
}

void sendJsonResponse(AsyncWebServerRequest* req, int code, JsonDocument& doc) {
  String out;
  serializeJson(doc, out);
  req->send(code, "application/json", out);
}

void onWsEvent(AsyncWebSocket* /*server*/,
               AsyncWebSocketClient* client,
               AwsEventType type,
               void* /*arg*/,
               uint8_t* /*data*/,
               size_t /*len*/) {
  if (!gCtx) return;
  if (type == WS_EVT_CONNECT) {
    if (xSemaphoreTake(gCtx->mutex, pdMS_TO_TICKS(100)) == pdTRUE) {
      touchActivity(gCtx);
      JsonDocument doc;
      doc["type"] = "init";
      fillStatusJson(doc["status"].to<JsonObject>(), gCtx->state, millis());
      JsonArray evArr = doc["events"].to<JsonArray>();
      for (const auto& e : gCtx->events) {
        JsonObject eo = evArr.add<JsonObject>();
        eo["id"] = e.id;
        eo["ts"] = e.tsMs;
        eo["level"] = eventLevelToString(e.level);
        eo["message"] = e.message;
      }
      doc["sim"] = nullptr;
      String out;
      serializeJson(doc, out);
      xSemaphoreGive(gCtx->mutex);
      client->text(out);
    }
  } else if (type == WS_EVT_DATA || type == WS_EVT_PONG) {
    if (xSemaphoreTake(gCtx->mutex, pdMS_TO_TICKS(50)) == pdTRUE) {
      touchActivity(gCtx);
      xSemaphoreGive(gCtx->mutex);
    }
  }
}

}  // namespace

void apiInit(SharedContext* ctx) {
  gCtx = ctx;

  WiFi.mode(WIFI_AP);
  WiFi.softAPConfig(IPAddress(192, 168, 4, 1), IPAddress(192, 168, 4, 1), IPAddress(255, 255, 255, 0));
  WiFi.softAP(WIFI_AP_SSID, WIFI_AP_PASS);
  MDNS.begin(MDNS_HOSTNAME);

  DefaultHeaders::Instance().addHeader("Access-Control-Allow-Origin", "*");
  DefaultHeaders::Instance().addHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  DefaultHeaders::Instance().addHeader("Access-Control-Allow-Headers", "Content-Type");

  ws.onEvent(onWsEvent);
  server.addHandler(&ws);

  server.on("/api/status", HTTP_GET, [](AsyncWebServerRequest* req) {
    if (xSemaphoreTake(gCtx->mutex, pdMS_TO_TICKS(100)) != pdTRUE) {
      req->send(503, "application/json", "{\"error\":\"Busy\"}");
      return;
    }
    touchActivity(gCtx);
    JsonDocument doc;
    fillStatusJson(doc.to<JsonObject>(), gCtx->state, millis());
    xSemaphoreGive(gCtx->mutex);
    sendJsonResponse(req, 200, doc);
  });

  server.on(
      "/api/control", HTTP_POST, [](AsyncWebServerRequest* /*req*/) {}, nullptr,
      [](AsyncWebServerRequest* req, uint8_t* data, size_t len, size_t index, size_t total) {
        if (index + len != total) return;
        JsonDocument body;
        if (deserializeJson(body, data, len)) {
          req->send(400, "application/json", "{\"error\":\"Invalid JSON\"}");
          return;
        }
        const char* targetStr = body["target"] | "";
        if (!body["on"].is<bool>()) {
          req->send(400, "application/json", "{\"error\":\"Missing boolean field: on\"}");
          return;
        }
        bool on = body["on"].as<bool>();
        ActuatorTarget target;
        if (strcmp(targetStr, "blower") == 0) target = ActuatorTarget::BLOWER;
        else if (strcmp(targetStr, "pump") == 0) target = ActuatorTarget::PUMP;
        else if (strcmp(targetStr, "valve") == 0) target = ActuatorTarget::VALVE;
        else {
          req->send(400, "application/json", "{\"error\":\"Invalid target\"}");
          return;
        }

        if (xSemaphoreTake(gCtx->mutex, pdMS_TO_TICKS(100)) != pdTRUE) {
          req->send(503, "application/json", "{\"error\":\"Busy\"}");
          return;
        }
        touchActivity(gCtx);
        uint64_t nowMs = millis();
        ControlResult res = applyManualControl(gCtx->state, gCtx->config, target, on, nowMs);
        appendEventsLocked(gCtx, res.events, nowMs);
        if (!res.ok) {
          JsonDocument err;
          err["error"] = res.error;
          xSemaphoreGive(gCtx->mutex);
          sendJsonResponse(req, 409, err);
          return;
        }
        gCtx->state = res.nextState;
        relaysApply(gCtx->state.blower.on, gCtx->state.pump.on, gCtx->state.valve.on);
        JsonDocument doc;
        fillStatusJson(doc.to<JsonObject>(), gCtx->state, nowMs);
        xSemaphoreGive(gCtx->mutex);
        sendJsonResponse(req, 200, doc);
      });

  server.on(
      "/api/mode", HTTP_POST, [](AsyncWebServerRequest* /*req*/) {}, nullptr,
      [](AsyncWebServerRequest* req, uint8_t* data, size_t len, size_t index, size_t total) {
        if (index + len != total) return;
        JsonDocument body;
        if (deserializeJson(body, data, len)) {
          req->send(400, "application/json", "{\"error\":\"Invalid JSON\"}");
          return;
        }
        const char* modeStr = body["mode"] | "";
        OperatingMode m;
        if (strcmp(modeStr, "AUTO") == 0) m = OperatingMode::AUTO;
        else if (strcmp(modeStr, "MANUAL") == 0) m = OperatingMode::MANUAL;
        else {
          req->send(400, "application/json", "{\"error\":\"Invalid mode\"}");
          return;
        }

        if (xSemaphoreTake(gCtx->mutex, pdMS_TO_TICKS(100)) != pdTRUE) {
          req->send(503, "application/json", "{\"error\":\"Busy\"}");
          return;
        }
        touchActivity(gCtx);
        uint64_t nowMs = millis();
        ControlResult res = setMode(gCtx->state, m);
        appendEventsLocked(gCtx, res.events, nowMs);
        if (!res.ok) {
          JsonDocument err;
          err["error"] = res.error;
          xSemaphoreGive(gCtx->mutex);
          sendJsonResponse(req, 409, err);
          return;
        }
        gCtx->state = res.nextState;
        storageSaveLastMode(m);
        if (m == OperatingMode::AUTO) {
          DecideResult dec = decide(gCtx->state, gCtx->config, nowMs);
          gCtx->state = dec.nextState;
          appendEventsLocked(gCtx, dec.events, nowMs);
          relaysApply(gCtx->state.blower.on, gCtx->state.pump.on, gCtx->state.valve.on);
        }
        JsonDocument doc;
        fillStatusJson(doc.to<JsonObject>(), gCtx->state, nowMs);
        xSemaphoreGive(gCtx->mutex);
        sendJsonResponse(req, 200, doc);
      });

  server.on("/api/config", HTTP_GET, [](AsyncWebServerRequest* req) {
    if (xSemaphoreTake(gCtx->mutex, pdMS_TO_TICKS(100)) != pdTRUE) {
      req->send(503, "application/json", "{\"error\":\"Busy\"}");
      return;
    }
    touchActivity(gCtx);
    JsonDocument doc;
    fillConfigJson(doc.to<JsonObject>(), gCtx->config);
    xSemaphoreGive(gCtx->mutex);
    sendJsonResponse(req, 200, doc);
  });

  server.on(
      "/api/config", HTTP_POST, [](AsyncWebServerRequest* /*req*/) {}, nullptr,
      [](AsyncWebServerRequest* req, uint8_t* data, size_t len, size_t index, size_t total) {
        if (index + len != total) return;
        JsonDocument body;
        if (deserializeJson(body, data, len)) {
          req->send(400, "application/json", "{\"error\":\"Invalid JSON\"}");
          return;
        }
        if (xSemaphoreTake(gCtx->mutex, pdMS_TO_TICKS(100)) != pdTRUE) {
          req->send(503, "application/json", "{\"error\":\"Busy\"}");
          return;
        }
        touchActivity(gCtx);
        SystemConfig next = gCtx->config;
        if (body["sprayOnPm10"].is<float>()) next.sprayOnPm10 = body["sprayOnPm10"].as<float>();
        if (body["sprayOffPm10"].is<float>()) next.sprayOffPm10 = body["sprayOffPm10"].as<float>();
        if (body["filterOnPm25"].is<float>()) next.filterOnPm25 = body["filterOnPm25"].as<float>();
        if (body["filterOffPm25"].is<float>()) next.filterOffPm25 = body["filterOffPm25"].as<float>();
        if (body["minSpeedKmh"].is<float>()) next.minSpeedKmh = body["minSpeedKmh"].as<float>();
        if (body["requireMovement"].is<bool>()) next.requireMovement = body["requireMovement"].as<bool>();
        if (body["minOnS"].is<uint32_t>()) next.minOnS = body["minOnS"].as<uint32_t>();
        if (body["minOffS"].is<uint32_t>()) next.minOffS = body["minOffS"].as<uint32_t>();

        if (!std::isfinite(next.sprayOnPm10) || !std::isfinite(next.sprayOffPm10) ||
            !std::isfinite(next.filterOnPm25) || !std::isfinite(next.filterOffPm25) ||
            !std::isfinite(next.minSpeedKmh) || next.minSpeedKmh < 0.0f) {
          xSemaphoreGive(gCtx->mutex);
          req->send(422, "application/json", "{\"error\":\"Invalid numeric config values\"}");
          return;
        }
        if (next.sprayOnPm10 <= next.sprayOffPm10) {
          xSemaphoreGive(gCtx->mutex);
          req->send(422, "application/json", "{\"error\":\"Spray ON threshold must be greater than Spray OFF threshold\"}");
          return;
        }
        if (next.filterOnPm25 <= next.filterOffPm25) {
          xSemaphoreGive(gCtx->mutex);
          req->send(422, "application/json", "{\"error\":\"Filter ON threshold must be greater than Filter OFF threshold\"}");
          return;
        }

        gCtx->config = next;
        storageSaveConfig(next);
        appendEventsLocked(gCtx, {{EventLevel::INFO, "Config updated and saved to NVS"}}, millis());
        JsonDocument doc;
        fillConfigJson(doc.to<JsonObject>(), gCtx->config);
        xSemaphoreGive(gCtx->mutex);
        sendJsonResponse(req, 200, doc);
      });

  server.on("/api/estop", HTTP_POST, [](AsyncWebServerRequest* req) {
    if (xSemaphoreTake(gCtx->mutex, pdMS_TO_TICKS(100)) != pdTRUE) {
      req->send(503, "application/json", "{\"error\":\"Busy\"}");
      return;
    }
    touchActivity(gCtx);
    uint64_t nowMs = millis();
    DecideResult res = triggerEstop(gCtx->state, nowMs);
    gCtx->state = res.nextState;
    relaysApply(false, false, false);
    appendEventsLocked(gCtx, res.events, nowMs);
    JsonDocument doc;
    fillStatusJson(doc.to<JsonObject>(), gCtx->state, nowMs);
    xSemaphoreGive(gCtx->mutex);
    sendJsonResponse(req, 200, doc);
  });

  server.on("/api/estop/reset", HTTP_POST, [](AsyncWebServerRequest* req) {
    if (xSemaphoreTake(gCtx->mutex, pdMS_TO_TICKS(100)) != pdTRUE) {
      req->send(503, "application/json", "{\"error\":\"Busy\"}");
      return;
    }
    touchActivity(gCtx);
    uint64_t nowMs = millis();
    bool btnHeld = sensorsIsEstopButtonPressed();
    ControlResult res = resetEstop(gCtx->state, btnHeld);
    appendEventsLocked(gCtx, res.events, nowMs);
    if (!res.ok) {
      JsonDocument err;
      err["error"] = res.error;
      xSemaphoreGive(gCtx->mutex);
      sendJsonResponse(req, 409, err);
      return;
    }
    gCtx->state = res.nextState;
    relaysApply(false, false, false);
    JsonDocument doc;
    fillStatusJson(doc.to<JsonObject>(), gCtx->state, nowMs);
    xSemaphoreGive(gCtx->mutex);
    sendJsonResponse(req, 200, doc);
  });

  server.on("/api/readings", HTTP_GET, [](AsyncWebServerRequest* req) {
    if (xSemaphoreTake(gCtx->mutex, pdMS_TO_TICKS(100)) != pdTRUE) {
      req->send(503, "application/json", "{\"error\":\"Busy\"}");
      return;
    }
    touchActivity(gCtx);
    size_t limit = 500;
    if (req->hasParam("limit")) {
      limit = std::max<size_t>(1, std::min<size_t>(MAX_READINGS, req->getParam("limit")->value().toInt()));
    }
    size_t start = (gCtx->readings.size() > limit) ? (gCtx->readings.size() - limit) : 0;
    JsonDocument doc;
    JsonArray arr = doc.to<JsonArray>();
    for (size_t i = start; i < gCtx->readings.size(); ++i) {
      const auto& r = gCtx->readings[i];
      JsonObject ro = arr.add<JsonObject>();
      ro["timestamp"] = r.tsMs;
      ro["ts"] = r.tsMs;
      ro["lat"] = r.lat;
      ro["lon"] = r.lon;
      ro["speed_kmh"] = r.speedKmh;
      ro["pm25"] = r.pm25;
      ro["pm10"] = r.pm10;
      ro["aqi"] = r.aqi;
      ro["aqiCategory"] = aqiCategoryToString(r.aqiCategory);
      ro["blower"] = r.blower;
      ro["pump"] = r.pump;
      ro["valve"] = r.valve;
      ro["mode"] = modeToString(r.mode);
    }
    xSemaphoreGive(gCtx->mutex);
    sendJsonResponse(req, 200, doc);
  });

  server.on("/api/readings.csv", HTTP_GET, [](AsyncWebServerRequest* req) {
    if (xSemaphoreTake(gCtx->mutex, pdMS_TO_TICKS(100)) != pdTRUE) {
      req->send(503, "text/plain", "Busy");
      return;
    }
    touchActivity(gCtx);
    String csv = "timestamp,lat,lon,speed_kmh,pm25,pm10,aqi,blower,pump,valve,mode\n";
    for (const auto& r : gCtx->readings) {
      char line[160];
      std::snprintf(line, sizeof(line), "%llu,%.6f,%.6f,%.1f,%.1f,%.1f,%d,%d,%d,%d,%s\n",
                    static_cast<unsigned long long>(r.tsMs),
                    r.lat, r.lon, r.speedKmh, r.pm25, r.pm10, r.aqi,
                    r.blower ? 1 : 0, r.pump ? 1 : 0, r.valve ? 1 : 0, modeToString(r.mode));
      csv += line;
    }
    xSemaphoreGive(gCtx->mutex);
    AsyncWebServerResponse* res = req->beginResponse(200, "text/csv; charset=utf-8", csv);
    res->addHeader("Content-Disposition", "attachment; filename=\"vayu-tri-readings.csv\"");
    req->send(res);
  });

  server.on("/api/events", HTTP_GET, [](AsyncWebServerRequest* req) {
    if (xSemaphoreTake(gCtx->mutex, pdMS_TO_TICKS(100)) != pdTRUE) {
      req->send(503, "application/json", "{\"error\":\"Busy\"}");
      return;
    }
    touchActivity(gCtx);
    size_t limit = 200;
    if (req->hasParam("limit")) {
      limit = std::max<size_t>(1, std::min<size_t>(MAX_EVENTS, req->getParam("limit")->value().toInt()));
    }
    size_t start = (gCtx->events.size() > limit) ? (gCtx->events.size() - limit) : 0;
    JsonDocument doc;
    JsonArray arr = doc.to<JsonArray>();
    for (size_t i = start; i < gCtx->events.size(); ++i) {
      const auto& e = gCtx->events[i];
      JsonObject eo = arr.add<JsonObject>();
      eo["id"] = e.id;
      eo["ts"] = e.tsMs;
      eo["level"] = eventLevelToString(e.level);
      eo["message"] = e.message;
    }
    xSemaphoreGive(gCtx->mutex);
    sendJsonResponse(req, 200, doc);
  });

  server.onNotFound([](AsyncWebServerRequest* req) {
    if (req->method() == HTTP_OPTIONS) {
      req->send(204);
      return;
    }
    req->send(404, "application/json", "{\"error\":\"Not found\"}");
  });

  server.begin();
}

void apiPushEvents(SharedContext* ctx, const std::vector<PendingEvent>& pending, uint64_t tsMs) {
  if (pending.empty()) return;
  appendEventsLocked(ctx, pending, tsMs);
}

void apiRecordReading(SharedContext* ctx, uint64_t tsMs) {
  AqiResult aqiRes = computeAqi(ctx->state.readings.pm25, ctx->state.readings.pm10);
  ReadingRecord rec{
      tsMs,
      ctx->state.readings.lat,
      ctx->state.readings.lon,
      ctx->state.readings.speedKmh,
      ctx->state.readings.pm25,
      ctx->state.readings.pm10,
      aqiRes.aqi,
      aqiRes.category,
      ctx->state.blower.on,
      ctx->state.pump.on,
      ctx->state.valve.on,
      ctx->state.mode,
  };
  ctx->readings.push_back(rec);
  if (ctx->readings.size() > MAX_READINGS) {
    ctx->readings.erase(ctx->readings.begin());
  }
}

void apiBroadcastStatus(SharedContext* ctx, uint64_t tsMs) {
  if (ws.count() == 0) return;
  JsonDocument doc;
  doc["type"] = "status";
  fillStatusJson(doc["status"].to<JsonObject>(), ctx->state, tsMs);
  String out;
  serializeJson(doc, out);
  ws.textAll(out);
}

void apiCleanupWs() {
  ws.cleanupClients();
}

}  // namespace vayutri

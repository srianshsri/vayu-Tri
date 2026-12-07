# Vayu-tri Hardware-Ready API Contract

This document specifies the complete REST + WebSocket contract implemented by the mock backend (`/server`) and designed to be implemented directly on the **Vayu-tri ESP32** firmware (`http://192.168.4.1` by default) with zero frontend changes.

- **CORS**: Enabled on all HTTP endpoints (`Access-Control-Allow-Origin: *`).
- **Content-Type**: `application/json` (except `GET /api/readings.csv`, which returns `text/csv`).
- **Environment Mode**:
  - `SOURCE=simulator` (default on Node mock server): enables `/api/sim` and simulated sensor/GPS loop.
  - `SOURCE=hardware` (on ESP32 or hardware bridge): `/api/sim` returns `404`, and `source` in `GET /api/status` is `"hardware"`.

---

## 1. REST Endpoints

### `GET /api/status`
Returns the current system snapshot.

**Response `200 OK`:**
```json
{
  "ts": 1733510000000,
  "source": "simulator",
  "mode": "AUTO",
  "estop": false,
  "warmupRemainingS": 0,
  "sensorFault": false,
  "readings": {
    "pm25": 85.0,
    "pm10": 220.0,
    "aqi": 183,
    "aqiCategory": "Moderate",
    "lat": 26.8467,
    "lon": 80.9462,
    "speedKmh": 20.0,
    "gpsFix": true
  },
  "actuators": {
    "blower": { "on": true, "state": "ON", "lockReason": null, "runTodayS": 142 },
    "pump": { "on": true, "state": "ON", "lockReason": null, "runTodayS": 65 },
    "valve": { "on": true, "state": "ON", "lockReason": null, "runTodayS": 69 }
  },
  "sprayLine": "spraying",
  "tankLow": false,
  "lcd": {
    "line1": "AQI:183 Moderate",
    "line2": "20km/h AUTO     "
  }
}
```

- `actuators.<name>.state`: `"OFF" | "ON" | "PENDING" | "LOCKED"`
- `sprayLine`: `"idle" | "valve_opening" | "spraying" | "pump_stopping" | "valve_closing"`
- `lcd.line1`, `lcd.line2`: Exactly 16-character strings padded with spaces.

---

### `POST /api/control`
Manually toggle an actuator (`MANUAL` mode only).

**Request Body:**
```json
{
  "target": "blower" | "pump" | "valve",
  "on": true | false
}
```

**Responses:**
- `200 OK`: Returns updated `StatusResponse`.
- `400 Bad Request`: `{ "error": "..." }` if body is malformed.
- `409 Conflict`: `{ "error": "..." }` if:
  - System is in `AUTO` mode (`"Manual control rejected: switch to MANUAL mode first"`)
  - E-STOP is latched (`"E-STOP is latched: reset E-STOP before controlling actuators"`)
  - `target === "pump"` and `on === true` while `tankLow === true` (`"Tank low: PUMP cannot start (dry-run protection)"`)
  - `target === "valve"` and `on === false` while pump is running (`"Stop pump first"`)
  - Anti-chatter minimum ON/OFF time has not elapsed.

Note: `target: "pump", on: true` when `valve` is closed automatically opens `valve` first and starts `pump` after `1.0 s` (`VALVE-BEFORE-PUMP`). `target: "pump", on: false` stops `pump` immediately and closes `valve` after `3.0 s` (`PUMP-BEFORE-VALVE`).

---

### `POST /api/mode`
Switch master operating mode.

**Request Body:**
```json
{ "mode": "AUTO" | "MANUAL" }
```

**Responses:**
- `200 OK`: Returns updated `StatusResponse`.
- `409 Conflict`: `{ "error": "Cannot change mode while E-STOP is active" }` if E-STOP is latched.

---

### `GET /api/config` & `POST /api/config`
Read or update AUTO-mode thresholds and anti-chatter timings.

**Schema:**
```json
{
  "sprayOnPm10": 150,
  "sprayOffPm10": 100,
  "filterOnPm25": 60,
  "filterOffPm25": 45,
  "minSpeedKmh": 5,
  "requireMovement": true,
  "minOnS": 10,
  "minOffS": 10
}
```

**Validation (`POST /api/config`):**
- Returns `422 Unprocessable Entity` with `{ "error": "..." }` if `sprayOnPm10 <= sprayOffPm10`, `filterOnPm25 <= filterOffPm25`, or any numeric field is non-finite or negative.

---

### `POST /api/estop`
Immediately forces `PUMP` off, then `BLOWER` and `VALVE` off, and latches `estop = true`. Returns `200 OK` with `StatusResponse`.

### `POST /api/estop/reset`
Clears the E-STOP latch and returns the unit to `MANUAL` mode with all actuators `OFF`. Returns `200 OK` with `StatusResponse`.

---

### `GET /api/readings?limit=500`
Returns up to `limit` (max `5000`) recent readings in JSON:
`[{ timestamp, ts, lat, lon, speed_kmh, pm25, pm10, aqi, aqiCategory, blower, pump, valve, mode }]`

### `GET /api/readings.csv`
Downloads all stored readings (up to 5000) as CSV with columns:
`timestamp,lat,lon,speed_kmh,pm25,pm10,aqi,blower,pump,valve,mode`

---

### `GET /api/events?limit=200`
Returns up to `limit` (max `500`) recent event log entries:
`[{ id, ts, level: "info"|"warning"|"fault", message }]`

---

### `POST /api/sim` (Simulator Only)
Returns `404` when `SOURCE=hardware`. Accepts any subset of:
- `pm25` (0–400), `pm10` (0–600), `speedKmh` (0–60)
- `lat`, `lon`, `driveRoute` (boolean), `autoDrift` (boolean)
- `tankLow` (boolean), `pmsDisconnected` (boolean), `gpsLost` (boolean)
- `preset`: `"clean" | "dust" | "smog"`

---

## 2. WebSocket `/ws`

On connection, the server sends an `init` frame:
```json
{
  "type": "init",
  "status": { ... },
  "events": [ ... ],
  "readings": [ ... ],
  "sim": { ... }
}
```

Every `1 s`, the server broadcasts a `status` frame:
```json
{ "type": "status", "status": { ... } }
```

Whenever a safety interlock, mode change, actuator toggle, threshold update, or fault occurs, the server broadcasts an `event` frame:
```json
{ "type": "event", "event": { "id": "...", "ts": 1733510000000, "level": "info", "message": "..." } }
```

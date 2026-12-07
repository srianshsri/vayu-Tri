# Vayu-tri Control Panel

Web dashboard and hardware-ready simulator for **Vayu-tri** — a smart air-filter, high-pressure water-spray, and particulate-monitoring unit mounted on government vehicles in Lucknow, India.

## Quick Start

```bash
# 1. Install dependencies (root, server, and web)
npm install
npm --prefix server install
npm --prefix web install

# 2. Start both the mock ESP32 server (port 8080) and React dashboard (port 5173)
npm run dev
```

Open **http://localhost:5173** in your browser.

### Environment Variables
- `SOURCE`: `simulator` (default) or `hardware` (disables `/api/sim` and sets status source to `hardware`).
- `PORT`: Backend server port (default `8080`).
- `VITE_API_BASE`: Frontend API base URL (default `http://localhost:8080`; set to `http://192.168.4.1` when connecting directly to the ESP32).

### Running Unit Tests
```bash
npm test
```
Runs the Vitest suite in `/server` covering Indian CPCB AQI breakpoints, hysteresis, valve-before-pump (`1.0 s`), pump-before-valve (`3.0 s`), E-stop latch, tank-low dry-run protection, 5 s sensor-fault failsafe, 30 s warm-up, anti-chatter min ON/OFF times, and GPS/speed spray rules.

---

## Dashboard Sections

1. **Live Air Quality**: Indian CPCB AQI readout (`Good` through `Severe`), PM2.5 and PM10 gauges (`µg/m³`), and a rolling 5-minute Recharts line chart.
2. **Actuator Controls**: Large touch-friendly cards for **BLOWER**, **PUMP**, and **VALVE** with `OFF`/`ON`/`PENDING`/`LOCKED` indicators, daily runtime counters, and a read-only **SPRAY LINE** sequence card.
3. **Virtual 16×2 I2C LCD**: Green-backlit monospace replica mirroring the ESP32 LCD (4 s / 2 s page cycle, `** E-STOP **` and `SENSOR FAULT` overrides).
4. **GPS + Pollution Hotspot Map**: Live Leaflet OpenStreetMap view with vehicle marker, breadcrumb trail, AQI-colored hotspot dots, automatic SVG scatter fallback if tiles fail to load, and **Download readings (CSV)**.
5. **Mode & Thresholds**: Master `AUTO`/`MANUAL` toggle and live-adjustable hysteresis sliders (`Spray ON/OFF`, `Filter ON/OFF`, `Min speed`, `Min ON/OFF` times) with Apply and Reset buttons.
6. **Emergency Stop**: Full-width red **EMERGENCY STOP (ALL OFF)** button (sticky on mobile, also bound to `Escape`), latching until confirmed reset.
7. **Event Log**: Scrollable, timestamped, filterable (`All` / `Info` / `Warning` / `Fault`) audit log of all state changes and interlocks.
8. **Simulator Drawer**: Collapsible right-side panel (visible in `SIMULATOR` mode) with PM2.5/PM10/speed sliders, Lucknow 14-waypoint route loop, auto-drift, presets, and fault injectors (`Tank LOW`, `PMS5003 disconnected`, `GPS signal lost`).

See [docs/API.md](./docs/API.md) for the complete REST & WebSocket contract for ESP32 firmware.

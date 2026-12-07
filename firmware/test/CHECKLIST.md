# Vayu-tri Firmware Bench & Vehicle Test Checklist

- [ ] **Boot Safety**: Power ESP32 via USB and 12V bench supply; verify all 3 relays remain OFF during boot and brown-out reset.
- [ ] **WiFi AP & mDNS**: Connect to `Vayu-tri` (`vayutri123`); verify `http://192.168.4.1/api/status` and `http://vayutri.local/api/status` return `200 OK` with `"source": "hardware"`.
- [ ] **16×2 I2C LCD**: Verify LCD initializes at `0x27` (or `0x3F` fallback) and cycles Page 1 (4 s) and Page 2 (2 s).
- [ ] **PMS5003 Sensor & 5 s Fault**: Verify live PM2.5/PM10 readings; unplug PMS5003 TX and confirm `SENSOR FAULT` triggers within 5 s, shuts down spray/blower, switches to `MANUAL`, and updates LCD.
- [ ] **30 s Warm-Up**: Reconnect PMS5003; verify `warmupRemainingS` counts down 30 s before `AUTO` decisions resume.
- [ ] **Valve-Before-Pump (1.0 s)**: In `MANUAL`, toggle `PUMP` ON; confirm `VALVE` relay energizes 1.0 s before `PUMP` relay.
- [ ] **Pump-Before-Valve (3.0 s)**: Turn `PUMP` OFF; confirm `VALVE` stays open 3.0 s for pressure relief before closing.
- [ ] **Tank-Low Float (GPIO34)**: Pull GPIO34 LOW; confirm `PUMP` immediately turns OFF, `LOCKED` (`"Tank low"`) appears, and manual pump start is rejected (`409`).
- [ ] **Physical E-Stop (GPIO14)**: Press physical E-stop button; confirm all relays drop OFF, LED turns solid, and `POST /api/estop/reset` is rejected (`409`) while button is held. Release button and confirm reset succeeds into `MANUAL`.
- [ ] **120 s Link-Lost Failsafe**: In `MANUAL` with `BLOWER` ON, disconnect WiFi; confirm after 120 s all actuators turn OFF and `"Manual timeout, link lost"` is logged.

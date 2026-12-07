# Vayu-tri ESP32 Firmware

PlatformIO (Arduino framework) firmware for **ESP32 DevKit V1** implementing the exact REST + WebSocket contract in [docs/API.md](../docs/API.md) and the control/interlock logic in `/server/src/logic.ts`.

---

## 1. Hardware & Pin Map (`include/pins.h`)

| Peripheral | Signal / Notes | ESP32 GPIO | Power / Interface |
|---|---|---|---|
| **PMS5003** | UART2 RX (connect to sensor TX) | `GPIO16` | 5V VCC, GND (TX is 3.3V-safe) |
| **PMS5003** | UART2 TX (connect to sensor RX) | `GPIO17` | 9600 baud |
| **PMS5003** | Optional SET (sleep/wake) | `GPIO27` | HIGH = active |
| **NEO-6M GPS** | UART1 RX (connect to GPS TX) | `GPIO26` | 3.3V / 5V per module, 9600 baud |
| **NEO-6M GPS** | UART1 TX (connect to GPS RX) | `GPIO25` | 9600 baud |
| **16×2 I2C LCD** | SDA | `GPIO21` | 5V VCC, I2C `0x27` (fallback `0x3F`) |
| **16×2 I2C LCD** | SCL | `GPIO22` | I2C |
| **Relay 1 (BLOWER)** | Active-LOW (`RELAY_ACTIVE_LOW = 1`) | `GPIO23` | Drives 12V blower |
| **Relay 2 (PUMP)** | Active-LOW (`RELAY_ACTIVE_LOW = 1`) | `GPIO19` | Drives 12V high-pressure pump |
| **Relay 3 (VALVE)** | Active-LOW (`RELAY_ACTIVE_LOW = 1`) | `GPIO18` | Drives 12V solenoid valve |
| **Tank-Low Float** | Input-only, LOW = empty | `GPIO34` | External **10 kΩ pull-up** to 3.3V |
| **Physical E-Stop** | Normally Open to GND | `GPIO14` | `INPUT_PULLUP`, 50 ms debounce |
| **Status LED** | Onboard LED | `GPIO2` | Slow = OK, Fast = Fault, Solid = E-stop |

---

## 2. 12V Battery & DC-DC Power Wiring Notes

1. **Separate Fuses**:
   - Main inline fuse on 12V battery positive feeding the relay/actuator bus (sized for pump + blower + solenoid peak current, e.g., 15–20 A).
   - Dedicated smaller fuse (e.g., 2 A) feeding the 12V → 5V DC-DC buck converter for ESP32, PMS5003, and LCD.
2. **Flyback Diodes (Mandatory)**:
   - Install **1N5408** (or Schottky equivalent) flyback diodes in reverse-bias across the **12V water pump** and **12V solenoid valve** coils (cathode to `+12V`, anode to switched `-`/relay) to suppress inductive voltage spikes that can reset the ESP32 or weld relay contacts.
3. **Common Ground**:
   - Tie 12V battery `-`, DC-DC converter `GND`, ESP32 `GND`, relay module `GND`, PMS5003 `GND`, and NEO-6M `GND` to a single star ground point.
4. **Boot & Brown-Out Safety**:
   - `relaysInit()` drives `GPIO18`, `GPIO19`, and `GPIO23` to the OFF level (`HIGH` for active-LOW) at the very first line of `setup()` before configuring `OUTPUT` mode or WiFi, preventing relay chatter during brown-out resets.

---

## 3. Building, Testing, and Flashing

```bash
# Run native C++17 unit tests (AQI + decide() + safety interlocks)
pio test -e native

# Build ESP32 firmware
pio run -e esp32dev

# Flash to ESP32 DevKit V1 over USB
pio run -e esp32dev -t upload

# Open serial monitor (115200 baud)
pio device monitor -b 115200
```

### Connecting the Dashboard
1. Connect your laptop/tablet to the ESP32 WiFi Access Point:
   - **SSID**: `Vayu-tri`
   - **Password**: `vayutri123`
2. Start `/web` with `VITE_API_BASE=http://192.168.4.1` (or `http://vayutri.local`).
3. The dashboard header will automatically display **HARDWARE LIVE** and hide the Simulator Drawer.

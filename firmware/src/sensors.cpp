#include "sensors.h"

#include <Arduino.h>
#include <HardwareSerial.h>

#include "config.h"
#include "pins.h"

namespace vayutri {

namespace {

HardwareSerial PmsSerial(2);
uint8_t pmsBuf[32];
uint8_t pmsIdx = 0;

bool lastBtnRaw = HIGH;
bool debouncedPressed = false;
uint32_t lastDebounceAtMs = 0;

}  // namespace

void sensorsInit() {
  pinMode(PIN_PMS_SET, OUTPUT);
  digitalWrite(PIN_PMS_SET, HIGH);  // Wake PMS5003

  PmsSerial.begin(PMS_BAUD, SERIAL_8N1, PIN_PMS_RX, PIN_PMS_TX);

  pinMode(PIN_TANK_LOW, INPUT);         // External 10k pull-up on GPIO34
  pinMode(PIN_ESTOP_BTN, INPUT_PULLUP); // Active LOW when pressed to GND
  lastBtnRaw = digitalRead(PIN_ESTOP_BTN);
  debouncedPressed = (lastBtnRaw == LOW);
}

bool sensorsPollPms(PmsData& out) {
  bool gotFrame = false;
  while (PmsSerial.available() > 0) {
    uint8_t b = static_cast<uint8_t>(PmsSerial.read());

    if (pmsIdx == 0) {
      if (b == 0x42) {
        pmsBuf[pmsIdx++] = b;
      }
      continue;
    }
    if (pmsIdx == 1) {
      if (b == 0x4D) {
        pmsBuf[pmsIdx++] = b;
      } else {
        pmsIdx = (b == 0x42) ? 1 : 0;
      }
      continue;
    }

    pmsBuf[pmsIdx++] = b;
    if (pmsIdx == 32) {
      pmsIdx = 0;
      uint16_t frameLen = (static_cast<uint16_t>(pmsBuf[2]) << 8) | pmsBuf[3];
      if (frameLen == 28) {
        uint16_t sum = 0;
        for (int i = 0; i < 30; ++i) {
          sum += pmsBuf[i];
        }
        uint16_t expected = (static_cast<uint16_t>(pmsBuf[30]) << 8) | pmsBuf[31];
        if (sum == expected) {
          // Atmospheric environment PM2.5 (bytes 12-13) and PM10 (bytes 14-15)
          uint16_t pm25Raw = (static_cast<uint16_t>(pmsBuf[12]) << 8) | pmsBuf[13];
          uint16_t pm10Raw = (static_cast<uint16_t>(pmsBuf[14]) << 8) | pmsBuf[15];
          out.valid = true;
          out.pm25 = static_cast<float>(pm25Raw);
          out.pm10 = static_cast<float>(pm10Raw);
          gotFrame = true;
        }
      }
    }
  }
  return gotFrame;
}

bool sensorsIsTankLow() {
  return digitalRead(PIN_TANK_LOW) == LOW;
}

bool sensorsIsEstopButtonPressed() {
  return digitalRead(PIN_ESTOP_BTN) == LOW;
}

bool sensorsPollEstopEdge() {
  bool raw = digitalRead(PIN_ESTOP_BTN);
  uint32_t now = millis();
  if (raw != lastBtnRaw) {
    lastDebounceAtMs = now;
    lastBtnRaw = raw;
  }
  if ((now - lastDebounceAtMs) >= ESTOP_DEBOUNCE_MS) {
    bool pressed = (raw == LOW);
    if (pressed && !debouncedPressed) {
      debouncedPressed = true;
      return true;  // Rising edge of E-stop press
    }
    debouncedPressed = pressed;
  }
  return false;
}

}  // namespace vayutri

#include "gps.h"

#include <Arduino.h>
#include <HardwareSerial.h>
#include <TinyGPSPlus.h>

#include "config.h"
#include "pins.h"

namespace vayutri {

namespace {

HardwareSerial GpsSerial(1);
TinyGPSPlus gps;

}  // namespace

void gpsInit() {
  GpsSerial.begin(GPS_BAUD, SERIAL_8N1, PIN_GPS_RX, PIN_GPS_TX);
}

void gpsPoll(GpsData& out) {
  while (GpsSerial.available() > 0) {
    gps.encode(static_cast<char>(GpsSerial.read()));
  }

  if (gps.location.isValid() && gps.location.age() < 5000UL) {
    out.fix = true;
    out.lat = gps.location.lat();
    out.lon = gps.location.lng();
    out.speedKmh = gps.speed.isValid() ? static_cast<float>(gps.speed.kmph()) : 0.0f;
  } else {
    out.fix = false;
    out.speedKmh = 0.0f;
  }
}

}  // namespace vayutri

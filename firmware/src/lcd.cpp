#include "lcd.h"

#include <Arduino.h>
#include <LiquidCrystal_I2C.h>
#include <Wire.h>

#include "config.h"
#include "pins.h"

namespace vayutri {

namespace {

LiquidCrystal_I2C* lcdPtr = nullptr;
std::string lastLine1;
std::string lastLine2;

bool probeI2c(uint8_t addr) {
  Wire.beginTransmission(addr);
  return Wire.endTransmission() == 0;
}

}  // namespace

void lcdInit() {
  Wire.begin(PIN_LCD_SDA, PIN_LCD_SCL);
  uint8_t addr = LCD_ADDR_PRIMARY;
  if (!probeI2c(LCD_ADDR_PRIMARY) && probeI2c(LCD_ADDR_FALLBACK)) {
    addr = LCD_ADDR_FALLBACK;
  }
  lcdPtr = new LiquidCrystal_I2C(addr, 16, 2);
  lcdPtr->init();
  lcdPtr->backlight();
  lcdPtr->clear();
}

void lcdRender(const std::string& line1, const std::string& line2) {
  if (!lcdPtr) return;
  if (line1 != lastLine1) {
    lcdPtr->setCursor(0, 0);
    lcdPtr->print(line1.c_str());
    lastLine1 = line1;
  }
  if (line2 != lastLine2) {
    lcdPtr->setCursor(0, 1);
    lcdPtr->print(line2.c_str());
    lastLine2 = line2;
  }
}

}  // namespace vayutri

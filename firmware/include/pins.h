#pragma once

// PMS5003 Particulate Sensor (UART2)
#define PIN_PMS_RX 16
#define PIN_PMS_TX 17
#define PIN_PMS_SET 27

// NEO-6M GPS Module (UART1 remapped)
#define PIN_GPS_RX 26
#define PIN_GPS_TX 25

// 16x2 I2C LCD (Wire)
#define PIN_LCD_SDA 21
#define PIN_LCD_SCL 22

// Relay Outputs (see RELAY_ACTIVE_LOW in config.h)
#define PIN_RELAY_BLOWER 23
#define PIN_RELAY_PUMP   19
#define PIN_RELAY_VALVE  18

// Tank-Low Float Switch (GPIO34 is input-only; requires external 10k pull-up; LOW = empty)
#define PIN_TANK_LOW 34

// Physical Emergency Stop Button (INPUT_PULLUP, normally open to GND)
#define PIN_ESTOP_BTN 14

// Onboard Status LED
#define PIN_STATUS_LED 2

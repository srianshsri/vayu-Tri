#pragma once

// Relay polarity: 1 = active-LOW relay module (LOW = ON, HIGH = OFF)
#define RELAY_ACTIVE_LOW 1

// WiFi Access Point & mDNS
#define WIFI_AP_SSID "Vayu-tri"
#define WIFI_AP_PASS "vayutri123"
#define MDNS_HOSTNAME "vayutri"

// Serial Bauds
#define PMS_BAUD 9600
#define GPS_BAUD 9600

// I2C LCD Addresses
#define LCD_ADDR_PRIMARY  0x27
#define LCD_ADDR_FALLBACK 0x3F

// Safety & Timing Constants (milliseconds / seconds)
#define ESTOP_DEBOUNCE_MS           50UL
#define VALVE_BEFORE_PUMP_MS        1000UL
#define PUMP_BEFORE_VALVE_RELIEF_MS 3000UL
#define SENSOR_FAULT_TIMEOUT_MS     5000UL
#define SENSOR_WARMUP_MS            30000UL
#define MANUAL_LINK_TIMEOUT_MS      120000UL
#define CONTROL_WDT_TIMEOUT_S       10

// Ring Buffer Capacities (RAM)
#define MAX_READINGS 1000
#define MAX_EVENTS   200

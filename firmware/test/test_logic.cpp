#include <unity.h>

#include "aqi.h"
#include "logic.h"

using namespace vayutri;

namespace {

constexpr uint64_t T0 = 100000ULL;
constexpr uint64_t AFTER_WARMUP = T0 + 31000ULL;

SystemState stepWithValidPm(SystemState s, uint64_t nowMs, const SystemConfig& cfg) {
  s.lastValidPmAtMs = nowMs;
  return decide(s, cfg, nowMs).nextState;
}

}  // namespace

void setUp() {}
void tearDown() {}

void test_aqi_pm25_breakpoints() {
  TEST_ASSERT_EQUAL_INT(0, computeAqi(0, 0).aqi);
  TEST_ASSERT_EQUAL_INT(50, computeAqi(30, 0).aqi);
  TEST_ASSERT_EQUAL_INT(51, computeAqi(31, 0).aqi);
  TEST_ASSERT_EQUAL_INT(100, computeAqi(60, 0).aqi);
  TEST_ASSERT_EQUAL_INT(101, computeAqi(61, 0).aqi);
  TEST_ASSERT_EQUAL_INT(200, computeAqi(90, 0).aqi);
  TEST_ASSERT_EQUAL_INT(201, computeAqi(91, 0).aqi);
  TEST_ASSERT_EQUAL_INT(300, computeAqi(120, 0).aqi);
  TEST_ASSERT_EQUAL_INT(301, computeAqi(121, 0).aqi);
  TEST_ASSERT_EQUAL_INT(400, computeAqi(250, 0).aqi);
  TEST_ASSERT_EQUAL_INT(401, computeAqi(251, 0).aqi);
  TEST_ASSERT_EQUAL_INT(500, computeAqi(380, 0).aqi);
  TEST_ASSERT_EQUAL_INT(500, computeAqi(450, 0).aqi);
}

void test_aqi_pm10_breakpoints_and_max() {
  TEST_ASSERT_EQUAL_INT(50, computeAqi(0, 50).aqi);
  TEST_ASSERT_EQUAL_INT(51, computeAqi(0, 51).aqi);
  TEST_ASSERT_EQUAL_INT(100, computeAqi(0, 100).aqi);
  TEST_ASSERT_EQUAL_INT(101, computeAqi(0, 101).aqi);
  TEST_ASSERT_EQUAL_INT(200, computeAqi(0, 250).aqi);
  TEST_ASSERT_EQUAL_INT(201, computeAqi(0, 251).aqi);
  TEST_ASSERT_EQUAL_INT(300, computeAqi(0, 350).aqi);
  TEST_ASSERT_EQUAL_INT(301, computeAqi(0, 351).aqi);
  TEST_ASSERT_EQUAL_INT(400, computeAqi(0, 430).aqi);
  TEST_ASSERT_EQUAL_INT(401, computeAqi(0, 431).aqi);
  TEST_ASSERT_EQUAL_INT(500, computeAqi(0, 510).aqi);
  TEST_ASSERT_EQUAL_INT(500, computeAqi(0, 600).aqi);
  TEST_ASSERT_EQUAL_INT(200, computeAqi(20, 250).aqi);
  TEST_ASSERT_EQUAL(AqiCategory::Moderate, getAqiCategory(200));
  TEST_ASSERT_EQUAL(AqiCategory::Poor, getAqiCategory(201));
}

void test_warmup_pauses_auto() {
  SystemConfig cfg;
  SystemState s = createInitialState(T0);
  s = setMode(s, OperatingMode::AUTO).nextState;
  s.readings.pm25 = 180;
  s.readings.pm10 = 320;
  s.readings.gpsFix = true;
  s.readings.speedKmh = 20;
  s = stepWithValidPm(s, T0 + 10000ULL, cfg);
  TEST_ASSERT_FALSE(s.blower.on);
  TEST_ASSERT_FALSE(s.valve.on);
  TEST_ASSERT_FALSE(s.pump.on);
}

void test_valve_before_pump_and_hysteresis() {
  SystemConfig cfg;
  SystemState s = createInitialState(T0);
  s = setMode(s, OperatingMode::AUTO).nextState;
  s.readings.pm10 = 200;
  s.readings.pm25 = 80;
  s.readings.gpsFix = true;
  s.readings.speedKmh = 20;

  s = stepWithValidPm(s, AFTER_WARMUP, cfg);
  TEST_ASSERT_TRUE(s.blower.on);
  TEST_ASSERT_TRUE(s.valve.on);
  TEST_ASSERT_FALSE(s.pump.on);

  s = stepWithValidPm(s, AFTER_WARMUP + 500ULL, cfg);
  TEST_ASSERT_FALSE(s.pump.on);

  s = stepWithValidPm(s, AFTER_WARMUP + 1000ULL, cfg);
  TEST_ASSERT_TRUE(s.pump.on);

  // Hysteresis band
  s.readings.pm10 = 120;
  s.readings.pm25 = 50;
  s = stepWithValidPm(s, AFTER_WARMUP + 15000ULL, cfg);
  TEST_ASSERT_TRUE(s.pump.on);
  TEST_ASSERT_TRUE(s.blower.on);

  // Drop below OFF thresholds -> 3s relief
  s.readings.pm10 = 90;
  s.readings.pm25 = 40;
  s = stepWithValidPm(s, AFTER_WARMUP + 16000ULL, cfg);
  TEST_ASSERT_FALSE(s.blower.on);
  TEST_ASSERT_FALSE(s.pump.on);
  TEST_ASSERT_TRUE(s.valve.on);

  s = stepWithValidPm(s, AFTER_WARMUP + 18000ULL, cfg);
  TEST_ASSERT_TRUE(s.valve.on);

  s = stepWithValidPm(s, AFTER_WARMUP + 19000ULL, cfg);
  TEST_ASSERT_FALSE(s.valve.on);
}

void test_anti_chatter_min_on_off() {
  SystemConfig cfg;
  SystemState s = createInitialState(T0);
  s = setMode(s, OperatingMode::AUTO).nextState;
  s.readings.pm25 = 90;
  s = stepWithValidPm(s, AFTER_WARMUP, cfg);
  TEST_ASSERT_TRUE(s.blower.on);

  s.readings.pm25 = 20;
  s = stepWithValidPm(s, AFTER_WARMUP + 2000ULL, cfg);
  TEST_ASSERT_TRUE(s.blower.on);

  s = stepWithValidPm(s, AFTER_WARMUP + 10000ULL, cfg);
  TEST_ASSERT_FALSE(s.blower.on);

  s.readings.pm25 = 120;
  s = stepWithValidPm(s, AFTER_WARMUP + 13000ULL, cfg);
  TEST_ASSERT_FALSE(s.blower.on);

  s = stepWithValidPm(s, AFTER_WARMUP + 20000ULL, cfg);
  TEST_ASSERT_TRUE(s.blower.on);
}

void test_speed_and_gps_rule() {
  SystemConfig cfg;
  SystemState s = createInitialState(T0);
  s = setMode(s, OperatingMode::AUTO).nextState;
  s.readings.pm10 = 250;
  s.readings.gpsFix = true;
  s.readings.speedKmh = 2;
  s = stepWithValidPm(s, AFTER_WARMUP, cfg);
  TEST_ASSERT_FALSE(s.valve.on);
  TEST_ASSERT_FALSE(s.pump.on);

  s.readings.speedKmh = 10;
  s = stepWithValidPm(s, AFTER_WARMUP + 1000ULL, cfg);
  TEST_ASSERT_TRUE(s.valve.on);
  s = stepWithValidPm(s, AFTER_WARMUP + 2000ULL, cfg);
  TEST_ASSERT_TRUE(s.pump.on);

  s.readings.gpsFix = false;
  s = stepWithValidPm(s, AFTER_WARMUP + 3000ULL, cfg);
  TEST_ASSERT_FALSE(s.pump.on);
}

void test_tank_low_lockout() {
  SystemConfig cfg;
  SystemState s = createInitialState(T0);
  s = setMode(s, OperatingMode::AUTO).nextState;
  s.readings.pm10 = 250;
  s.readings.gpsFix = true;
  s.readings.speedKmh = 15;
  s = stepWithValidPm(s, AFTER_WARMUP, cfg);
  s = stepWithValidPm(s, AFTER_WARMUP + 1000ULL, cfg);
  TEST_ASSERT_TRUE(s.pump.on);

  s.tankLow = true;
  s = stepWithValidPm(s, AFTER_WARMUP + 2000ULL, cfg);
  TEST_ASSERT_FALSE(s.pump.on);
  TEST_ASSERT_TRUE(s.valve.on);

  s = stepWithValidPm(s, AFTER_WARMUP + 5000ULL, cfg);
  TEST_ASSERT_FALSE(s.valve.on);

  s = setMode(s, OperatingMode::MANUAL).nextState;
  ControlResult cr = applyManualControl(s, cfg, ActuatorTarget::PUMP, true, AFTER_WARMUP + 20000ULL);
  TEST_ASSERT_FALSE(cr.ok);
}

void test_sensor_fault_5s_timeout() {
  SystemConfig cfg;
  SystemState s = createInitialState(T0);
  s = setMode(s, OperatingMode::AUTO).nextState;
  s.readings.pm25 = 100;
  s.readings.pm10 = 200;
  s.readings.gpsFix = true;
  s.readings.speedKmh = 15;
  s = stepWithValidPm(s, AFTER_WARMUP, cfg);
  s = stepWithValidPm(s, AFTER_WARMUP + 1000ULL, cfg);
  TEST_ASSERT_TRUE(s.blower.on);
  TEST_ASSERT_TRUE(s.pump.on);

  DecideResult fault = decide(s, cfg, AFTER_WARMUP + 6000ULL);
  TEST_ASSERT_TRUE(fault.nextState.sensorFault);
  TEST_ASSERT_EQUAL(OperatingMode::MANUAL, fault.nextState.mode);
  TEST_ASSERT_FALSE(fault.nextState.blower.on);
  TEST_ASSERT_FALSE(fault.nextState.pump.on);
}

void test_estop_latch_and_physical_button_reset_guard() {
  SystemConfig cfg;
  SystemState s = createInitialState(T0);
  s = setMode(s, OperatingMode::AUTO).nextState;
  s.readings.pm25 = 100;
  s.readings.pm10 = 200;
  s.readings.gpsFix = true;
  s.readings.speedKmh = 15;
  s = stepWithValidPm(s, AFTER_WARMUP, cfg);
  s = stepWithValidPm(s, AFTER_WARMUP + 1000ULL, cfg);

  s = triggerEstop(s, AFTER_WARMUP + 2000ULL).nextState;
  TEST_ASSERT_TRUE(s.estop);
  TEST_ASSERT_FALSE(s.blower.on);
  TEST_ASSERT_FALSE(s.pump.on);
  TEST_ASSERT_FALSE(s.valve.on);
  TEST_ASSERT_FALSE(setMode(s, OperatingMode::MANUAL).ok);

  // Reject reset while physical button is still held
  ControlResult heldRes = resetEstop(s, true);
  TEST_ASSERT_FALSE(heldRes.ok);
  TEST_ASSERT_TRUE(heldRes.nextState.estop);

  // Accept reset once released
  ControlResult okRes = resetEstop(s, false);
  TEST_ASSERT_TRUE(okRes.ok);
  TEST_ASSERT_FALSE(okRes.nextState.estop);
  TEST_ASSERT_EQUAL(OperatingMode::MANUAL, okRes.nextState.mode);
}

void test_manual_valve_off_rejected_and_link_timeout() {
  SystemConfig cfg;
  SystemState s = createInitialState(T0);
  s = setMode(s, OperatingMode::MANUAL).nextState;
  s = applyManualControl(s, cfg, ActuatorTarget::PUMP, true, AFTER_WARMUP).nextState;
  TEST_ASSERT_TRUE(s.valve.on);
  s = stepWithValidPm(s, AFTER_WARMUP + 1000ULL, cfg);
  TEST_ASSERT_TRUE(s.pump.on);

  ControlResult vOff = applyManualControl(s, cfg, ActuatorTarget::VALVE, false, AFTER_WARMUP + 2000ULL);
  TEST_ASSERT_FALSE(vOff.ok);
  TEST_ASSERT_EQUAL_STRING("Stop pump first", vOff.error.c_str());

  // 120s manual link-lost timeout
  DecideResult lt = checkManualLinkTimeout(s, AFTER_WARMUP + 125000ULL, AFTER_WARMUP);
  TEST_ASSERT_FALSE(lt.nextState.pump.on);
  TEST_ASSERT_FALSE(lt.nextState.blower.on);
  TEST_ASSERT_EQUAL_STRING("Manual timeout, link lost", lt.events[0].message.c_str());
}

void test_lcd_formatting() {
  SystemState s = createInitialState(T0);
  s = setMode(s, OperatingMode::AUTO).nextState;
  s.readings.gpsFix = true;
  s.readings.speedKmh = 20;
  s.readings.pm25 = 20;
  s.readings.pm10 = 40;
  LcdLines p1 = formatLcd(s, 187, AqiCategory::Poor, T0 + 1000ULL);
  TEST_ASSERT_EQUAL_UINT32(16, p1.line1.size());
  TEST_ASSERT_EQUAL_UINT32(16, p1.line2.size());
  TEST_ASSERT_EQUAL_STRING("AQI:187 Poor    ", p1.line1.c_str());
  TEST_ASSERT_EQUAL_STRING("20km/h AUTO     ", p1.line2.c_str());

  LcdLines p2 = formatLcd(s, 187, AqiCategory::Poor, T0 + 4000ULL);
  TEST_ASSERT_EQUAL_STRING("PM2.5:20        ", p2.line1.c_str());
  TEST_ASSERT_EQUAL_STRING("PM10:40         ", p2.line2.c_str());
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_aqi_pm25_breakpoints);
  RUN_TEST(test_aqi_pm10_breakpoints_and_max);
  RUN_TEST(test_warmup_pauses_auto);
  RUN_TEST(test_valve_before_pump_and_hysteresis);
  RUN_TEST(test_anti_chatter_min_on_off);
  RUN_TEST(test_speed_and_gps_rule);
  RUN_TEST(test_tank_low_lockout);
  RUN_TEST(test_sensor_fault_5s_timeout);
  RUN_TEST(test_estop_latch_and_physical_button_reset_guard);
  RUN_TEST(test_manual_valve_off_rejected_and_link_timeout);
  RUN_TEST(test_lcd_formatting);
  return UNITY_END();
}

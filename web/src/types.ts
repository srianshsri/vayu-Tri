export type OperatingMode = 'AUTO' | 'MANUAL';

export type AqiCategory =
  | 'Good'
  | 'Satisfactory'
  | 'Moderate'
  | 'Poor'
  | 'Very Poor'
  | 'Severe';

export type ActuatorVisualState = 'OFF' | 'ON' | 'PENDING' | 'LOCKED';

export type SprayLineState =
  | 'idle'
  | 'valve_opening'
  | 'spraying'
  | 'pump_stopping'
  | 'valve_closing';

export type EventLevel = 'info' | 'warning' | 'fault';

export interface ActuatorStatus {
  on: boolean;
  state: ActuatorVisualState;
  lockReason: string | null;
  runTodayS: number;
}

export interface StatusResponse {
  ts: number;
  source: 'simulator' | 'hardware';
  mode: OperatingMode;
  estop: boolean;
  warmupRemainingS: number;
  sensorFault: boolean;
  readings: {
    pm25: number;
    pm10: number;
    aqi: number;
    aqiCategory: AqiCategory;
    lat: number;
    lon: number;
    speedKmh: number;
    gpsFix: boolean;
  };
  actuators: {
    blower: ActuatorStatus;
    pump: ActuatorStatus;
    valve: ActuatorStatus;
  };
  sprayLine: SprayLineState;
  tankLow: boolean;
  lcd: {
    line1: string;
    line2: string;
  };
}

export interface SystemConfig {
  sprayOnPm10: number;
  sprayOffPm10: number;
  filterOnPm25: number;
  filterOffPm25: number;
  minSpeedKmh: number;
  requireMovement: boolean;
  minOnS: number;
  minOffS: number;
}

export const DEFAULT_CONFIG: SystemConfig = {
  sprayOnPm10: 150,
  sprayOffPm10: 100,
  filterOnPm25: 60,
  filterOffPm25: 45,
  minSpeedKmh: 5,
  requireMovement: true,
  minOnS: 10,
  minOffS: 10,
};

export interface EventLogEntry {
  id: string;
  ts: number;
  level: EventLevel;
  message: string;
}

export interface ReadingRecord {
  timestamp: string;
  ts: number;
  lat: number;
  lon: number;
  speed_kmh: number;
  pm25: number;
  pm10: number;
  aqi: number;
  aqiCategory: AqiCategory;
  blower: boolean;
  pump: boolean;
  valve: boolean;
  mode: OperatingMode;
}

export interface SimulatorState {
  pm25: number;
  pm10: number;
  speedKmh: number;
  lat: number;
  lon: number;
  driveRoute: boolean;
  autoDrift: boolean;
  tankLow: boolean;
  pmsDisconnected: boolean;
  gpsLost: boolean;
}

export interface ChartPoint {
  ts: number;
  timeLabel: string;
  pm25: number;
  pm10: number;
}

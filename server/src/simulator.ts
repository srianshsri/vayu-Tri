import type { SimulatorState } from './types.js';

export interface Waypoint {
  name: string;
  lat: number;
  lon: number;
}

// 14-waypoint closed loop through Lucknow, starting at Hazratganj (26.8467, 80.9462)
export const LUCKNOW_ROUTE: Waypoint[] = [
  { name: 'Hazratganj Crossing', lat: 26.8467, lon: 80.9462 },
  { name: 'Vidhan Sabha Marg', lat: 26.8438, lon: 80.9421 },
  { name: 'Charbagh Station', lat: 26.8316, lon: 80.9209 },
  { name: 'Alambagh Chauraha', lat: 26.8126, lon: 80.9032 },
  { name: 'Singar Nagar', lat: 26.8054, lon: 80.8965 },
  { name: 'Rajajipuram', lat: 26.8431, lon: 80.8856 },
  { name: 'Chowk', lat: 26.8669, lon: 80.9073 },
  { name: 'Aminabad', lat: 26.8491, lon: 80.9277 },
  { name: 'Kaiserbagh', lat: 26.8548, lon: 80.9355 },
  { name: 'Aliganj Sector H', lat: 26.8902, lon: 80.9458 },
  { name: 'Mahanagar', lat: 26.8763, lon: 80.9592 },
  { name: 'Indira Nagar', lat: 26.8825, lon: 80.9921 },
  { name: 'Gomti Nagar', lat: 26.8549, lon: 81.0016 },
  { name: 'Gomti Riverfront', lat: 26.8509, lon: 80.9642 },
];

export function createInitialSimulator(): SimulatorState {
  return {
    pm25: 20,
    pm10: 40,
    speedKmh: 20,
    lat: LUCKNOW_ROUTE[0].lat,
    lon: LUCKNOW_ROUTE[0].lon,
    driveRoute: true,
    autoDrift: false,
    tankLow: false,
    pmsDisconnected: false,
    gpsLost: false,
    routeIndex: 0,
    routeProgress: 0,
  };
}

function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLatKm = (lat2 - lat1) * 111.32;
  const dLonKm = (lon2 - lon1) * 111.32 * Math.cos((lat1 * Math.PI) / 180);
  return Math.hypot(dLatKm, dLonKm);
}

export function stepSimulator(sim: SimulatorState, dtSec: number): void {
  if (sim.autoDrift) {
    const d25 = (Math.random() - 0.5) * 6;
    const d10 = (Math.random() - 0.5) * 10;
    sim.pm25 = Math.max(0, Math.min(400, Math.round((sim.pm25 + d25) * 10) / 10));
    sim.pm10 = Math.max(0, Math.min(600, Math.round((sim.pm10 + d10) * 10) / 10));
  }

  if (sim.driveRoute && !sim.gpsLost && sim.speedKmh > 0) {
    let remainingKm = (sim.speedKmh / 3600) * dtSec * 8; // 8x map speed factor so route is clearly visible
    let safety = 0;
    while (remainingKm > 0 && safety < LUCKNOW_ROUTE.length) {
      safety++;
      const curr = LUCKNOW_ROUTE[sim.routeIndex];
      const nextIdx = (sim.routeIndex + 1) % LUCKNOW_ROUTE.length;
      const next = LUCKNOW_ROUTE[nextIdx];
      const segKm = Math.max(0.05, distanceKm(curr.lat, curr.lon, next.lat, next.lon));
      const segRemainingKm = segKm * (1 - sim.routeProgress);

      if (remainingKm >= segRemainingKm) {
        remainingKm -= segRemainingKm;
        sim.routeIndex = nextIdx;
        sim.routeProgress = 0;
      } else {
        sim.routeProgress += remainingKm / segKm;
        remainingKm = 0;
      }
    }

    const a = LUCKNOW_ROUTE[sim.routeIndex];
    const b = LUCKNOW_ROUTE[(sim.routeIndex + 1) % LUCKNOW_ROUTE.length];
    sim.lat = Number((a.lat + (b.lat - a.lat) * sim.routeProgress).toFixed(6));
    sim.lon = Number((a.lon + (b.lon - a.lon) * sim.routeProgress).toFixed(6));
  }
}

export const SIM_PRESETS: Record<'clean' | 'dust' | 'smog', { pm25: number; pm10: number }> = {
  clean: { pm25: 20, pm10: 40 },
  dust: { pm25: 85, pm10: 220 },
  smog: { pm25: 180, pm10: 320 },
};

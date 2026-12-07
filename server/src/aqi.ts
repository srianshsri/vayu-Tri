import type { AqiCategory } from './types.js';

interface Breakpoint {
  bLow: number;
  bHigh: number;
  iLow: number;
  iHigh: number;
}

const PM25_BREAKPOINTS: Breakpoint[] = [
  { bLow: 0, bHigh: 30, iLow: 0, iHigh: 50 },
  { bLow: 31, bHigh: 60, iLow: 51, iHigh: 100 },
  { bLow: 61, bHigh: 90, iLow: 101, iHigh: 200 },
  { bLow: 91, bHigh: 120, iLow: 201, iHigh: 300 },
  { bLow: 121, bHigh: 250, iLow: 301, iHigh: 400 },
  { bLow: 251, bHigh: 380, iLow: 401, iHigh: 500 },
];

const PM10_BREAKPOINTS: Breakpoint[] = [
  { bLow: 0, bHigh: 50, iLow: 0, iHigh: 50 },
  { bLow: 51, bHigh: 100, iLow: 51, iHigh: 100 },
  { bLow: 101, bHigh: 250, iLow: 101, iHigh: 200 },
  { bLow: 251, bHigh: 350, iLow: 201, iHigh: 300 },
  { bLow: 351, bHigh: 430, iLow: 301, iHigh: 400 },
  { bLow: 431, bHigh: 510, iLow: 401, iHigh: 500 },
];

export function computeSubIndex(concentration: number, breakpoints: Breakpoint[]): number {
  if (!Number.isFinite(concentration) || concentration <= 0) {
    return 0;
  }

  for (const bp of breakpoints) {
    if (concentration <= bp.bHigh) {
      const clampedVal = Math.max(bp.bLow, concentration);
      const ratio = (clampedVal - bp.bLow) / (bp.bHigh - bp.bLow);
      const raw = bp.iLow + ratio * (bp.iHigh - bp.iLow);
      return Math.min(500, Math.max(0, Math.round(raw)));
    }
  }

  return 500;
}

export function computeAqi(pm25: number, pm10: number): {
  aqi: number;
  pm25SubIndex: number;
  pm10SubIndex: number;
  category: AqiCategory;
} {
  const pm25SubIndex = computeSubIndex(pm25, PM25_BREAKPOINTS);
  const pm10SubIndex = computeSubIndex(pm10, PM10_BREAKPOINTS);
  const aqi = Math.min(500, Math.max(pm25SubIndex, pm10SubIndex));
  return {
    aqi,
    pm25SubIndex,
    pm10SubIndex,
    category: getAqiCategory(aqi),
  };
}

export function getAqiCategory(aqi: number): AqiCategory {
  if (aqi <= 50) return 'Good';
  if (aqi <= 100) return 'Satisfactory';
  if (aqi <= 200) return 'Moderate';
  if (aqi <= 300) return 'Poor';
  if (aqi <= 400) return 'Very Poor';
  return 'Severe';
}

import { useMemo, useState } from 'react';
import { Download, MapPin, Navigation, Satellite } from 'lucide-react';
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer } from 'react-leaflet';
import { API_BASE, useVayuStore } from '../store/useVayuStore';
import type { AqiCategory, ReadingRecord } from '../types';

const AQI_HEX: Record<AqiCategory, string> = {
  Good: '#10b981',
  Satisfactory: '#14b8a6',
  Moderate: '#f59e0b',
  Poor: '#f97316',
  'Very Poor': '#ef4444',
  Severe: '#e11d48',
};

function SvgFallbackMap({
  readings,
  lat,
  lon,
  speedKmh,
}: {
  readings: ReadingRecord[];
  lat: number;
  lon: number;
  speedKmh: number;
}) {
  const { points, pathD, curX, curY } = useMemo(() => {
    const allLats = [...readings.map((r) => r.lat), lat];
    const allLons = [...readings.map((r) => r.lon), lon];
    const minLat = Math.min(...allLats) - 0.005;
    const maxLat = Math.max(...allLats) + 0.005;
    const minLon = Math.min(...allLons) - 0.005;
    const maxLon = Math.max(...allLons) + 0.005;
    const spanLat = Math.max(0.01, maxLat - minLat);
    const spanLon = Math.max(0.01, maxLon - minLon);

    const project = (la: number, lo: number) => ({
      x: 20 + ((lo - minLon) / spanLon) * 360,
      y: 200 - ((la - minLat) / spanLat) * 180,
    });

    const pts = readings.map((r) => ({
      ...project(r.lat, r.lon),
      color: AQI_HEX[r.aqiCategory] ?? '#14b8a6',
      aqi: r.aqi,
    }));

    const d =
      pts.length > 1
        ? pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
        : '';

    const cur = project(lat, lon);
    return { points: pts, pathD: d, curX: cur.x, curY: cur.y };
  }, [readings, lat, lon]);

  return (
    <div
      data-testid="svg-fallback-map"
      className="relative flex h-64 w-full flex-col items-center justify-center overflow-hidden rounded-xl border border-slate-700 bg-slate-950"
    >
      <span className="absolute left-2.5 top-2 rounded bg-slate-800/90 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
        SVG Hotspot Scatter (Offline Tile Fallback)
      </span>
      <svg viewBox="0 0 400 220" className="h-full w-full" role="img" aria-label="GPS hotspot scatter map">
        <defs>
          <pattern id="grid" width="25" height="25" patternUnits="userSpaceOnUse">
            <path d="M 25 0 L 0 0 0 25" fill="none" stroke="#1e293b" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="400" height="220" fill="url(#grid)" />
        {pathD && <path d={pathD} fill="none" stroke="#38bdf8" strokeWidth="1.5" strokeOpacity="0.6" />}
        {points.map((p, idx) => (
          <circle key={idx} cx={p.x} cy={p.y} r="3.5" fill={p.color} fillOpacity="0.85" />
        ))}
        <circle cx={curX} cy={curY} r="7" fill="#06b6d4" fillOpacity="0.3" />
        <circle cx={curX} cy={curY} r="4.5" fill="#22d3ee" stroke="#ffffff" strokeWidth="1.5" />
      </svg>
      <span className="absolute bottom-2 right-2.5 text-[10px] text-slate-400">
        {lat.toFixed(4)}, {lon.toFixed(4)} • {speedKmh.toFixed(1)} km/h
      </span>
    </div>
  );
}

export function HotspotMap() {
  const status = useVayuStore((s) => s.status);
  const readings = useVayuStore((s) => s.readings);
  const [tileFailed, setTileFailed] = useState(false);

  const lat = status?.readings.lat ?? 26.8467;
  const lon = status?.readings.lon ?? 80.9462;
  const speed = status?.readings.speedKmh ?? 0;
  const gpsFix = status?.readings.gpsFix ?? true;

  const trail = useMemo(
    () => readings.map((r) => [r.lat, r.lon] as [number, number]),
    [readings]
  );

  return (
    <section
      aria-labelledby="map-heading"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin className="h-5 w-5 text-teal-500" aria-hidden="true" />
          <h2
            id="map-heading"
            className="text-sm font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200"
          >
            GPS + Pollution Hotspot Map
          </h2>
        </div>

        <a
          href={`${API_BASE}/api/readings.csv`}
          download="vayu-tri-readings.csv"
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Download readings (CSV)
        </a>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1 font-mono">
          <Navigation className="h-3.5 w-3.5 text-cyan-500" aria-hidden="true" />
          {lat.toFixed(5)}, {lon.toFixed(5)}
        </span>
        <span className="font-mono font-semibold">{speed.toFixed(1)} km/h</span>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
            gpsFix
              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              : 'bg-red-500/15 text-red-700 dark:text-red-300'
          }`}
        >
          <Satellite className="h-3 w-3" aria-hidden="true" />
          {gpsFix ? 'GPS FIX' : 'NO GPS FIX'}
        </span>
      </div>

      <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
        {tileFailed ? (
          <SvgFallbackMap readings={readings} lat={lat} lon={lon} speedKmh={speed} />
        ) : (
          <div className="h-64 w-full">
            <MapContainer
              center={[lat, lon]}
              zoom={13}
              scrollWheelZoom={false}
              className="h-full w-full"
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                eventHandlers={{
                  tileerror: () => setTileFailed(true),
                }}
              />
              {trail.length > 1 && (
                <Polyline positions={trail} pathOptions={{ color: '#06b6d4', weight: 3, opacity: 0.7 }} />
              )}
              {readings.slice(-200).map((r, idx) => (
                <CircleMarker
                  key={`${r.ts}-${idx}`}
                  center={[r.lat, r.lon]}
                  radius={5}
                  pathOptions={{
                    color: AQI_HEX[r.aqiCategory] ?? '#14b8a6',
                    fillColor: AQI_HEX[r.aqiCategory] ?? '#14b8a6',
                    fillOpacity: 0.75,
                    weight: 1,
                  }}
                >
                  <Popup>
                    <div className="text-xs">
                      <div className="font-bold">AQI {r.aqi} ({r.aqiCategory})</div>
                      <div>PM2.5: {r.pm25} | PM10: {r.pm10}</div>
                      <div>Speed: {r.speed_kmh} km/h</div>
                    </div>
                  </Popup>
                </CircleMarker>
              ))}
              <CircleMarker
                center={[lat, lon]}
                radius={8}
                pathOptions={{
                  color: '#ffffff',
                  fillColor: '#06b6d4',
                  fillOpacity: 1,
                  weight: 2.5,
                }}
              >
                <Popup>
                  <div className="text-xs font-semibold">
                    Vayu-tri Vehicle • {speed.toFixed(1)} km/h
                  </div>
                </Popup>
              </CircleMarker>
            </MapContainer>
          </div>
        )}
      </div>
    </section>
  );
}

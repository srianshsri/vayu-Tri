import { useEffect } from 'react';
import { ActuatorControls } from './components/ActuatorControls';
import { AirQualityCard } from './components/AirQualityCard';
import { EmergencyStop } from './components/EmergencyStop';
import { EventLog } from './components/EventLog';
import { Header } from './components/Header';
import { HotspotMap } from './components/HotspotMap';
import { ModeThresholds } from './components/ModeThresholds';
import { SimulatorDrawer } from './components/SimulatorDrawer';
import { StatusBanners } from './components/StatusBanners';
import { VirtualLcd } from './components/VirtualLcd';
import { useVayuStore } from './store/useVayuStore';

export function App() {
  const connect = useVayuStore((s) => s.connect);

  useEffect(() => {
    return connect();
  }, [connect]);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 dark:bg-slate-900 dark:text-slate-100">
      <Header />

      <main className="mx-auto max-w-[1600px] px-4 py-4">
        <StatusBanners />

        <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-start">
          {/* Responsive 3-column desktop / 2-column tablet / 1-column mobile dashboard */}
          <div className="grid flex-1 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {/* Column 1 */}
            <div className="space-y-4">
              <AirQualityCard />
              <VirtualLcd />
            </div>

            {/* Column 2 */}
            <div className="space-y-4">
              <ActuatorControls />
              <HotspotMap />
            </div>

            {/* Column 3 */}
            <div className="space-y-4 md:col-span-2 xl:col-span-1">
              <ModeThresholds />
              <EventLog />
              <EmergencyStop />
            </div>
          </div>

          <SimulatorDrawer />
        </div>
      </main>
    </div>
  );
}

export default App;

import { useEffect } from 'react';
import { OctagonAlert } from 'lucide-react';
import { useVayuStore } from '../store/useVayuStore';

export function EmergencyStop() {
  const status = useVayuStore((s) => s.status);
  const triggerEstop = useVayuStore((s) => s.triggerEstop);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        triggerEstop();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerEstop]);

  const active = status?.estop ?? false;

  return (
    <div className="sticky bottom-2 z-20 md:static">
      <button
        type="button"
        data-testid="estop-button"
        onClick={triggerEstop}
        aria-label="Emergency Stop: immediately turn off pump, blower, and valve (Shortcut: Escape)"
        className={`flex min-h-[56px] w-full items-center justify-center gap-3 rounded-2xl border-2 px-6 py-3.5 text-base font-black uppercase tracking-wider text-white shadow-xl transition focus:outline-none focus-visible:ring-4 focus-visible:ring-red-300 ${
          active
            ? 'border-red-400 bg-red-800 opacity-90'
            : 'border-red-400 bg-red-600 hover:bg-red-500 active:scale-[0.99]'
        }`}
      >
        <OctagonAlert className="h-6 w-6 shrink-0" aria-hidden="true" />
        <span>EMERGENCY STOP (ALL OFF)</span>
        <span className="hidden rounded bg-red-950/60 px-2 py-0.5 text-[10px] font-bold sm:inline">
          ESC
        </span>
      </button>
    </div>
  );
}

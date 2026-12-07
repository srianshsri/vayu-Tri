import { Cpu } from 'lucide-react';
import { useVayuStore } from '../store/useVayuStore';

export function VirtualLcd() {
  const status = useVayuStore((s) => s.status);
  const line1 = status?.lcd.line1 ?? 'VAYU-TRI INIT   ';
  const line2 = status?.lcd.line2 ?? 'WAITING DATA... ';

  return (
    <section
      aria-labelledby="lcd-heading"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Cpu className="h-5 w-5 text-teal-500" aria-hidden="true" />
          <h2
            id="lcd-heading"
            className="text-sm font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200"
          >
            Virtual 16×2 I2C LCD
          </h2>
        </div>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          4s / 2s cycle
        </span>
      </div>

      <div className="mt-3 rounded-xl border-4 border-slate-700 bg-slate-800 p-3 shadow-inner">
        <div
          data-testid="virtual-lcd"
          aria-live="polite"
          className="lcd-screen rounded-md px-4 py-3 text-lg font-bold leading-relaxed tracking-[0.14em] sm:text-xl"
        >
          <div className="whitespace-pre" data-testid="lcd-line-1">
            {line1}
          </div>
          <div className="whitespace-pre" data-testid="lcd-line-2">
            {line2}
          </div>
        </div>
      </div>
    </section>
  );
}

import { useState } from 'react';
import { formatCentavos } from '../../services/money';

export default function SupervisorSalesChart({ days }) {
  const [selectedDate, setSelectedDate] = useState(null);
  const [previewDate, setPreviewDate] = useState(null);
  const maximum = Math.max(...days.map(day => day.sales_centavos), 100);
  const dateLabel = value => new Date(value + 'T00:00:00+08:00').toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' });
  const active = days.find(day => day.date === (previewDate ?? selectedDate)) ?? days.at(-1);

  return <figure aria-label="Daily merchandise sales in PHP" className="mt-5">
    <figcaption className="sr-only">Seven days including today, by qualifying handover date. Each bar gives the date and merchandise sales.</figcaption>
    <p className="mb-2 text-xs tabular-nums text-gray-500">{formatCentavos(maximum)}</p>
    <ol className="grid grid-cols-7 gap-1 sm:gap-2">
      {days.map((day, index) => {
        const label = dateLabel(day.date);
        const amount = formatCentavos(day.sales_centavos);
        const today = index === days.length - 1;
        return <li key={day.date} className="min-w-0">
          <button type="button" aria-label={`${label}: ${amount}${today ? ', today so far' : ''}`}
            onClick={() => { setSelectedDate(day.date); setPreviewDate(null); }} onFocus={() => setPreviewDate(day.date)} onBlur={() => setPreviewDate(null)}
            onPointerEnter={event => { if (event.pointerType === 'mouse') setPreviewDate(day.date); }}
            onPointerLeave={event => { if (event.pointerType === 'mouse') setPreviewDate(null); }}
            className="block w-full touch-manipulation rounded-md outline-green-700 focus-visible:outline-2">
            <span className="flex h-40 items-end justify-center border-b border-gray-400">
              {day.sales_centavos > 0 && <span aria-hidden="true" className="w-full max-w-10 rounded-t-md bg-green-700" style={{ height: `${day.sales_centavos / maximum * 100}%` }} />}
            </span>
            <time dateTime={day.date} className="mt-2 block text-center text-[10px] font-medium text-gray-600 sm:text-xs">{label}</time>
            {today && <span aria-hidden="true" className="block text-center text-[10px] font-semibold leading-tight text-green-800">Today so far</span>}
          </button>
        </li>;
      })}
    </ol>
    <p className="mt-1 text-xs text-gray-500">{formatCentavos(0)} baseline</p>
    <p className="mt-3 text-sm font-semibold text-green-800">{active === days.at(-1) ? 'Today so far' : dateLabel(active.date)} · {formatCentavos(active.sales_centavos)}</p>
  </figure>;
}

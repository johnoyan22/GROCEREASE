import { formatCentavos } from '../../services/money';

export default function SupervisorSalesChart({ days }) {
  const maximum = Math.max(...days.map(day => day.sales_centavos), 100);
  const dateLabel = value => new Date(value + 'T00:00:00+08:00').toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' });

  return <figure aria-label="Daily merchandise sales in PHP" className="mt-5">
    <figcaption className="sr-only">Seven days including today, by qualifying handover date. Each bar gives the date and merchandise sales.</figcaption>
    <p className="mb-2 text-xs tabular-nums text-gray-500">{formatCentavos(maximum)}</p>
    <ol className="grid grid-cols-7 gap-2 border-b border-gray-200">
      {days.map((day, index) => {
        const label = dateLabel(day.date);
        const amount = formatCentavos(day.sales_centavos);
        return <li key={day.date} tabIndex={0} aria-label={label + ': ' + amount + (index === days.length - 1 ? ', today' : '')} title={label + ': ' + amount}
          className="group relative min-w-0 rounded-lg outline-green-700 focus-visible:outline-2">
          <div className="flex h-44 items-end justify-center rounded-t-lg bg-green-50">
            <div aria-hidden="true" className="w-full max-w-10 rounded-t-md bg-green-700" style={{ height: `${day.sales_centavos / maximum * 100}%` }} />
          </div>
          <div className={'pointer-events-none absolute top-2 z-10 hidden whitespace-nowrap rounded-md bg-gray-800 px-2 py-1 text-xs text-white group-hover:block group-focus:block ' + (index < 2 ? 'left-0' : index > 4 ? 'right-0' : 'left-1/2 -translate-x-1/2')}>{amount}</div>
          <time dateTime={day.date} className="mt-2 block text-center text-[10px] font-medium text-gray-600 sm:text-xs">{label}</time>
          <span className="mb-2 block h-4 text-center text-[10px] font-semibold text-green-800">{index === days.length - 1 ? 'Today' : ''}</span>
        </li>;
      })}
    </ol>
    <p className="mt-2 text-xs text-gray-500">{formatCentavos(0)} · Hover or focus a bar for its sales.</p>
  </figure>;
}

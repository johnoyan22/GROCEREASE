export default function StaffUnreadBadge({ count }) {
  if (!(count > 0)) return null;
  return <span aria-hidden="true" className="inline-flex min-w-5 shrink-0 items-center justify-center rounded-full bg-red-700 px-1.5 py-0.5 text-xs font-bold leading-none text-white tabular-nums">
    {count > 99 ? '99+' : count}
  </span>;
}

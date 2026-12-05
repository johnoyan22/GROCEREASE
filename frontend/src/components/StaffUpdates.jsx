import { Link } from 'react-router-dom';
import useDashboardSummary from '../hooks/useDashboardSummary';
import useStaffActivity from '../hooks/useStaffActivity';
import { databaseDate } from '../services/dates';
import DashboardLoadState from './DashboardLoadState';
import RecentUpdates from './inventory/dashboard/RecentUpdates';
import LowStockNotifications from './LowStockNotifications';

function ActivityList({ title, link, events }) {
  return <section aria-label={title} className="rounded-xl border border-gray-200 bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">{title}</h2>
      <Link className="text-sm font-semibold text-green-800 underline" to={link}>Open {title === 'Product activity' ? 'products' : 'orders'}</Link>
    </div>
    {events.length ? <ul className="mt-2 divide-y divide-gray-100">
      {events.map(event => <li key={event.id} className="py-3">
        <p className="break-words text-sm font-semibold">{event.title} · {event.subject}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-600">
          {event.unread && <span className="rounded-full bg-red-50 px-2 py-0.5 font-semibold text-red-800">Unread</span>}
          <time>{databaseDate(event.created_at).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })}</time>
        </div>
      </li>)}
    </ul> : <p className="mt-3 text-sm text-gray-600">No recent updates.</p>}
  </section>;
}

export default function StaffUpdates({ role, title = 'Notification', basePath = '/inventory' }) {
  const summary = useDashboardSummary(role);
  const activity = useStaffActivity({ recent: true });
  return <div>
    <h1 className="mb-5 text-2xl font-bold">{title}</h1>
    {activity.loading && <p role="status" className="mb-4 text-sm">Loading product and order activity…</p>}
    {activity.error && <p role="alert" className="mb-4 text-sm text-red-800">{activity.error} <button type="button" onClick={activity.reload} className="underline">Retry activity</button></p>}
    {activity.data?.recent && <div className="mb-6 grid gap-4 xl:grid-cols-2">
      <ActivityList title="Product activity" events={activity.data.recent.products ?? []} link={basePath + (role === 'supervisor' ? '/inventory' : '/products')} />
      <ActivityList title="Order activity" events={activity.data.recent.orders ?? []} link={basePath + '/orders'} />
    </div>}
    <LowStockNotifications />
    <div className="mt-6"><DashboardLoadState summary={summary} />{summary.data && <RecentUpdates data={summary.data} role={role} />}</div>
  </div>;
}

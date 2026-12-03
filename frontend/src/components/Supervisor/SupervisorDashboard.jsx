import { Link } from 'react-router-dom';
import { Banknote, CheckCheck, Package, PackageCheck } from 'lucide-react';
import { useSupervisor } from './SupervisorContext';
import useDashboardSummary from '../../hooks/useDashboardSummary';
import useStorePage from '../../hooks/useStorePage';
import { getLowStockNotifications } from '../../services/api';
import { formatCentavos } from '../../services/money';
import { databaseDate } from '../../services/dates';
import { sellingUnits } from '../../services/product-units';
import DashboardLoadState from '../DashboardLoadState';
import InventoryPageHeader from '../inventory/shared/InventoryPageHeader';
import SupervisorSalesChart from './SupervisorSalesChart';
import SupervisorTopProducts from './SupervisorTopProducts';

const panelClass = 'min-w-0 rounded-xl border border-gray-200 bg-white p-5';
const linkClass = 'text-sm font-semibold text-green-800 underline underline-offset-4';

export function SupervisorDashboard() {
  const { supervisorPath } = useSupervisor();
  const summary = useDashboardSummary('supervisor');
  const notices = useStorePage(getLowStockNotifications, { page: 1 }, true);
  const data = summary.data;
  const sales = data?.sales;
  const salesAvailable = sales?.available === true;
  const cards = data ? [
    { Icon: Package, label: 'Active orders', value: data.active_orders, to: supervisorPath('orders') + '?queue=active',
      detail: `${data.waiting_orders} waiting · ${data.preparing_orders} preparing` },
    { Icon: PackageCheck, label: 'Ready for pickup', value: data.ready_orders, to: supervisorPath('orders') + '?queue=ready', detail: 'Open pickup queue' },
    { Icon: CheckCheck, label: 'Completed today', value: salesAvailable ? sales.completed_today : 'Unavailable', detail: 'Qualifying handovers today' },
    { Icon: Banknote, label: 'Sales today', value: salesAvailable ? formatCentavos(sales.sales_today_centavos) : 'Unavailable', detail: 'Merchandise sales · PHP' },
  ] : [];

  function refresh() { summary.reload(); notices.reload(); }

  return <div>
    <InventoryPageHeader title="Dashboard" description="Your store's order workload and today's sales." />
    <DashboardLoadState summary={{ ...summary, reload: refresh }} />
    {data && <>
      <section aria-label="Store overview" className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ Icon, label, value, to, detail }) => {
          const content = <><div className="flex items-center gap-2 text-gray-500"><Icon size={18} aria-hidden="true" /><h2 className="text-sm font-semibold text-gray-700">{label}</h2></div><p className="my-3 break-words text-3xl font-bold tabular-nums text-green-800">{value}</p><p className="text-xs text-gray-600">{detail}</p></>;
          return to ? <Link key={label} to={to} aria-label={label + ', ' + value} className={panelClass + ' hover:border-green-700'}>{content}</Link>
            : <article key={label} aria-label={label} className={panelClass}>{content}</article>;
        })}
      </section>
      {data.active_orders === 0 && <p className="mt-3 text-sm text-gray-600">Your store has no active orders.</p>}

      <div className="mt-5 grid min-w-0 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section aria-labelledby="supervisor-sales-title" className={panelClass}>
          <div className="flex flex-wrap items-start justify-between gap-3"><h2 id="supervisor-sales-title" className="font-semibold">Sales over the last 7 days</h2><Link to={supervisorPath('sales-reports') + '?type=daily_sales'} className={linkClass}>View sales report</Link></div>
          <p className="mt-2 text-xs text-gray-500">Merchandise sales in PHP, excluding platform charges and before refunds. Handover dates use Philippine time.</p>
          {salesAvailable ? <SupervisorSalesChart days={sales.days} /> : <p role="alert" className="mt-6 text-sm text-red-700">Sales are unavailable. Refresh the dashboard to try again.</p>}
        </section>
        <SupervisorTopProducts ranking={data.top_products} loading={summary.loading} retry={() => summary.reload({ keepData: true })} />
      </div>
    </>}

    <div className="mt-5 grid min-w-0 gap-5 xl:grid-cols-2">
        {data && <section aria-labelledby="supervisor-low-stock-title" className={panelClass}>
          <div className="flex flex-wrap items-start justify-between gap-3"><h2 id="supervisor-low-stock-title" className="font-semibold">Low stock</h2><Link to={supervisorPath('low-stock')} className={linkClass}>View monitoring</Link></div>
          <p className="mt-2 text-xs text-gray-500">Physical stock at or below the reorder level.</p>
          {data.low_stock_preview.length === 0 ? <p className="mt-5 text-sm text-gray-600">No active products are at or below their reorder level.</p> : <ul className="mt-3 divide-y divide-gray-100">
            {data.low_stock_preview.map(item => <li key={item.store_inventory_id} className="py-3">
              <p className="break-words text-sm font-semibold">{item.product_name}</p>
              {item.physical_quantity === 0 && <p className="mt-1 text-xs font-semibold text-red-700">Out of stock</p>}
              <p className="mt-1 text-xs leading-5 text-gray-600">Physical: {item.physical_quantity} {sellingUnits(item, item.physical_quantity)} · Reorder level: {item.reorder_level} {sellingUnits(item, item.reorder_level)}</p>
            </li>)}
          </ul>}
        </section>}

      <section aria-labelledby="supervisor-notifications-title" className={panelClass + (data ? '' : ' xl:col-span-2')}>
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="supervisor-notifications-title" className="font-semibold">Recent stock alerts</h2><Link to={supervisorPath('notifications')} className={linkClass}>View all</Link></div>
        {notices.loading ? <p role="status" className="mt-4 text-sm text-gray-600">Loading notifications...</p>
          : notices.error ? <p role="alert" className="mt-4 text-sm text-red-700">Notifications are unavailable. <button type="button" onClick={notices.reload} className="underline">Retry notifications</button></p>
            : notices.data.notifications.length === 0 ? <p className="mt-4 text-sm text-gray-600">No recent stock alerts.</p>
              : <ul className="mt-3 divide-y divide-gray-100">{notices.data.notifications.slice(0, 3).map(notice => {
                const date = databaseDate(notice.delivered_at);
                return <li key={notice.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                  <div className="min-w-0"><p className="break-words text-sm font-semibold">{notice.episode.product_name}: low stock</p><p className="mt-1 text-xs text-gray-600">Physical stock reached {notice.episode.observed_physical_qty}; reorder level {notice.episode.reorder_level}.</p></div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">{!notice.read_at && <span className="rounded-full bg-green-50 px-2 py-1 font-semibold text-green-800">Unread</span>}<time dateTime={date.toISOString()}>{date.toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' })}</time></div>
                </li>;
              })}</ul>}
      </section>
    </div>
  </div>;
}

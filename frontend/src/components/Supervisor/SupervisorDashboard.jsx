import { Link } from 'react-router-dom';
import { useSupervisor } from './SupervisorContext';
import useDashboardSummary from '../../hooks/useDashboardSummary';
import DashboardLoadState from '../DashboardLoadState';
import InventoryPageHeader from '../inventory/shared/InventoryPageHeader';

export function SupervisorDashboard() {
  const {supervisorPath}=useSupervisor(), summary=useDashboardSummary('supervisor');
  const data=summary.data;
  const cards=data?[
    ['Pending stock additions',data.pending_stock_additions,supervisorPath('stock-approvals')+'?section=addition&status=pending','Review additions'],
    ['Pending count corrections',data.pending_stock_corrections,supervisorPath('stock-approvals')+'?section=correction&status=pending','Review corrections'],
    ['Waiting orders',data.waiting_orders,supervisorPath('orders')+'?queue=waiting','Review preparation'],
    ['Ready for pickup',data.ready_orders,supervisorPath('orders')+'?queue=ready','Open pickup queue'],
    ['Schedule reviews',data.schedule_reviews,supervisorPath('orders')+'?queue=schedule_reviews','Review pickup windows']
  ]:[];
  return <div><InventoryPageHeader title="Dashboard" description="Review your store's next actions." /><DashboardLoadState summary={summary} />
    {data&&<>{data.active_orders===0&&<p className="my-4 rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-600">Your store has no active orders.</p>}
      <section aria-label="Supervisor tasks" className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">{cards.map(([label,count,to,action])=><Link key={label} to={to} aria-label={label+', '+count} className="rounded-xl border border-gray-200 bg-white p-5 hover:border-green-700"><h2 className="text-sm font-semibold text-gray-700">{label}</h2><p className="my-3 text-3xl font-bold text-green-800">{count}</p><p className="text-sm font-semibold text-green-800">{action}</p></Link>)}</section>
      <section className="mt-5 rounded-xl border border-gray-200 bg-white p-5"><h2 className="font-semibold">Store operations</h2><p className="mt-2 text-sm text-gray-600">{data.available_workers} available workers · {data.busy_workers} busy workers</p><div className="mt-4 flex flex-wrap gap-3"><Link className="rounded-lg border border-gray-300 px-4 py-2 text-sm" to={supervisorPath('workers')}>Store Workers</Link><Link className="rounded-lg border border-gray-300 px-4 py-2 text-sm" to={supervisorPath('return-refund')}>Return &amp; Refund</Link></div></section>
    </>}
  </div>;
}

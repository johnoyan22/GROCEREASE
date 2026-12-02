import { Link } from 'react-router-dom';
import useDashboardSummary from '../../hooks/useDashboardSummary';
import DashboardLoadState from '../../components/DashboardLoadState';
import InventoryLayout from '../../components/inventory/layout/InventoryLayout';
import InventoryPageHeader from '../../components/inventory/shared/InventoryPageHeader';
import { ClipboardCheck, Package, TriangleAlert } from 'lucide-react';

export default function InventoryDashboard() {
  const summary=useDashboardSummary('inventory_worker');
  const data=summary.data;
  return <InventoryLayout>
    <InventoryPageHeader title="Dashboard" description="Review requests, monitor low stock and keep batch counts accurate."><Link to="/inventory/stock" className="rounded-lg bg-green-700 px-4 py-2.5 text-sm font-semibold text-white">Manage stock</Link></InventoryPageHeader>
    <DashboardLoadState summary={summary} />
    {data&&<>
      <section aria-label="Inventory tasks" className="mt-4 grid gap-4 md:grid-cols-3">
      {[[ClipboardCheck,'Pending Stock Requests',data.pending_stock_approvals,'Awaiting Supervisor review','/inventory/verifications','View requests'],[TriangleAlert,'Low Stock',data.low_stock_products,'Physical stock at or below the reorder level','/inventory/low-stock','View low stock'],[Package,'Products',data.inventory_records,'All products in your assigned store','/inventory/products','View products']].map(([Icon,title,count,description,to,action])=><article key={title} className="rounded-xl border border-gray-200 bg-white p-5"><div className="flex items-center gap-2 text-gray-500"><Icon size={18} aria-hidden="true" /><h2 className="text-sm font-semibold text-gray-700">{title}</h2></div><p className="my-3 text-3xl font-bold text-green-800">{count}</p><p className="min-h-10 text-sm text-gray-600">{description}</p><Link to={to} className="mt-4 inline-flex min-h-10 items-center rounded-lg border border-green-700 px-3 py-2 text-sm font-semibold text-green-800">{action}</Link></article>)}
      </section>
      <section className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-gray-200 bg-white p-5"><div><h2 className="font-semibold">Need to correct a batch count?</h2><p className="mt-1 text-sm text-gray-600">Find the approved batch and submit its actual remaining count.</p></div><Link to="/inventory/stock-update" className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold">Submit Stock Update</Link></section>
      <dl className="mt-5 grid gap-4 rounded-xl border border-gray-200 bg-white p-5 text-sm sm:grid-cols-3">{[['Physical units',data.physical_units],['Reserved units',data.reserved_units],['Available units',data.available_units]].map(([label,value])=><div key={label}><dt className="text-gray-500">{label}</dt><dd className="mt-1 font-semibold tabular-nums">{value}</dd></div>)}</dl>
    </>}
  </InventoryLayout>;
}

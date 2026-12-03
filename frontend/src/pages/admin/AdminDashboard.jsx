import useDashboardSummary from '../../hooks/useDashboardSummary';
import DashboardLoadState from '../../components/DashboardLoadState';
import InventoryPageHeader from '../../components/inventory/shared/InventoryPageHeader';
import { formatCentavos } from '../../services/money';
import { Building2, CircleDollarSign, CreditCard, Users } from 'lucide-react';

const roleTypes = [
  { slug: 'admin', label: 'Admin', color: '#15803d' },
  { slug: 'supervisor', label: 'Supervisor', color: '#0f766e' },
  { slug: 'inventory_worker', label: 'Inventory Worker', color: '#65a30d' },
  { slug: 'shopper', label: 'Shopper', color: '#84cc16' },
];

export default function AdminDashboard() {
  const summary = useDashboardSummary('admin');
  const data = summary.data;
  const amount = key => {
    const cents = number(data?.[key]);
    return cents === null ? 'Not available' : formatCentavos(cents);
  };
  const roles = roleTypes.map(role => ({
    ...role,
    count: number(data?.roles?.find(item => item.slug === role.slug)?.user_count),
  }));
  const validRoles = roles.every(role => role.count !== null);
  const roleTotal = validRoles ? roles.reduce((total, role) => total + role.count, 0) : 0;
  const roleGradient = roleTotal > 0
    ? `conic-gradient(${roles.reduce((segments, role) => {
      const start = segments.total;
      const end = start + role.count / roleTotal * 360;
      segments.parts.push(`${role.color} ${start}deg ${end}deg`);
      segments.total = end;
      return segments;
    }, { total: 0, parts: [] }).parts.join(', ')})`
    : '#e5e7eb';

  return (
    <div className="mx-auto max-w-7xl">
      <InventoryPageHeader title="Admin Dashboard" description="A quick overview of stores, accounts, subscriptions and incentive funding." />
      <DashboardLoadState summary={summary} />
      {data && <>
        <section aria-label="Platform statistics" className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard icon={Building2} label="Registered Stores" value={count(data.registered_stores)} detail={`${count(data.active_stores)} active`} />
          <StatCard icon={Users} label="Total Users" value={count(data.total_users)} />
          <SubscriptionCard data={data} />
          <StatCard icon={CircleDollarSign} label="Total Incentive Funding" value={amount('incentive_total_funding_centavos')} />
        </section>

        <section className="mt-5 grid gap-4 lg:grid-cols-2">
          <article className="rounded-xl border border-gray-200 bg-white p-5">
            <h2 className="text-base font-semibold text-gray-900">Users by role</h2>
            {validRoles ? <div className="mt-4 flex flex-wrap items-center gap-6">
              <div role="img" aria-label={`User account distribution: ${roles.map(role => `${role.label} ${role.count}`).join(', ')}`}
                className="relative h-40 w-40 shrink-0 rounded-full"
                style={{ background: roleGradient }}>
                <div className="absolute inset-[25%] flex items-center justify-center rounded-full bg-white text-center">
                  <div><p className="text-2xl font-bold text-gray-900 tabular-nums">{roleTotal.toLocaleString('en-PH')}</p><p className="text-xs text-gray-500">users</p></div>
                </div>
              </div>
              <ul className="min-w-52 flex-1 space-y-3">
                {roles.map(role => <li key={role.slug} className="flex items-center justify-between gap-4 text-sm">
                  <span className="flex items-center gap-2 text-gray-700"><span aria-hidden="true" className="h-3 w-3 rounded-full" style={{ backgroundColor: role.color }} />{role.label}</span>
                  <span className="font-semibold tabular-nums text-gray-900">{role.count.toLocaleString('en-PH')}</span>
                </li>)}
              </ul>
            </div> : <p role="alert" className="mt-4 text-sm text-red-700">User distribution is unavailable.</p>}
          </article>

          <article className="rounded-xl border border-gray-200 bg-white p-5">
            <h2 className="text-base font-semibold text-gray-900">Financial summary</h2>
            <dl className="mt-3 divide-y divide-gray-100">
              <FinancialRow label="Verified subscription receipts" value={amount('subscription_revenue_centavos')} />
              <FinancialRow label="Allocated incentive funds" value={combinedAmount(data, ['incentive_reserved_centavos', 'incentive_disbursed_centavos'])} />
              <FinancialRow label="Available incentive funds" value={amount('incentive_available_centavos')} />
              <FinancialRow label="Reserved funds" value={amount('incentive_reserved_centavos')} />
              <FinancialRow label="Recorded disbursements" value={amount('incentive_disbursed_centavos')} />
            </dl>
            <p className="mt-3 text-xs text-gray-500">Subscription receipts are separate from supermarket sales. Worker earnings may exceed the funds reserved for settlement.</p>
          </article>
        </section>
      </>}
    </div>
  );
}

function StatCard({ icon: Icon, label, value, detail }) {
  return (
    <article className="min-h-36 rounded-xl border border-gray-200 bg-white p-5">
      <div className="flex items-center gap-2 text-gray-500"><Icon size={18} aria-hidden="true" /><h2 className="text-sm font-semibold">{label}</h2></div>
      <p className="mt-4 text-3xl font-bold tabular-nums text-green-800">{value}</p>
      {detail && <p className="mt-1 text-sm text-gray-600">{detail}</p>}
    </article>
  );
}

function SubscriptionCard({ data }) {
  return <article className="min-h-36 rounded-xl border border-gray-200 bg-white p-5">
    <div className="flex items-center gap-2 text-gray-500"><CreditCard size={18} aria-hidden="true" /><h2 className="text-sm font-semibold">Subscriptions</h2></div>
    <dl className="mt-4 grid grid-cols-3 gap-2">
      {[['Paid', data.paid_subscriptions], ['Pending', data.pending_subscriptions], ['Overdue', data.overdue_subscriptions]].map(([label, value]) => <div key={label}>
        <dt className="text-xs text-gray-500">{label}</dt><dd className="mt-1 text-2xl font-bold tabular-nums text-green-800">{count(value)}</dd>
      </div>)}
    </dl>
  </article>;
}

function FinancialRow({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5 text-sm"><dt className="text-gray-600">{label}</dt><dd className="font-semibold tabular-nums text-gray-900">{value}</dd></div>
  );
}

function number(value) {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function count(value) {
  const parsed = number(value);
  return parsed === null ? 'Not available' : parsed.toLocaleString('en-PH');
}

function combinedAmount(data, keys) {
  const values = keys.map(key => number(data[key]));
  if (values.some(value => value === null)) return 'Not available';
  const total = values.reduce((sum, value) => sum + value, 0);
  return number(total) === null ? 'Not available' : formatCentavos(total);
}

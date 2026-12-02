import { useState } from 'react';
import CashierRoster from '../../components/personnel/CashierRoster';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, RefreshCw } from 'lucide-react';
import StaffActionDialog from '../../components/admin/StaffActionDialog';
import useAdminStaff from '../../hooks/useAdminStaff';
import { approveAdminStaff, assignAdminStaffStore, createAdminStaff } from '../../services/api';

const roleLabels = { inventory_worker: 'Inventory Worker', supervisor: 'Supervisor' };
const field = 'rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-100';

export default function StaffManagement() {
  const [params, setParams] = useSearchParams();
  const cashiersOpen = params.get('cashiers') === '1';
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('all');
  const [approval, setApproval] = useState('all');
  const [page, setPage] = useState(1);
  const { staff, stores, summary, pagination, loading, error, errorStatus, reload } = useAdminStaff({ q: search, role, approval, page });
  const [action, setAction] = useState(null);
  const [success, setSuccess] = useState('');

  function selectTab(showCashiers) {
    const next = new URLSearchParams(params);
    if (showCashiers) next.set('cashiers', '1');
    else next.delete('cashiers');
    setParams(next);
    setSuccess('');
  }

  function openAction(mode, person) {
    setSuccess('');
    setAction({ mode, staff: person });
  }

  async function saveStaff(details) {
    const result = action.mode === 'create'
      ? await createAdminStaff(details)
      : action.mode === 'approve'
        ? await approveAdminStaff(action.staff.id)
        : await assignAdminStaffStore(action.staff.id, details.store_id);
    setSuccess(result.message || 'Staff changes saved.');
    setAction(null);
    reload();
  }

  return <div className="mx-auto max-w-7xl space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Staff Management</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">Manage staff login accounts separately from cashier personnel. Only approved Supervisors and Inventory Workers receive store assignments.</p>
      </div>
      <div className="flex flex-wrap gap-3 text-sm"><Link to="/admin/accounts" className="text-green-800 underline">User Accounts</Link><Link to="/admin/roles" className="text-green-800 underline">Role Management</Link></div>
    </header>

    <div role="tablist" aria-label="Staff management sections" className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
      <button id="staff-accounts-tab" type="button" role="tab" aria-selected={!cashiersOpen} aria-controls="staff-accounts-panel" onClick={() => selectTab(false)} className={`rounded-lg px-4 py-2.5 text-sm font-semibold ${!cashiersOpen ? 'bg-green-700 text-white' : 'border border-slate-300 bg-white'}`}>Staff Accounts</button>
      <button id="cashiers-tab" type="button" role="tab" aria-selected={cashiersOpen} aria-controls="cashiers-panel" onClick={() => selectTab(true)} className={`rounded-lg px-4 py-2.5 text-sm font-semibold ${cashiersOpen ? 'bg-green-700 text-white' : 'border border-slate-300 bg-white'}`}>Cashiers</button>
    </div>

    {cashiersOpen ? <section id="cashiers-panel" role="tabpanel" aria-labelledby="cashiers-tab"><CashierRoster key="admin-cashiers" role="admin" showAddButton /></section> : <section id="staff-accounts-panel" role="tabpanel" aria-labelledby="staff-accounts-tab" className="space-y-5">
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" disabled={loading || Boolean(action)} onClick={() => { setSuccess(''); reload(); }} className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium disabled:opacity-50"><RefreshCw size={16} /> Refresh</button>
        <button type="button" disabled={loading || Boolean(error) || Boolean(action)} onClick={() => openAction('create')} className="flex items-center gap-2 rounded-lg bg-green-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><Plus size={16} /> Create Staff Account</button>
      </div>
      {success && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}
      {loading && <p role="status">Loading staff accounts and store assignments...</p>}
      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"><p>{error}</p>{errorStatus === 401 ? <Link to="/login" className="mt-2 inline-block underline">Sign in again</Link> : <button type="button" onClick={reload} className="mt-2 font-semibold underline">Retry</button>}</div>}
      {!loading && !error && <>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[['Staff accounts', summary.total], ['Supervisors', summary.supervisors], ['Inventory Workers', summary.inventory_workers], ['Pending approval', summary.pending]].map(([label, count]) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold text-slate-800">{count}</p></div>)}
        </div>
        {stores.length === 0 && <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">There are no active stores available for assignment. Accounts can still be created and approved.</p>}
        <section aria-label="Staff account records" className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="grid gap-3 border-b border-slate-100 p-4 lg:grid-cols-[minmax(220px,1fr)_180px_180px_auto]">
            <label className="text-sm">Search name, email, ID or store<input type="search" maxLength="80" aria-label="Search staff" placeholder="Search name, email, ID or store" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} className={'mt-1 w-full '+field} /></label>
            <label className="text-sm">Login role<select aria-label="Filter staff role" value={role} onChange={event => { setRole(event.target.value); setPage(1); }} className={'mt-1 w-full '+field}><option value="all">All staff roles</option><option value="supervisor">Supervisor</option><option value="inventory_worker">Inventory Worker</option></select></label>
            <label className="text-sm">Approval<select aria-label="Filter staff approval" value={approval} onChange={event => { setApproval(event.target.value); setPage(1); }} className={'mt-1 w-full '+field}><option value="all">All approvals</option><option value="approved">Approved</option><option value="pending">Pending approval</option></select></label>
            <button type="button" onClick={() => { setSearch(''); setRole('all'); setApproval('all'); setPage(1); }} className="self-end rounded-lg border border-slate-300 px-4 py-2.5 text-sm">Clear filters</button>
          </div>
          <p className="px-4 pt-4 text-xs text-slate-500">{pagination.total} matching staff accounts · Page {pagination.current_page} of {pagination.last_page}</p>
          <div className="overflow-x-auto p-4 pt-2">
            <table className="w-full min-w-[850px] text-left text-sm">
              <caption className="sr-only">Staff accounts, Admin approval, current store assignments and available actions</caption>
              <thead><tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500"><th scope="col" className="py-3 pr-4">Staff account</th><th scope="col" className="py-3 pr-4">Role</th><th scope="col" className="py-3 pr-4">Admin approval</th><th scope="col" className="py-3 pr-4">Current store</th><th scope="col" className="py-3 text-right">Actions</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {staff.map(person => {
                  const store = person.assignment?.store;
                  const name = [person.first_name, person.last_name].filter(Boolean).join(' ') || 'Staff account';
                  return <tr key={person.id} className="align-top hover:bg-slate-50/70">
                    <td className="max-w-72 break-words py-4 pr-4"><p className="font-semibold text-slate-800">{name} <span className="text-xs font-normal text-slate-400">#{person.id}</span></p><p className="mt-1 break-all text-xs text-slate-500">{person.email}</p></td>
                    <td className="py-4 pr-4 text-slate-600">{roleLabels[person.role] || person.role}</td>
                    <td className="py-4 pr-4"><span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${person.approved ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{person.approved ? 'Approved' : 'Pending approval'}</span></td>
                    <td className="max-w-72 break-words py-4 pr-4">{store ? <><p className="font-medium">{store.store_name} <span className="text-xs text-slate-400">#{store.store_id}</span></p><p className="mt-1 text-xs text-slate-500">{store.address}</p>{store.status === 'inactive' && <p className="mt-1 text-xs font-medium text-amber-800">Inactive store — staff access unavailable</p>}</> : <span className="text-slate-400">Unassigned</span>}</td>
                    <td className="py-4 text-right"><div className="flex justify-end gap-2">{!person.approved && <button type="button" onClick={() => openAction('approve', person)} aria-label={`Approve account for ${person.email}`} className="rounded-lg bg-green-700 px-3 py-2 text-xs font-semibold text-white">Approve account</button>}<button type="button" onClick={() => openAction('assign', person)} disabled={!person.approved || stores.length === 0} title={!person.approved ? 'Approve this staff account first' : stores.length === 0 ? 'No active stores available' : undefined} aria-label={`${store ? 'Transfer store' : 'Assign store'} for ${person.email}`} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-40">{store ? 'Transfer store' : 'Assign store'}</button></div></td>
                  </tr>;
                })}
                {staff.length === 0 && <tr><td colSpan={5} className="py-12 text-center text-slate-500">{summary.total === 0 ? 'No staff accounts yet. Create the first Inventory Worker or Supervisor account.' : 'No staff accounts match these filters.'}</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm"><p>Showing {staff.length} of {pagination.total} matching staff</p><div className="flex items-center gap-3"><button type="button" disabled={page <= 1} onClick={() => setPage(value => value - 1)} className="rounded-lg border border-slate-300 px-3 py-2 disabled:opacity-50">Previous</button><span>Page {pagination.current_page} / {pagination.last_page}</span><button type="button" disabled={page >= pagination.last_page} onClick={() => setPage(value => value + 1)} className="rounded-lg border border-slate-300 px-3 py-2 disabled:opacity-50">Next</button></div></div>
        </section>
      </>}
      {action && <StaffActionDialog action={action} stores={stores} onClose={() => setAction(null)} onSave={saveStaff} />}
    </section>}
  </div>;
}

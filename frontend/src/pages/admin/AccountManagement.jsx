import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getAdminAccounts, updateAccountStatus } from '../../services/api';

const field = 'rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm focus:border-green-700 focus:outline-none focus:ring-2 focus:ring-green-100';

export default function AccountManagement() {
  const [version, setVersion] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [role, setRole] = useState('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const busy = useRef(false);
  const requestKey = JSON.stringify([search, status, role, page, version]);
  const [result, setResult] = useState({ key: '', accounts: [], pagination: null, actorId: null, error: '' });
  const state = { ...result, loading: result.key !== requestKey, error: result.key === requestKey ? result.error : '' };

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    getAdminAccounts({ q: search, status, role, page, signal: controller.signal }).then(result => {
      if (active) setResult({ key: requestKey, accounts: result.accounts, pagination: result.pagination, actorId: result.actor_id, error: '' });
    }).catch(error => {
      if (active && error.name !== 'AbortError') setResult({ key: requestKey, accounts: [], pagination: null, actorId: null, error: error.message });
    });
    return () => { active = false; controller.abort(); };
  }, [search, status, role, page, version, requestKey]);

  function refresh() {
    setVersion(value => value + 1);
  }

  function changeFilter(setter, value) {
    setter(value);
    setPage(1);
    setSelected(null);
    setReason('');
    setNotice('');
  }

  async function save(event) {
    event.preventDefault();
    if (busy.current || !selected) return;
    busy.current = true;
    setPending(true);
    setNotice('');
    try {
      const nextStatus = selected.account_status === 'active' ? 'inactive' : 'active';
      const result = await updateAccountStatus(selected.id, nextStatus, reason.trim());
      setNotice(result.message);
      setSelected(null);
      setReason('');
      refresh();
    } catch (error) {
      setNotice(Object.values(error.errors ?? {}).flat().join(' ') || error.message);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const pagination = state.pagination;
  return <div className="space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">User Accounts</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">Activation controls sign-in and authenticated access. Store status, staff approval, store placement, and COP restrictions are managed separately.</p>
      </div>
      <div className="flex flex-wrap gap-3 text-sm">
        <Link to="/admin/roles" className="text-green-800 underline">Role Management</Link>
        <Link to="/admin/staff" className="text-green-800 underline">Staff Management</Link>
      </div>
    </header>

    <section aria-label="Account filters" className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-[minmax(240px,1fr)_180px_200px_auto_auto]">
      <label className="text-sm">Search name, email or role
        <input type="search" maxLength="80" aria-label="Search accounts" placeholder="Search name, email or role" value={search} onChange={event => changeFilter(setSearch, event.target.value)} className={'mt-1 w-full '+field} />
      </label>
      <label className="text-sm">Login role
        <select aria-label="Filter account role" value={role} onChange={event => changeFilter(setRole, event.target.value)} className={'mt-1 w-full '+field}>
          <option value="all">All roles</option><option value="admin">Admin</option><option value="supervisor">Supervisor</option><option value="inventory_worker">Inventory Worker</option><option value="shopper">Shopper</option>
        </select>
      </label>
      <label className="text-sm">Account status
        <select aria-label="Filter account status" value={status} onChange={event => changeFilter(setStatus, event.target.value)} className={'mt-1 w-full '+field}>
          <option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
        </select>
      </label>
      <button type="button" onClick={() => { setSearch(''); setRole('all'); setStatus('all'); setPage(1); setSelected(null); }} className="self-end rounded-lg border border-slate-300 px-4 py-2.5 text-sm">Clear filters</button>
      <button type="button" onClick={refresh} disabled={state.loading} className="self-end rounded-lg border border-green-700 px-4 py-2.5 text-sm font-medium text-green-800 disabled:opacity-50">Refresh</button>
    </section>

    {state.loading && <p role="status">Loading accounts...</p>}
    {state.error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{state.error} <button type="button" onClick={refresh} className="font-semibold underline">Retry</button></p>}
    {notice && <p role="status" className="rounded-lg border border-slate-200 bg-white p-3 text-sm">{notice}</p>}

    {selected && <form onSubmit={save} className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm">
      <h2 className="font-semibold">{selected.account_status === 'active' ? 'Deactivate' : 'Activate'} {selected.email}</h2>
      <p className="mt-2">Deactivation prevents this account from signing in and signs it out of active sessions.</p>
      <label className="mt-3 block">Reason<textarea required maxLength="500" value={reason} onChange={event => setReason(event.target.value)} disabled={pending} className="mt-1 w-full rounded-lg border border-gray-300 p-2.5" /></label>
      <div className="mt-3 flex flex-wrap gap-3">
        <button disabled={pending || !reason.trim()} className="rounded-lg bg-green-700 px-4 py-2 text-white disabled:opacity-50">Confirm account status</button>
        <button type="button" disabled={pending} onClick={() => setSelected(null)} className="rounded-lg border border-gray-300 px-4 py-2">Cancel</button>
      </div>
    </form>}

    {!state.loading && !state.error && <section aria-label="User account records" className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <p className="border-b border-slate-100 px-4 py-3 text-xs text-slate-600">{pagination?.total ?? 0} matching accounts · Page {pagination?.current_page ?? 1} of {pagination?.last_page ?? 1}</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-left text-sm">
          <caption className="sr-only">Login accounts, role, current activation status, account details and authorized activation controls</caption>
          <thead><tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500"><th scope="col" className="p-3">Account</th><th scope="col" className="p-3">Login role</th><th scope="col" className="p-3">Status</th><th scope="col" className="p-3">Details</th><th scope="col" className="p-3 text-right">Action</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {state.accounts.map(account => {
              const name = [account.first_name, account.last_name].filter(Boolean).join(' ') || 'Name not provided';
              const ownAccount = Number(account.id) === Number(state.actorId);
              return <tr key={account.id} className="align-top hover:bg-slate-50/70">
                <td className="max-w-72 break-words p-3"><p className="font-semibold">{name}</p><p className="mt-1 break-all text-xs text-slate-600">{account.email}</p><p className="mt-1 text-xs text-slate-400">Account #{account.id}</p></td>
                <td className="p-3">{account.role}</td>
                <td className="p-3"><span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${account.account_status === 'active' ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>{account.account_status}</span></td>
                <td className="p-3"><details><summary className="cursor-pointer text-green-800 underline">View details</summary><dl className="mt-2 space-y-1 text-xs"><div><dt className="inline font-semibold">Name: </dt><dd className="inline break-words">{name}</dd></div><div><dt className="inline font-semibold">Phone: </dt><dd className="inline">{account.phone_number || 'Not provided'}</dd></div><div><dt className="inline font-semibold">Registered: </dt><dd className="inline">{account.created_at ? new Date(account.created_at).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila' }) : 'Not recorded'}</dd></div></dl></details></td>
                <td className="p-3 text-right"><button type="button" disabled={pending || ownAccount} title={ownAccount ? 'Your administrator account cannot be deactivated here.' : undefined} onClick={() => { setSelected(account); setReason(''); setNotice(''); }} className="rounded-lg border border-green-700 px-3 py-2 text-xs font-semibold text-green-800 disabled:cursor-not-allowed disabled:opacity-40">{account.account_status === 'active' ? 'Deactivate' : 'Activate'}</button></td>
              </tr>;
            })}
            {state.accounts.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-slate-500">{search || role !== 'all' || status !== 'all' ? 'No accounts match these filters.' : 'No user accounts are registered.'}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm">
        <p>Showing {state.accounts.length} of {pagination?.total ?? 0} accounts</p>
        <div className="flex items-center gap-3"><button type="button" disabled={!pagination || page <= 1} onClick={() => setPage(value => value - 1)} className="rounded-lg border border-slate-300 px-3 py-2 disabled:opacity-50">Previous</button><span>Page {pagination?.current_page ?? 1} / {pagination?.last_page ?? 1}</span><button type="button" disabled={!pagination || page >= pagination.last_page} onClick={() => setPage(value => value + 1)} className="rounded-lg border border-slate-300 px-3 py-2 disabled:opacity-50">Next</button></div>
      </div>
    </section>}
  </div>;
}

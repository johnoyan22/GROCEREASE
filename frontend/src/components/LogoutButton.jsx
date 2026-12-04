import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { logout } from '../services/api';
import { clearDevicePush, pushDevice } from '../services/shopper-push';

export default function LogoutButton({ className, children, loginPath = '/login' }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const trigger = useRef(null);
  const dialog = useRef(null);
  const id = useId();
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const element = dialog.current;
    element.showModal();
    return () => { element.close(); trigger.current?.focus({ preventScroll: true }); };
  }, [open]);

  async function confirm() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError('');
    try {
      await logout(pushDevice());
      void clearDevicePush();
      try {
        for (const key of Object.keys(sessionStorage)) {
          if (key.startsWith('grocerease-')) sessionStorage.removeItem(key);
        }
      } catch { /* Server logout is complete when browser storage is unavailable. */ }
      window.dispatchEvent(new Event('grocerease-auth-changed'));
      navigate(loginPath, { replace: true });
    } catch (failure) {
      setError(failure.message || 'Could not log out. Try again.');
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return <>
    <button ref={trigger} type="button" className={className} onClick={() => { setError(''); setOpen(true); }}>{children}</button>
    {open && <dialog ref={dialog} aria-labelledby={id} onCancel={event => { event.preventDefault(); event.stopPropagation(); if (!busy.current) setOpen(false); }} className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-gray-200 bg-white p-5 shadow-xl backdrop:bg-black/40">
      <h2 id={id} className="text-lg font-semibold">Are you sure you want to log out?</h2>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-3">
        <button type="button" autoFocus disabled={pending} onClick={() => setOpen(false)} className="min-h-11 rounded-lg border border-gray-300 px-4 text-sm hover:bg-gray-100 focus-visible:outline-2 disabled:opacity-50">Cancel</button>
        <button type="button" disabled={pending} onClick={confirm} className="min-h-11 rounded-lg bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800 focus-visible:outline-2 disabled:opacity-50">{pending ? 'Logging out…' : 'Yes, log out'}</button>
      </div>
    </dialog>}
  </>;
}

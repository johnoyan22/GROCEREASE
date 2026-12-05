import { useEffect, useId, useRef, useState } from 'react';

export default function SearchableRecordPicker({ label, selected, onSelect, load, emptyLabel = 'Choose', noResultsLabel = 'No matching options.', allowClear = false, disabled = false }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const trigger = useRef(null);
  const dialog = useRef(null);
  const list = useRef(null);
  const id = useId();
  const key = JSON.stringify([search, page, revision]);
  const records = result?.key === key ? result.data : null;
  const error = result?.key === key ? result.error : '';

  useEffect(() => {
    if (!open) return;
    const element = dialog.current;
    element.showModal();
    return () => {
      element.close();
      trigger.current?.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      load({ q: search, page, signal: controller.signal }).then(data => {
        if (!controller.signal.aborted) setResult({ key, data });
      }).catch(failure => {
        if (!controller.signal.aborted) setResult({ key, error: failure.message });
      });
    }, search ? 180 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, load, search, page, key]);

  function choose(record) {
    onSelect(record);
    setOpen(false);
  }
  function keys(event) {
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    const buttons = [...(list.current?.querySelectorAll('button:enabled') ?? [])];
    const current = buttons.indexOf(document.activeElement);
    if (!buttons.length || (current === -1 && ['Home', 'End'].includes(event.key))) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 :
      event.key === 'ArrowDown' ? (current + 1) % buttons.length : current <= 0 ? buttons.length - 1 : current - 1;
    buttons[next].focus();
  }

  return <div className="min-w-0 text-sm">
    <span id={id + '-label'} className="mb-1 block font-medium">{label}</span>
    <button ref={trigger} type="button" disabled={disabled} aria-labelledby={id + '-label ' + id + '-value'} aria-haspopup="dialog" aria-expanded={open}
      onClick={() => { setSearch(''); setPage(1); setResult(null); setOpen(true); }}
      className="flex min-h-11 w-full justify-between gap-3 rounded-lg border border-gray-300 bg-white px-3 py-2 text-left hover:border-green-700 focus-visible:outline-2 focus-visible:outline-green-700 active:bg-green-100 disabled:opacity-50">
      <span id={id + '-value'} className="min-w-0 break-words">{selected?.label || emptyLabel}</span><span aria-hidden="true">▾</span>
    </button>
    {open && <dialog ref={dialog} aria-labelledby={id + '-title'} onCancel={event => { event.preventDefault(); event.stopPropagation(); setOpen(false); }} onKeyDown={keys} className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl border border-gray-200 bg-white p-4 shadow-xl backdrop:bg-black/40">
      <div className="flex items-center justify-between gap-3"><h2 id={id + '-title'} className="font-semibold">{label}</h2><button type="button" onClick={() => setOpen(false)} className="min-h-11 rounded-lg border border-gray-300 px-3 hover:bg-gray-100 focus-visible:outline-2 active:bg-gray-200">Close</button></div>
      <label className="mt-3 block">Search<input autoFocus type="search" maxLength={80} value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} className="mt-1 min-h-11 w-full rounded-lg border border-gray-300 px-3 focus-visible:outline-2 focus-visible:outline-green-700" /></label>
      {!records && !error && <p role="status" className="mt-3">Loading options…</p>}
      {error && <p role="alert" className="mt-3 text-red-700">{error} <button type="button" className="underline" onClick={() => setRevision(n => n + 1)}>Retry</button></p>}
      <ul ref={list} className="mt-2 max-h-56 overflow-y-auto overscroll-contain">
        {allowClear && <li><button type="button" onClick={() => choose(null)} className="min-h-11 w-full rounded-lg px-3 text-left hover:bg-gray-100 focus-visible:outline-2">{emptyLabel}</button></li>}
        {records?.data.map(record => <li key={record.id}><button type="button" disabled={record.disabled} aria-pressed={String(selected?.id) === String(record.id)} className="min-h-11 w-full break-words rounded-lg px-3 py-2 text-left hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-green-700 active:bg-green-100 aria-pressed:bg-green-100 disabled:opacity-50" onClick={() => choose(record)}>{record.label}</button></li>)}
      </ul>
      {records?.data.length === 0 && <p role="status" className="mt-2 text-gray-600">{noResultsLabel}</p>}
      {records?.last_page > 1 && <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs"><button type="button" disabled={page === 1} onClick={() => setPage(page - 1)} className="min-h-11 rounded px-2 underline disabled:opacity-50">Previous</button><span>Page {page} of {records.last_page}</span><button type="button" disabled={page >= records.last_page} onClick={() => setPage(page + 1)} className="min-h-11 rounded px-2 underline disabled:opacity-50">Next</button></div>}
    </dialog>}
  </div>;
}

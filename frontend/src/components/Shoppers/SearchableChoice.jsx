import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';

export default function SearchableChoice({ label, value, options, onChange }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const container = useRef(null), trigger = useRef(null), input = useRef(null), list = useRef(null), popup = useRef(null);
  const id = useId();
  const matches = ['', ...options].filter(v => (v || 'All categories').toLowerCase().includes(q.trim().toLowerCase()));
  const last = Math.max(1, Math.ceil(matches.length / 20));
  const current = Math.min(page, last);
  const rows = matches.slice((current - 1) * 20, current * 20);

  useLayoutEffect(() => {
    if (!open) return;
    const position = () => {
      const panel = popup.current, anchor = trigger.current?.getBoundingClientRect();
      if (!panel || !anchor) return;
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop ?? 0;
      const bottom = top + (viewport?.height ?? window.innerHeight);
      const navigation = document.querySelector('nav[aria-label="Shopper quick navigation"]')?.getBoundingClientRect();
      const usableBottom = navigation?.height ? Math.min(bottom, navigation.top) : bottom;
      const below = Math.max(0, usableBottom - anchor.bottom - 12);
      const above = Math.max(0, anchor.top - top - 12);
      const upwards = below < Math.min(panel.scrollHeight, 240) && above > below;
      panel.style.top = upwards ? 'auto' : '100%';
      panel.style.bottom = upwards ? '100%' : 'auto';
      panel.style.marginTop = upwards ? '0' : '8px';
      panel.style.marginBottom = upwards ? '8px' : '0';
      panel.style.maxHeight = Math.min(384, upwards ? above : below) + 'px';
    };
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    window.visualViewport?.addEventListener('resize', position);
    window.visualViewport?.addEventListener('scroll', position);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      window.visualViewport?.removeEventListener('resize', position);
      window.visualViewport?.removeEventListener('scroll', position);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    input.current?.focus({ preventScroll: true });
    const dismissOutside = event => {
      if (!container.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('focusin', dismissOutside);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('focusin', dismissOutside);
    };
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function toggle() {
    if (open) close();
    else { setQ(''); setPage(1); setOpen(true); }
  }

  function keys(event) {
    if (event.key === 'Escape' && open) {
      event.preventDefault(); event.stopPropagation(); close(); return;
    }
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault(); toggle();
      }
      return;
    }
    const buttons = [...(list.current?.querySelectorAll('button') ?? [])];
    const index = buttons.indexOf(document.activeElement);
    if (!buttons.length) return;
    const fromSearch = document.activeElement === input.current;
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) &&
      (index >= 0 || (fromSearch && ['ArrowDown', 'ArrowUp'].includes(event.key)))) {
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
        : event.key === 'ArrowDown' ? (index + 1) % buttons.length
          : index < 0 ? buttons.length - 1 : (index - 1 + buttons.length) % buttons.length;
      buttons[next].focus();
    }
  }

  return <div ref={container} className="relative min-w-0" onKeyDown={keys}>
    <button ref={trigger} type="button" aria-label={label} aria-expanded={open} aria-haspopup="dialog" aria-controls={open ? id : undefined}
      onClick={toggle} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg border border-gray-300 bg-white px-3 py-3 text-left text-sm hover:border-green-700">
      <span className="min-w-0 break-words">{value || 'All categories'}</span>
      <ChevronDown size={18} aria-hidden="true" className={'shrink-0 text-gray-500 transition-transform motion-reduce:transition-none ' + (open ? 'rotate-180' : '')} />
    </button>
    {open && <section ref={popup} id={id} role="dialog" aria-label={label + ' choices'}
      className="absolute inset-x-0 top-full z-30 mt-2 flex max-h-[min(24rem,60dvh)] min-h-0 flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg">
      <div className="flex shrink-0 items-center gap-1 border-b border-gray-100 p-2">
        <label htmlFor={id + '-search'} className="sr-only">Search categories</label>
        <div className="relative min-w-0 flex-1"><Search size={18} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input id={id + '-search'} ref={input} type="search" value={q} placeholder="Search categories" autoComplete="off"
            onChange={e => { setQ(e.target.value); setPage(1); }} className="min-h-11 w-full rounded-lg border border-gray-300 py-2 pl-10 pr-2 text-base" />
        </div>
        <button type="button" aria-label="Close categories" onClick={close} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100"><X size={18} aria-hidden="true" /></button>
      </div>
      <ul ref={list} className="min-h-0 overflow-y-auto overscroll-contain p-1">{rows.map(v => <li key={v}>
        <button type="button" aria-pressed={value === v} onClick={() => { onChange(v); close(); }}
          className={'flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm ' + (value === v ? 'bg-green-50 font-semibold text-green-800' : 'text-gray-700 hover:bg-gray-50')}>
          <span className="min-w-0 break-words">{v || 'All categories'}</span>{value === v && <Check size={18} aria-hidden="true" className="shrink-0" />}
        </button>
      </li>)}</ul>
      {rows.length === 0 && <p role="status" className="px-4 py-3 text-sm text-gray-600">No matching categories.</p>}
      {last > 1 && <div className="flex shrink-0 items-center justify-between gap-2 border-t border-gray-100 px-2 py-1 text-xs text-gray-600">
        <span>{matches.length} results · {current}/{last}</span>
        <div className="flex gap-1"><button type="button" aria-label="Previous categories" disabled={current === 1} onClick={() => setPage(current - 1)} className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-gray-100 disabled:opacity-30"><ChevronLeft size={18} aria-hidden="true" /></button>
          <button type="button" aria-label="Next categories" disabled={current === last} onClick={() => setPage(current + 1)} className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-gray-100 disabled:opacity-30"><ChevronRight size={18} aria-hidden="true" /></button></div>
      </div>}
    </section>}
  </div>;
}

import { useEffect, useRef } from 'react';

export default function SupervisorDialog({ title, children, onClose, busy = false, wide = false }) {
  const dialog=useRef(null);
  useEffect(()=>{const element=dialog.current,previous=document.activeElement;element.showModal();return()=>{element.close();if(previous?.isConnected)previous.focus({preventScroll:true});};},[]);
  return <dialog ref={dialog} aria-label={title} onCancel={event=>{event.preventDefault();if(!busy)onClose();}} className={'fixed inset-0 m-auto max-h-[92dvh] w-[calc(100%_-_2rem)] overflow-hidden rounded-2xl border border-gray-200 bg-white p-0 text-gray-800 backdrop:bg-black/40 '+(wide?'max-w-4xl':'max-w-2xl')}>
    <div className="flex max-h-[92dvh] flex-col"><header className="flex shrink-0 items-start justify-between gap-3 border-b border-gray-200 px-5 py-4"><h2 className="min-w-0 break-words text-lg font-bold">{title}</h2><button type="button" disabled={busy} onClick={onClose} className="shrink-0 rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:opacity-50">Close</button></header><div className="min-h-0 overflow-y-auto p-4 sm:p-5">{children}</div></div>
  </dialog>;
}

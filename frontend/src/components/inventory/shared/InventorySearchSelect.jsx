import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

// Fixed/small choices stay native; dynamic lists search all options before paging.
export default function InventorySearchSelect({ label, value, options, onChange, emptyLabel = 'All products', disabled = false, required = false, emptyDisabled = false }) {
  const [open,setOpen]=useState(false), [search,setSearch]=useState(''), [page,setPage]=useState(1);
  const root=useRef(null), trigger=useRef(null), input=useRef(null), list=useRef(null), id=useId();
  const selected=options.find(option=>String(option.value)===String(value));
  const rows=[...(!emptyDisabled?[{value:'',label:emptyLabel}]:[]),...options].filter(option=>option.label.toLowerCase().includes(search.trim().toLowerCase()));
  const last=Math.max(1,Math.ceil(rows.length/20)), current=Math.min(page,last);
  useEffect(()=>{
    if(!open)return;
    input.current?.focus({preventScroll:true});
    const outside=event=>{if(!root.current?.contains(event.target))setOpen(false);};
    document.addEventListener('pointerdown',outside);document.addEventListener('focusin',outside);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('focusin',outside);};
  },[open]);
  function close(){setOpen(false);trigger.current?.focus({preventScroll:true});}
  function keyboard(event){
    if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();close();return;}
    if(!open)return;
    const buttons=[...(list.current?.querySelectorAll('button')??[])], index=buttons.indexOf(document.activeElement);
    if(!buttons.length)return;
    if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)&&(index>=0||(['ArrowDown','ArrowUp'].includes(event.key)&&document.activeElement===input.current))){
      event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:event.key==='ArrowDown'?(index+1)%buttons.length:index<0?buttons.length-1:(index-1+buttons.length)%buttons.length;buttons[next].focus();
    }
  }
  if(options.length<=12)return <select aria-label={label} value={value} required={required} disabled={disabled} onChange={e=>onChange(e.target.value)} className="min-h-10 w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm disabled:opacity-50"><option value="" disabled={emptyDisabled}>{emptyLabel}</option>{options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select>;
  return <div ref={root} className="relative min-w-0" onKeyDown={keyboard}>
    <button ref={trigger} type="button" aria-label={label} aria-expanded={open} aria-controls={open?id:undefined} disabled={disabled} onClick={()=>{setOpen(v=>!v);setSearch('');setPage(1);}} className="flex min-h-10 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-left text-sm disabled:opacity-50"><span className="truncate">{selected?.label || emptyLabel}</span><ChevronDown size={16} aria-hidden="true" className="shrink-0" /></button>
    {open&&!disabled&&<div id={id} role="group" aria-label={label+' choices'} className="absolute inset-x-0 top-full z-30 mt-2 rounded-xl border border-gray-200 bg-white p-2 shadow-sm">
      <input ref={input} type="search" aria-label={'Search '+label.toLowerCase()} value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} placeholder="Search name or SKU" className="min-h-10 w-full min-w-0 rounded-lg border border-gray-300 px-3 py-2 text-sm" />
      <ul ref={list} className="my-1 max-h-48 overflow-y-auto overscroll-contain">{rows.slice((current-1)*20,current*20).map(option=><li key={option.value}><button type="button" aria-pressed={String(value)===String(option.value)} onClick={()=>{onChange(String(option.value));close();}} className={'flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-green-50 '+(String(value)===String(option.value)?'bg-green-50 font-semibold text-green-800':'text-gray-700')}><span className="min-w-0 break-words">{option.label}</span>{String(value)===String(option.value)&&<Check size={16} aria-hidden="true" className="shrink-0" />}</button></li>)}</ul>
      {!rows.length&&<p role="status" className="p-3 text-sm text-gray-600">No matching options.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600"><span>{rows.length} results · {current}/{last}</span><div className="flex gap-2">{last>1&&<><button type="button" aria-label={'Previous '+label.toLowerCase()+' options'} disabled={current===1} onClick={()=>setPage(current-1)} className="rounded border px-2 py-2 disabled:opacity-40">Previous</button><button type="button" aria-label={'Next '+label.toLowerCase()+' options'} disabled={current===last} onClick={()=>setPage(current+1)} className="rounded border px-2 py-2 disabled:opacity-40">Next</button></>}<button type="button" onClick={close} className="rounded border px-2 py-2">Close options</button></div></div>
    </div>}
  </div>;
}

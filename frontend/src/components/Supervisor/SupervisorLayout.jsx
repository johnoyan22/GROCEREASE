// SupervisorLayout.jsx
// Sidebar + header shell, rendered once by the router. The matched child
// route (Dashboard, Orders, etc.) renders into <Outlet />.

import { useCallback, useEffect, useRef, useState } from 'react'
import { Outlet } from 'react-router-dom'
import { SupervisorSidebar } from './SupervisorSidebar'
import { SupervisorHeader } from './SupervisorHeader'
import useStaffActivity, { useReadStaffActivity } from '../../hooks/useStaffActivity'

const activityRoutes = { inventory: 'products', orders: 'orders', 'low-stock': 'low_stock' }

function DrawerFocus({ sidebarRef, returnFocus, close }) {
  useEffect(()=>{
    const element=sidebarRef.current,previous=returnFocus.current,overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';element.querySelector('a[aria-current="page"], a, button')?.focus();
    const keyboard=event=>{if(event.target.closest?.('dialog[open]'))return;if(event.key==='Escape'){event.preventDefault();close();return;}if(event.key!=='Tab')return;
      const items=[...element.querySelectorAll('button, a[href]')].filter(item=>item.getClientRects().length);
      if(event.shiftKey&&document.activeElement===items[0]){event.preventDefault();items.at(-1)?.focus();}else if(!event.shiftKey&&document.activeElement===items.at(-1)){event.preventDefault();items[0]?.focus();}};
    document.addEventListener('keydown',keyboard);return()=>{document.removeEventListener('keydown',keyboard);document.body.style.overflow=overflow;if(previous?.isConnected)previous.focus({preventScroll:true});};
  },[sidebarRef,returnFocus,close]);
  return null
}

export function SupervisorLayout() {
  const { data } = useStaffActivity()
  useReadStaffActivity(activityRoutes)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const sidebarRef = useRef(null)
  const returnFocus = useRef(null)
  const closeSidebar = useCallback(() => setSidebarOpen(false), [])
  function toggleSidebar() {
    if (!sidebarOpen) returnFocus.current = document.activeElement
    setSidebarOpen(open => !open)
  }
  useEffect(()=>{const resize=()=>{if(window.innerWidth>=1024)setSidebarOpen(false);};window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize);},[]);

  return (
    <div className="supervisor-app flex min-h-dvh min-w-0 bg-gray-50 font-sans text-gray-800">
      <a href="#supervisor-content" className="sr-only z-50 rounded-lg bg-white p-3 text-green-800 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
      {sidebarOpen && <><button type="button" aria-label="Close navigation" className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={closeSidebar} /><DrawerFocus sidebarRef={sidebarRef} returnFocus={returnFocus} close={closeSidebar} /></>}
      <div ref={sidebarRef} role={sidebarOpen ? 'dialog' : undefined} aria-modal={sidebarOpen ? true : undefined} aria-label="Supervisor navigation" className={`${sidebarOpen ? 'block' : 'hidden'} fixed inset-y-0 left-0 z-40 lg:sticky lg:top-0 lg:block lg:h-dvh`}>
        <SupervisorSidebar unread={data?.unread} onNavigateMobile={closeSidebar} />
      </div>

      <div inert={sidebarOpen || undefined} className="flex min-w-0 flex-1 flex-col">
        <SupervisorHeader unread={data?.unread} onToggleSidebar={toggleSidebar} />
        <main id="supervisor-content" tabIndex={-1} className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 p-4 outline-none sm:p-5 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

// SupervisorLayout.jsx
// Sidebar + header shell, rendered once by the router. The matched child
// route (Dashboard, Orders, etc.) renders into <Outlet />.

import { useRef, useState } from 'react'
import useModalFocus from '../../hooks/useModalFocus'
import { Outlet } from 'react-router-dom'
import { SupervisorSidebar } from './SupervisorSidebar'
import { SupervisorHeader } from './SupervisorHeader'

function DrawerFocus({ sidebarRef, close }) {
  useModalFocus(sidebarRef, close)
  return null
}

export function SupervisorLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const sidebarRef = useRef(null)
  const unreadCount = 0 // Staff unread-message tracking is not configured.

  return (
    <div className="flex h-screen bg-slate-50 text-slate-800">
      {sidebarOpen && <><button type="button" aria-label="Close navigation" className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={() => setSidebarOpen(false)} /><DrawerFocus sidebarRef={sidebarRef} close={() => setSidebarOpen(false)} /></>}
      <div ref={sidebarRef} role={sidebarOpen ? 'dialog' : undefined} aria-modal={sidebarOpen ? true : undefined} aria-label="Supervisor navigation" className={`${sidebarOpen ? 'block' : 'hidden'} fixed inset-y-0 left-0 z-40 md:static md:block`}>
        <SupervisorSidebar hasUnreadNotifications={unreadCount > 0} onNavigateMobile={() => setSidebarOpen(false)} />
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <SupervisorHeader onToggleSidebar={() => setSidebarOpen((open) => !open)} unreadCount={unreadCount} />
        <main className="min-w-0 flex-1 overflow-y-auto p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

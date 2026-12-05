import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import Topbar from "./Topbar";
import Sidebar from "./Sidebar";
import useStaffActivity, { useReadStaffActivity } from '../../../hooks/useStaffActivity';

const activityRoutes = { products: 'products', orders: 'orders', 'low-stock': 'low_stock' };

function InventoryLayout({ children, activePage = "Dashboard" }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const { user } = useOutletContext();
  const { data } = useStaffActivity();
  useReadStaffActivity(activityRoutes);
  useEffect(()=>{
    if(!isSidebarOpen)return;
    const previous=document.activeElement, overflow=document.body.style.overflow;
    const sidebar=document.querySelector('nav[aria-label="Inventory navigation"]')?.closest('aside');
    document.body.style.overflow='hidden';sidebar?.querySelector('a[aria-current="page"], a')?.focus();
    const keyboard=event=>{
      if(event.target.closest?.('dialog[open]'))return;
      if(event.key==='Escape'){event.preventDefault();setIsSidebarOpen(false);return;}
      if(event.key!=='Tab')return;
      const controls=[...(sidebar?.querySelectorAll('button, a[href]')??[])].filter(item=>item.getClientRects().length);
      if(event.shiftKey&&document.activeElement===controls[0]){event.preventDefault();controls.at(-1)?.focus();}
      else if(!event.shiftKey&&document.activeElement===controls.at(-1)){event.preventDefault();controls[0]?.focus();}
    };
    const resize=()=>{if(window.innerWidth>=1024)setIsSidebarOpen(false);};
    document.addEventListener('keydown',keyboard);window.addEventListener('resize',resize);
    return()=>{document.removeEventListener('keydown',keyboard);window.removeEventListener('resize',resize);document.body.style.overflow=overflow;if(previous?.isConnected)previous.focus({preventScroll:true});};
  },[isSidebarOpen]);

  return (
    <div className="inventory-app flex min-h-dvh min-w-0 bg-gray-50 text-gray-800">
      <a href="#inventory-content" className="sr-only z-50 rounded-lg bg-white p-3 text-green-800 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
      <Sidebar
        activePage={activePage}
        unread={data?.unread}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
      />

      {isSidebarOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          className="fixed inset-0 z-30 bg-black/30 lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      <div inert={isSidebarOpen || undefined} className="flex min-w-0 flex-1 flex-col">
        <Topbar user={user} unread={data?.unread} onMenuClick={() => setIsSidebarOpen(true)}/>

        <main id="inventory-content" tabIndex={-1} className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 p-4 outline-none sm:p-5 lg:p-6">
          {children}
        </main>

        <footer className="flex flex-col gap-1 border-t border-gray-200 bg-white px-4 py-3 text-xs text-gray-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>© 2026 GrocerEase Grocery System. All rights reserved.</p>
        </footer>
      </div>
    </div>
  );
}

export default InventoryLayout;

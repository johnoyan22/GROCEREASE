import LogoutButton from '../LogoutButton';
import { NavLink } from 'react-router-dom';
import { ClipboardList, CreditCard, LayoutGrid, LogOut, RotateCcw, Settings, ShoppingBag, Tags, TriangleAlert, Users, ChartNoAxesCombined, X } from 'lucide-react';
import { useSupervisor } from './SupervisorContext';
import StaffUnreadBadge from '../StaffUnreadBadge';
import logo from '../../assets/images/Logo.png';

const links=[['dashboard','Dashboard',LayoutGrid],['orders','Orders',ShoppingBag,'orders'],['stock-approvals','Stock Approvals',ClipboardList],['inventory','Store Products',ClipboardList,'products'],['low-stock','Low Stock Monitoring',TriangleAlert,'low_stock'],['categories','Categories',Tags],['workers','Store Workers',Users],['worker-incentives','Worker Incentives',CreditCard],['digital-payments','Transactions',CreditCard],['return-refund','Return & Refund',RotateCcw],['sales-reports','Reports',ChartNoAxesCombined],['system-configuration','Settings',Settings]];
export function SupervisorSidebar({onNavigateMobile, unread = {}}) {
  const {supervisorPath, loginPath}=useSupervisor();
  return <aside className="flex h-dvh w-60 shrink-0 flex-col border-r border-gray-200 bg-white">
    <div className="flex items-center gap-3 border-b border-gray-100 p-4"><img src={logo} alt="GrocerEase" className="h-10 w-10 object-contain" /><div className="min-w-0 flex-1"><p className="text-base font-bold">Grocer<span className="text-green-700">Ease</span></p><p className="text-xs text-gray-500">Supervisor</p></div><button type="button" aria-label="Close navigation" onClick={onNavigateMobile} className="flex h-10 w-10 items-center justify-center rounded-lg border border-gray-200 lg:hidden"><X size={18} /></button></div>
    <nav aria-label="Supervisor pages" className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3">{links.map(([key,label,Icon,area])=><NavLink key={key} to={supervisorPath(key)} onClick={onNavigateMobile} aria-description={unread[area] ? `${unread[area]} unread updates` : undefined} className={({isActive})=>'flex min-h-10 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium '+(isActive?'bg-green-700 text-white':'text-gray-700 hover:bg-gray-100')}><Icon size={19} aria-hidden="true" className="shrink-0" /><span className="min-w-0 flex-1">{label}</span><StaffUnreadBadge count={unread[area]} /></NavLink>)}</nav>
    <div className="border-t border-gray-100 p-3"><LogoutButton loginPath={loginPath} className="flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"><LogOut size={19} aria-hidden="true" />Logout</LogoutButton></div>
  </aside>;
}

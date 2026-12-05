import { Link } from 'react-router-dom';
import { Bell, Menu, UserRound } from 'lucide-react';
import StoreSelector from './StoreSelector';
import StaffUnreadBadge from '../../StaffUnreadBadge';

export default function Topbar({ onMenuClick, user, unread = {} }) {
  const fullName = [user.profile?.first_name, user.profile?.last_name].filter(Boolean).join(' ') || 'Inventory Worker';
  const count = (unread.products || 0) + (unread.orders || 0) + (unread.low_stock || 0);
  return <header className="sticky top-0 z-20 flex min-w-0 items-center justify-between gap-3 border-b border-gray-200 bg-white px-4 py-3 sm:px-6">
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <button type="button" aria-label="Open navigation menu" onClick={onMenuClick} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-gray-200 text-gray-600 lg:hidden"><Menu size={20} aria-hidden="true" /></button>
      <StoreSelector compact />
    </div>
    <div className="flex shrink-0 items-center gap-2 sm:gap-4">
      <Link to="/inventory/notifications" aria-label="View Notifications" aria-description={count ? `${count} unread updates` : undefined} className="flex min-h-10 min-w-10 items-center justify-center gap-2 rounded-lg px-2 text-green-800 hover:bg-green-50"><Bell size={20} aria-hidden="true" /><span className="hidden text-sm font-semibold sm:inline">Notifications</span><StaffUnreadBadge count={count} /></Link>
      <Link to="/inventory/profile" aria-label={'Open your account, '+fullName+', Inventory Worker'} title={fullName} className="flex items-center gap-3 border-l border-gray-200 pl-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-green-50 text-green-800"><UserRound size={20} aria-hidden="true" /></span>
        <span className="hidden min-w-0 text-left md:block"><span className="block max-w-44 truncate text-sm font-semibold text-gray-900">{fullName}</span><span className="block text-xs text-gray-500">Inventory Worker</span></span>
      </Link>
    </div>
  </header>;
}

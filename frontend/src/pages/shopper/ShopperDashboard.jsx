import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getCurrentUser } from '../../services/api';
import useShopperCart from '../../hooks/useShopperCart';
import useDashboardSummary from '../../hooks/useDashboardSummary';
import StoreSwitchConfirmation from '../../components/Shoppers/StoreSwitchConfirmation';
import StoreLocationPicker from '../../components/location/StoreLocationPicker';
import ShopperMyCart from '../../components/Shoppers/ShopperMyCart';
import ShopperSidebar from '../../components/Shoppers/ShopperSidebar';
import ShopperHeader from '../../components/Shoppers/ShopperHeader';
import ShopperMobileNavigation, { ShopperBottomNavigation } from '../../components/Shoppers/ShopperMobileNavigation';
import ShopperMainContent from '../../components/Shoppers/ShopperMainContent';
import ShopperBrowseProducts from '../../components/Shoppers/ShopperBrowseProducts';
import ShopperAIRecommendations from '../../components/Shoppers/ShopperAIrecommendations';
import ShopperMyOrders from '../../components/Shoppers/ShopperMyOrders';
import ShopperPickupInformation from '../../components/Shoppers/ShopperPickupInformation';
import ShopperNotifications from '../../components/Shoppers/ShopperNotifications';
import ShopperMyProfile from '../../components/Shoppers/ShopperMyProfile';
import ShopperPaymentMethods from '../../components/Shoppers/ShopperPaymentMethods';
import ShopperHistory from '../../components/Shoppers/ShopperHistory';
import ShopperSettings from '../../components/Shoppers/ShopperSettings';

export default function ShopperDashboard() {
  const navigate = useNavigate();

  const [user, setUser ] = useState(null);
  const [isLoading, setIsLoading ] = useState(true);
  const [loadError, setLoadError ] = useState('');
  const [loadVersion, setLoadVersion] = useState(0);

  useEffect(() => {
    let active = true;

    getCurrentUser()
      .then((currentUser) => {
        if (!active) return;

        if (currentUser.role?.slug !== 'shopper') {
          navigate('/', { replace: true });
          return;
        }

        if (!currentUser.email_verified_at) {
          navigate('/verify-email', { replace: true });
          return;
        }

        setUser(currentUser);
      })
      .catch((error) => {
        if (!active) return;

        if (error.status === 401) {
          navigate('/login', { replace: true });
          return;
        }

        setLoadError('Could not load your account. Please try again.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [navigate, loadVersion]);

  function retryLoading() {
    setLoadError('');
    setIsLoading(true);
    setLoadVersion((version) => version + 1);
  }

  if (isLoading) return <p role="status" className="p-6 text-sm text-gray-600">Loading your account...</p>;
  if (loadError) return <div className="p-6"><p role="alert" className="text-sm text-red-600">{loadError}</p><button type="button" onClick={retryLoading} className="mt-3 rounded-lg bg-[#006e00] px-4 py-2 text-xs font-semibold text-white">Retry</button></div>;
  return user ? <ShopperWorkspace key={user.id} user={user} setUser={setUser} /> : null;
}

function ShopperWorkspace({ user, setUser }) {
  const [params,setParams] = useSearchParams();
  const tabs = ['Dashboard','Browse','Cart','AI','Orders','Pickup','Notifications','Profile','Payment','History','Settings'];
  const activeTab = tabs.includes(params.get('tab')) ? params.get('tab') : params.has('payment_order') ? 'Orders' : 'Dashboard';
  function setActiveTab(tab) { const next=new URLSearchParams(params); tab==='Dashboard'?next.delete('tab'):next.set('tab',tab); if(tab!=='Orders'){next.delete('order');next.delete('payment_order');next.delete('payment_return');} setParams(next); }
  function openOrder(id) { const next=new URLSearchParams(params);next.set('tab','Orders');next.set('order',String(id));next.delete('payment_order');setParams(next);setMenuOpen(false); }
  const [search, setSearch] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [pendingAiStore,setPendingAiStore]=useState(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const shopping = useShopperCart(user.id);
  const summary = useDashboardSummary('shopper', activeTab);
  const selectedStore = shopping.catalog.store ?? shopping.stores.find(store => store.store_id === shopping.storeId) ?? (shopping.storeId ? { store_id: shopping.storeId, store_name: 'Store #' + shopping.storeId + ' (availability unconfirmed)' } : null);
  useEffect(() => { document.scrollingElement?.scrollTo?.({ top: 0, left: 0, behavior: 'auto' }); }, [activeTab]);
  useEffect(() => { if (pendingAiStore) { const prompt=document.getElementById('store-switch-prompt');prompt?.scrollIntoView?.({block:'start'});prompt?.querySelector('button')?.focus(); } }, [pendingAiStore]);
  function requestAiStore(id, automatic = false){const current=shopping.getCurrentCart();if(shopping.locked||!Number.isSafeInteger(id)||id===current.store_id)return false;if(automatic&&(current.store_id||current.items.length))return false;if(current.items.length){setPendingAiStore(id);return false;}shopping.switchStore(id);setActiveTab('Browse');return true;}
  function confirmAiStore(){if(shopping.locked)return;shopping.switchStore(pendingAiStore);setPendingAiStore(null);setActiveTab('Browse');}
  function searchProducts(value) { setSearch(value); setActiveTab('Browse'); }
  function navigateTab(tab) { setActiveTab(tab); setMenuOpen(false); }
  return <div className="shopper-app flex min-h-dvh min-w-0 bg-gray-50 font-sans">
    <a href="#shopper-content" className="sr-only z-50 rounded-lg bg-white p-3 text-green-800 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
    <ShopperSidebar activeTab={activeTab} setActiveTab={setActiveTab} />
    {menuOpen && <ShopperMobileNavigation activeTab={activeTab} onNavigate={navigateTab} onClose={closeMenu} />}
    <div className="flex min-w-0 flex-1 flex-col">
      <ShopperHeader search={search} setSearch={setSearch} user={user} quantity={shopping.quantity} unreadCount={summary.data?.unread_notifications} onCart={() => navigateTab('Cart')} onNotifications={() => navigateTab('Notifications')} onProfile={() => navigateTab('Profile')} onSearch={searchProducts} onMenu={() => setMenuOpen(true)} menuOpen={menuOpen} />
      <div id="shopper-content" tabIndex="-1" className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 outline-none">
        {pendingAiStore && <div id="store-switch-prompt" className="mx-4 sm:mx-6"><StoreSwitchConfirmation onConfirm={confirmAiStore} onCancel={()=>setPendingAiStore(null)} /></div>}
        <div className="mx-4 mt-4 sm:mx-6">{shopping.storeNotice && <p role="status" className="mb-3 text-sm text-amber-900">{shopping.storeNotice}</p>}{shopping.storeId && shopping.catalog.error && <p role="alert" className="mb-3 text-sm text-red-700">Selected store availability could not be confirmed: {shopping.catalog.error}. Refresh products or choose another store. Your cart is kept.</p>}<StoreLocationPicker selectedStore={selectedStore} disabled={shopping.locked} canAutoSelect={!shopping.storeId && shopping.cart.items.length === 0 && !shopping.hadStorePreference && shopping.preferenceReady !== false} onSelect={(store, options) => requestAiStore(store.store_id, options?.automatic)} /></div>
        {activeTab === 'Dashboard' && <ShopperMainContent onOpenOrder={openOrder} setActiveTab={setActiveTab} shopping={shopping} summary={summary} />}
        {activeTab === 'Browse' && <ShopperBrowseProducts key={shopping.storeId ?? 'no-store'} shopping={shopping} search={search} setSearch={setSearch} onViewCart={() => setActiveTab('Cart')} />}
        {activeTab === 'Cart' && <ShopperMyCart onOrders={openOrder} shopping={shopping} userId={user.id} onContinue={() => setActiveTab('Browse')} />}
        {activeTab === 'AI' && <ShopperAIRecommendations key={shopping.storeId ?? 'no-store'} shopping={shopping} onAddToCart={shopping.addRecommendation} onSelectStore={() => setActiveTab('Browse')} onSwitchStore={requestAiStore} onViewCart={() => setActiveTab('Cart')} />}
        {activeTab === 'Orders' && <ShopperMyOrders targetOrder={params.get('order') || params.get('payment_order')} />}
        {(activeTab === 'Pickup' || activeTab === 'Pick up Information') && <ShopperPickupInformation />}
        {activeTab === 'Notifications' && <ShopperNotifications onOpenOrder={openOrder} />}
        {(activeTab === 'Profile' || activeTab === 'My Profile') && <ShopperMyProfile user={user} onProfileUpdated={setUser} />}
        {(activeTab === 'Payment' || activeTab === 'Payment Methods') && <ShopperPaymentMethods key={shopping.storeId} storeId={shopping.storeId} />}
        {activeTab === 'History' && <ShopperHistory />}
        {activeTab === 'Settings' && <ShopperSettings user={user} />}
      </div>
    </div>
    <ShopperBottomNavigation activeTab={activeTab} onNavigate={navigateTab} />
  </div>;
}

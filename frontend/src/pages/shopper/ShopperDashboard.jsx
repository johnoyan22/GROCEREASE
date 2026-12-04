import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getCurrentUser, getPublicStore } from '../../services/api';
import useShopperCart from '../../hooks/useShopperCart';
import useDashboardSummary from '../../hooks/useDashboardSummary';
import StoreSwitchConfirmation from '../../components/Shoppers/StoreSwitchConfirmation';
import StoreLocationPicker from '../../components/location/StoreLocationPicker';
import ShopperStoreIdentity from '../../components/Shoppers/ShopperStoreIdentity';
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
import ShopperHistory from '../../components/Shoppers/ShopperHistory';
import ShopperSettings from '../../components/Shoppers/ShopperSettings';
import { registerShopperWorker } from '../../services/shopper-push';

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
  useEffect(() => { registerShopperWorker().catch(() => {}); }, []);
  const [params,setParams] = useSearchParams();
  const tabs = ['Dashboard','Stores','Browse','Cart','AI','Orders','Pickup','Notifications','Profile','History','Settings'];
  const legacyPayment = ['Payment', 'Payment Methods'].includes(params.get('tab'));
  const activeTab = legacyPayment ? 'Settings' : tabs.includes(params.get('tab')) ? params.get('tab') : params.has('payment_order') ? 'Orders' : 'Dashboard';
  useEffect(() => {
    if (!legacyPayment) return;
    const next = new URLSearchParams(params);
    next.set('tab', 'Settings');
    setParams(next, { replace: true });
  }, [legacyPayment, params, setParams]);
  function setActiveTab(tab) { const next=new URLSearchParams(params); tab==='Dashboard'?next.delete('tab'):next.set('tab',tab); if(tab!=='Orders'){next.delete('order');next.delete('payment_order');next.delete('payment_return');} setParams(next); }
  function openOrder(id) { cancelSelection(); const next=new URLSearchParams(params);next.set('tab','Orders');next.set('order',String(id));next.delete('payment_order');setParams(next);setMenuOpen(false); }
  const [search, setSearch] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [pendingStore, setPendingStore] = useState(null);
  const [selectingStore, setSelectingStore] = useState(false);
  const [selectionError, setSelectionError] = useState('');
  const selectionVersion = useRef(0), selectionBusy = useRef(false), selectionLocked = useRef(true);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const shopping = useShopperCart(user.id);
  const summary = useDashboardSummary('shopper', activeTab);
  const selectedStore = shopping.catalog.store ?? shopping.stores.find(store => store.store_id === shopping.storeId) ?? (shopping.storeId ? { store_id: shopping.storeId, store_name: 'Store #' + shopping.storeId + ' (availability unconfirmed)' } : null);
  useEffect(() => { selectionLocked.current = shopping.locked || !shopping.preferenceReady; }, [shopping.locked, shopping.preferenceReady]);
  useEffect(() => () => { selectionVersion.current++; }, []);
  useEffect(() => () => { selectionVersion.current++; }, [activeTab]);
  useEffect(() => { document.scrollingElement?.scrollTo?.({ top: 0, left: 0, behavior: 'auto' }); }, [activeTab]);
  useEffect(() => { if (pendingStore) { const prompt=document.getElementById('store-switch-prompt');prompt?.scrollIntoView?.({block:'start'});prompt?.querySelector('button')?.focus(); } }, [pendingStore]);
  async function requestStore(id, automatic = false) {
    const cart = shopping.getCurrentCart();
    if (selectionLocked.current || selectionBusy.current || !Number.isSafeInteger(id) || id < 1) return false;
    if (automatic && (cart.store_id || cart.items.length || shopping.hadStorePreference)) return false;
    const token = ++selectionVersion.current;
    selectionBusy.current = token; setSelectingStore(true); setSelectionError(''); setPendingStore(null);
    try {
      const result = await getPublicStore(id);
      if (token !== selectionVersion.current || selectionLocked.current) return false;
      if (shopping.getCurrentCart() !== cart) throw new Error('Your cart changed. Choose the store again.');
      if (result.store?.store_id !== id) throw new Error('Could not verify this store. Choose it again.');
      if (id === cart.store_id) { setActiveTab('Browse'); return true; }
      if (cart.items.length) { setPendingStore({ store: result.store, cart }); return false; }
      shopping.switchStore(id); setActiveTab('Browse'); return true;
    } catch (error) {
      if (token === selectionVersion.current) setSelectionError(error.status === 404 ? 'This store is unavailable. Choose another store; your cart is kept.' : error.message);
      return false;
    } finally {
      if (selectionBusy.current === token) { selectionBusy.current = false; setSelectingStore(false); }
    }
  }
  async function confirmStore() {
    if (!pendingStore || selectionLocked.current || selectionBusy.current) return;
    const token = ++selectionVersion.current;
    selectionBusy.current = token; setSelectingStore(true); setSelectionError('');
    try {
      const result = await getPublicStore(pendingStore.store.store_id);
      if (token !== selectionVersion.current || selectionLocked.current) return;
      if (shopping.getCurrentCart() !== pendingStore.cart) throw new Error('Your cart changed. Choose the store again.');
      if (result.store?.store_id !== pendingStore.store.store_id) throw new Error('Could not verify this store. Choose it again.');
      shopping.switchStore(result.store.store_id); setPendingStore(null); setActiveTab('Browse');
    } catch (error) {
      if (token === selectionVersion.current) { setPendingStore(null); setSelectionError(error.status === 404 ? 'This store is unavailable. Your current cart is kept.' : error.message); }
    } finally {
      if (selectionBusy.current === token) { selectionBusy.current = false; setSelectingStore(false); }
    }
  }
  function keepStore() {
    setPendingStore(null);
    document.querySelector('input[aria-label="Search registered stores"], input[placeholder="Store name or address"]')?.focus();
  }
  function cancelSelection() { selectionVersion.current++; selectionBusy.current = false; setSelectingStore(false); setPendingStore(null); setSelectionError(''); }
  function searchProducts(value) { setSearch(value); navigateTab('Browse'); }
  function navigateTab(tab) { cancelSelection(); setActiveTab(tab); setMenuOpen(false); }
  return <div className="shopper-app flex min-h-dvh min-w-0 bg-gray-50 font-sans">
    <a href="#shopper-content" className="sr-only z-50 rounded-lg bg-white p-3 text-green-800 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
    <ShopperSidebar activeTab={activeTab} setActiveTab={navigateTab} />
    {menuOpen && <ShopperMobileNavigation activeTab={activeTab} onNavigate={navigateTab} onClose={closeMenu} />}
    <div className="flex min-w-0 flex-1 flex-col">
      <ShopperHeader search={search} setSearch={setSearch} user={user} quantity={shopping.quantity} unreadCount={summary.data?.unread_notifications} onCart={() => navigateTab('Cart')} onNotifications={() => navigateTab('Notifications')} onProfile={() => navigateTab('Profile')} onSearch={searchProducts} onMenu={() => setMenuOpen(true)} menuOpen={menuOpen} />
      <div id="shopper-content" tabIndex="-1" className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 outline-none">
        {pendingStore && ['Stores','AI'].includes(activeTab) && <div id="store-switch-prompt" className="mx-4 sm:mx-6"><StoreSwitchConfirmation currentStore={selectedStore} proposedStore={pendingStore.store} quantity={pendingStore.cart.items.reduce((n,i)=>n+i.quantity,0)} pending={selectingStore} onConfirm={confirmStore} onCancel={keepStore} /></div>}
        {selectingStore && <p role="status" className="mx-4 mt-4 text-sm sm:mx-6">Checking store availability...</p>}
        {selectionError && <p role="alert" className="mx-4 mt-4 text-sm text-red-700 sm:mx-6">{selectionError}</p>}
        {['Dashboard','Browse','Stores','AI','Cart'].includes(activeTab) && shopping.storeNotice && <p role="status" className="mx-4 mt-4 text-sm text-amber-900 sm:mx-6">{shopping.storeNotice}</p>}
        {(['Dashboard','Browse'].includes(activeTab) || (activeTab === 'AI' && selectedStore)) && <div className="mx-4 mt-4 sm:mx-6"><ShopperStoreIdentity store={selectedStore} onChange={() => navigateTab('Stores')} /></div>}
        {activeTab === 'Stores' && <main className="space-y-4 p-4 sm:p-6"><h1 className="text-2xl font-bold">Stores</h1>{shopping.locked && <div role={shopping.recovery.error ? 'alert' : 'status'} className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{shopping.recovery.error || 'Checking your previous checkout before changing stores...'}{shopping.recovery.error && <button type="button" onClick={() => navigateTab('Cart')} className="ml-2 font-semibold underline">Review cart</button>}</div>}<StoreLocationPicker selectedStore={selectedStore} disabled={shopping.locked || selectingStore || !shopping.preferenceReady} canAutoSelect={!shopping.storeId && shopping.cart.items.length === 0 && !shopping.hadStorePreference && shopping.preferenceReady} onSelect={(store, options) => requestStore(store.store_id, options?.automatic)} /></main>}
        {activeTab === 'Dashboard' && <ShopperMainContent onOpenOrder={openOrder} setActiveTab={navigateTab} shopping={shopping} summary={summary} />}
        {activeTab === 'Browse' && <ShopperBrowseProducts key={shopping.storeId ?? 'no-store'} shopping={shopping} search={search} setSearch={setSearch} onChooseStore={() => navigateTab('Stores')} />}
        {activeTab === 'Cart' && <ShopperMyCart preference={user.preferred_payment_method} onOrders={openOrder} shopping={shopping} userId={user.id} onContinue={() => setActiveTab('Browse')} />}
        {activeTab === 'AI' && <ShopperAIRecommendations key={shopping.storeId ?? 'no-store'} shopping={shopping} onAddToCart={shopping.addRecommendation} onSelectStore={() => navigateTab('Stores')} onSwitchStore={requestStore} onViewCart={() => setActiveTab('Cart')} />}
        {activeTab === 'Orders' && <ShopperMyOrders targetOrder={params.get('order') || params.get('payment_order')} />}
        {(activeTab === 'Pickup' || activeTab === 'Pick up Information') && <ShopperPickupInformation />}
        {activeTab === 'Notifications' && <ShopperNotifications onOpenOrder={openOrder} />}
        {(activeTab === 'Profile' || activeTab === 'My Profile') && <ShopperMyProfile user={user} onProfileUpdated={setUser} />}
        {activeTab === 'History' && <ShopperHistory />}
        {activeTab === 'Settings' && <ShopperSettings user={user} onUserUpdated={setUser} onEditProfile={() => navigateTab('Profile')} />}
      </div>
    </div>
    <ShopperBottomNavigation activeTab={activeTab} onNavigate={navigateTab} />
  </div>;
}

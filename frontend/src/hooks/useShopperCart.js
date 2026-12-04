import { useCallback, useEffect, useRef, useState } from 'react';
import useBackgroundRefresh from './useBackgroundRefresh';
import { findCheckoutAttempt, getShopperProducts, getShopperStores } from '../services/api';
import { cartFingerprint, cartSummary, changeCartQuantity, readSavedCart } from '../services/cart';
import { clearCheckoutAttempt, readCheckoutAttempt } from '../services/checkout';
import { checkAiCartItem, selectShopperStore } from '../services/habelApi';
import { PREFERRED_STORE_KEY, readPreferredStore } from '../services/storeLocation';

// Mounted once inside the account-keyed Shopper workspace. Every cart surface uses this instance.
export default function useShopperCart(userId) {
  const [cart, setCart] = useState(() => readSavedCart(sessionStorage, userId));
  const latestCart = useRef(cart);
  const selectedStore = useRef(null);
  const aiAdds = useRef(new Set());
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [stores, setStores] = useState([]);
  const [storesError, setStoresError] = useState('');
  const [storesLoading, setStoresLoading] = useState(true);
  const [catalog, setCatalog] = useState({ store: null, products: [], loading: Boolean(cart.store_id), error: '' });
  const [background, setBackground] = useState(0);
  const refreshCatalog = useCallback(() => setBackground(n => n + 1), []);
  useBackgroundRefresh(refreshCatalog);
  const [version, setVersion] = useState(0);
  const [recovery, setRecovery] = useState({ loading: true, error: '' });
  const [message, setMessage] = useState('');
  const [storeNotice, setStoreNotice] = useState('');
  const [preferenceReady, setPreferenceReady] = useState(() => readPreferredStore(sessionStorage) === null);
  const [hadStorePreference] = useState(() => readPreferredStore(sessionStorage) !== null);
  const preferenceHandled = useRef(false);
  const storeId = cart.store_id;

  const orderPlaced = useCallback(function (order, key, submittedCart) {
    // Repeated recovery callbacks cannot clear a newer cart. Persistence is outside React state updaters.
    if (cartFingerprint(latestCart.current) !== cartFingerprint(submittedCart)) return;
    const cleared = { store_id: order.store_id, items: [] };
    try {
      sessionStorage.setItem('grocerease-cart-' + userId, JSON.stringify(cleared));
      clearCheckoutAttempt(sessionStorage, userId, key);
    } catch { /* Keep the recovery key if persistence failed. */ }
    latestCart.current = cleared;
    setCart(cleared);
    window.dispatchEvent(new Event('grocerease-data-changed'));
  }, [userId]);

  useEffect(function () {
    const controller = new AbortController();
    let active = true;
    const savedCart = readSavedCart(sessionStorage, userId);
    const attempt = readCheckoutAttempt(sessionStorage, userId, savedCart);
    async function recover() {
      try {
        if (attempt) {
          try {
            const result = await findCheckoutAttempt(attempt.key, { signal: controller.signal });
            if (active) orderPlaced(result.order, attempt.key, savedCart);
          } catch (error) {
            if (error.status !== 404) throw error;
            clearCheckoutAttempt(sessionStorage, userId, attempt.key);
          }
        }
        if (active) setRecovery({ loading: false, error: '' });
      } catch (error) {
        if (active && error.name !== 'AbortError') setRecovery({ loading: false, error: 'Check the previous checkout before editing this cart: ' + error.message });
      }
    }
    recover();
    return () => { active = false; controller.abort(); };
  }, [userId, orderPlaced, version]);

  useEffect(function () {
    const controller = new AbortController();
    let active = true;
    getShopperStores({ signal: controller.signal }).then(function (result) {
      if (!Array.isArray(result.stores)) throw new Error('Unexpected store response.');
      if (active) { setStores(result.stores); setStoresError(''); setStoresLoading(false); }
    }).catch(function (error) {
      if (active && error.name !== 'AbortError') { setStoresError(error.message); setStoresLoading(false); }
    });
    return () => { active = false; controller.abort(); };
  }, [version, background]);

  useEffect(() => {
    if (preferenceHandled.current || recovery.loading || recovery.error || storesLoading || storesError) return;
    preferenceHandled.current = true;
    const preferred = readPreferredStore(sessionStorage);
    try { sessionStorage.removeItem(PREFERRED_STORE_KEY); } catch { /* No authorization is derived from browser storage. */ }
    if (latestCart.current.store_id && preferred && latestCart.current.store_id !== preferred) {
      setStoreNotice('Your account’s saved store choice and cart were kept. Use Change store to choose another supermarket.');
    } else if (!latestCart.current.store_id && preferred) {
      if (stores.some(store => store.store_id === preferred)) {
        // This ID is only a preference. The existing selected-store API revalidates it before catalog/cart access.
        latestCart.current = { store_id: preferred, items: [] };
        setCart(latestCart.current);
        setCatalog({ store: null, products: [], loading: true, error: '' });
      } else setStoreNotice('Your previously selected store is unavailable. Choose another registered supermarket.');
    }
    setPreferenceReady(true);
  }, [stores, storesLoading, storesError, recovery.loading, recovery.error]);

  useEffect(function () {
    if (!storeId) return;
    const controller = new AbortController();
    let active = true;
    const read = (selectedStore.current === storeId ? Promise.resolve() : selectShopperStore(storeId, { signal: controller.signal }).then(() => {
      if (active) selectedStore.current = storeId;
    })).then(() => getShopperProducts(storeId, { signal: controller.signal }));
    read.then(function (result) {
      if (result.store?.store_id !== storeId || !Array.isArray(result.products)) throw new Error('Unexpected store products response.');
      if (active) setCatalog({ store: result.store, products: result.products, feePolicy: result.fee_policy, loading: false, error: '' });
    }).catch(function (error) {
      if (active && error.name !== 'AbortError') setCatalog(current => ({
        ...(current.store?.store_id === storeId && ![401,403,404].includes(error.status) ? current : { store: null, products: [] }),
        loading: false, error: error.message,
      }));
    });
    return () => { active = false; controller.abort(); };
  }, [storeId, version, background]);

  useEffect(function () {
    try { sessionStorage.setItem('grocerease-cart-' + userId, JSON.stringify(cart)); }
    catch { /* The in-memory cart still works; checkout requires a persisted retry key. */ }
  }, [cart, userId]);

  const refresh = useCallback(function () {
    setStoresLoading(true); setStoresError('');
    setCatalog({ store: null, products: [], loading: Boolean(storeId), error: '' });
    setRecovery({ loading: true, error: '' });
    setVersion(current => current + 1);
  }, [storeId]);

  const locked = recovery.loading || Boolean(recovery.error);
  const getCurrentCart = useCallback(() => latestCart.current, []);
  function switchStore(nextId) {
    if (locked) return;
    latestCart.current = { store_id: nextId, items: [] };
    setCart(latestCart.current);
    setCatalog({ store: null, products: [], loading: true, error: '' });
    setMessage('');
    setStoreNotice('');
  }
  function changeQuantity(product, quantity) {
    if (locked || catalog.loading || catalog.error) return;
    try {
      latestCart.current = changeCartQuantity(latestCart.current, storeId, product, quantity);
      setCart(latestCart.current);
      setMessage('');
    } catch (error) { setMessage(error.message); }
  }
  function removeItem(itemId) {
    if (locked) return;
    latestCart.current = { ...latestCart.current, items: latestCart.current.items.filter(item => item.store_inventory_id !== itemId) };
    setCart(latestCart.current);
  }
  async function addRecommendation(recommendation, units = 1) {
    if (locked || catalog.loading || catalog.error) throw new Error('Wait for the current cart and catalog to finish loading.');
    if (recommendation.store_id !== storeId || latestCart.current.store_id !== storeId) throw new Error('This recommendation belongs to another supermarket.');
    if (!Number.isSafeInteger(units) || units < 1) throw new Error('Enter a whole quantity.');
    const id = recommendation.store_inventory_id;
    if (aiAdds.current.has(id)) throw new Error('This item is already being checked.');
    const snapshot = latestCart.current;
    const desired = (latestCart.current.items.find(item => item.store_inventory_id === id)?.quantity ?? 0) + units;
    aiAdds.current.add(id);
    try {
      const result = await checkAiCartItem(storeId, recommendation, desired);
      if (!mounted.current || latestCart.current !== snapshot) throw new Error('Your cart or supermarket changed. Review recommendations again.');
      const product = result.product;
      if (result.store_id !== storeId || product?.store_id !== storeId || product.store_inventory_id !== id) throw new Error('Unexpected store catalog response.');
      // The server returned the actual current inventory row. Reuse the cart's existing validator.
      const updated = changeCartQuantity(latestCart.current, storeId, product, desired);
      latestCart.current = updated;
      setCatalog(current => ({ ...current, products: [...current.products.filter(row => row.store_inventory_id !== id), product] }));
      setCart(updated);
      setMessage('');
      return true;
    } finally { aiAdds.current.delete(id); }
  }
  const summary = cartSummary(cart, catalog.products);
  const quantity = cart.items.reduce((total, item) => total + item.quantity, 0);
  const pricesAvailable = !catalog.loading && !catalog.error && summary.rows.every(row => row.product && !row.priceError);
  return { cart, storeId, stores, storesError, storesLoading, catalog, summary, quantity, pricesAvailable,
    message, storeNotice, preferenceReady, hadStorePreference, recovery, locked, refresh, getCurrentCart, switchStore, changeQuantity, removeItem, orderPlaced, addRecommendation };
}

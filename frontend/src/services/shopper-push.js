const deviceKey = 'grocerease-push-device';

export function pushDevice(create = false) {
  try {
    let key = localStorage.getItem(deviceKey);
    if (!key && create) {
      key = crypto.randomUUID();
      localStorage.setItem(deviceKey, key);
    }
    return key;
  } catch { return null; }
}

export async function registerShopperWorker() {
  if (!window.isSecureContext || !('serviceWorker' in navigator)) return null;
  return navigator.serviceWorker.register('/shopper-sw.js', { scope: '/shopper/' });
}

export async function clearDevicePush() {
  try {
    const registration = await navigator.serviceWorker?.getRegistration('/shopper/dashboard');
    const subscription = await registration?.pushManager?.getSubscription();
    await subscription?.unsubscribe();
    registration?.active?.postMessage({ type: 'clear-order-notifications' });
  } catch { /* The server subscription is removed independently. */ }
}

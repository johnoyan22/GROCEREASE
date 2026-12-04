import { useEffect, useState } from 'react';
import { getShopperPush, setShopperPush } from '../../services/api';
import { clearDevicePush, pushDevice, registerShopperWorker } from '../../services/shopper-push';

export default function ShopperPushSetting() {
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const supported = window.isSecureContext && 'PushManager' in window && 'Notification' in window && 'serviceWorker' in navigator;
  useEffect(() => {
    if (!supported) return;
    const controller = new AbortController();
    async function loadSetting() {
      const device = pushDevice(true);
      if (!device) throw new Error('Browser storage is unavailable. Device notifications could not be set up.');
      return getShopperPush(device, { signal: controller.signal });
    }
    loadSetting().then(data => {
      if (!controller.signal.aborted) setResult(data);
    }).catch(failure => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [supported, revision]);

  async function toggle() {
    const device = pushDevice();
    if (!device || pending) return;
    setPending(true);
    setError('');
    try {
      if (result.enabled) {
        await setShopperPush(device, null);
        await clearDevicePush();
        setResult(current => ({ ...current, enabled: false }));
      } else {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          setError('Allow notifications in your device settings to enable order alerts.');
          return;
        }
        const registration = await registerShopperWorker();
        if (!registration.active) await navigator.serviceWorker.ready;
        const prior = await registration.pushManager.getSubscription();
        await prior?.unsubscribe();
        const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: result.public_key });
        try {
          const { endpoint, keys } = subscription.toJSON();
          await setShopperPush(device, { endpoint, keys });
        } catch (failure) {
          await subscription.unsubscribe();
          throw failure;
        }
        setResult(current => ({ ...current, enabled: true }));
      }
    } catch (failure) { setError(failure.message); }
    finally { setPending(false); }
  }
  return <section className="space-y-2 rounded-xl border border-gray-300 bg-white p-4">
    <h2 className="text-sm font-bold">Order notifications on this device</h2>
    {!supported && <p className="text-sm text-gray-600">Push is unavailable in this view. On iPhone, open GrocerEase from your Home Screen.</p>}
    {supported && result && !result.public_key && <p className="text-sm text-gray-600">Push notifications are unavailable right now.</p>}
    {supported && !result && !error && <p role="status" className="text-sm">Checking notification settings…</p>}
    {result?.public_key && <button type="button" disabled={pending} onClick={toggle} className="min-h-11 rounded-lg border border-green-700 px-4 text-sm text-green-800 hover:bg-green-50 focus-visible:outline-2 disabled:opacity-50">{pending ? 'Updating…' : result.enabled ? 'Disable device notifications' : 'Enable device notifications'}</button>}
    {error && <p role="alert" className="text-sm text-red-700">{error} {!result && <button type="button" className="underline" onClick={() => { setError(''); setRevision(n => n + 1); }}>Retry</button>}</p>}
  </section>;
}

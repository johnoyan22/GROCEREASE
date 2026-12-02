import { PickupSettingsWorkspace } from '../admin/StorePickupSettings';
import SupervisorAiSettings from './SupervisorAiSettings';

export function SupervisorSystemConfiguration() {
  return <div className="max-w-5xl space-y-5">
    <div><h1 className="text-2xl font-bold">Settings</h1><p className="mt-2 text-sm text-gray-600">Manage pickup settings for your assigned store.</p></div>
    <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm"><PickupSettingsWorkspace /></div>
    <SupervisorAiSettings />
    <p className="text-sm text-gray-600">Manage reorder levels and selling prices in Store Products details.</p>
  </div>;
}

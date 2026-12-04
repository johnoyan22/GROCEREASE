import StoreLogo from '../StoreLogo';

export default function ShopperStoreIdentity({ store, onChange }) {
  return <section aria-label="Current shopping store" className="flex min-w-0 items-center gap-3 rounded-xl border border-gray-200 bg-white p-3 sm:p-4">
    <StoreLogo store={store} className="h-10 w-10" />
    <div className="min-w-0 flex-1"><p className="text-xs text-gray-500">Shopping at</p><p className="break-words text-sm font-semibold text-gray-900">{store?.store_name || 'No store selected'}</p>{store?.temporarily_closed && <p className="text-sm font-semibold text-amber-900">Temporarily closed</p>}</div>
    <button type="button" onClick={onChange} className="shrink-0 rounded-lg px-2 py-2 text-sm font-semibold text-green-800 underline underline-offset-4">{store?.store_id ? 'Change store' : 'Choose a store'}</button>
  </section>;
}

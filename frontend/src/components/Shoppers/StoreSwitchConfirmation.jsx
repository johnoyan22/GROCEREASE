export default function StoreSwitchConfirmation({ onConfirm, onCancel }) {
  return <div role="alert" className="my-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm"><p>Switching stores clears your current cart. Continue?</p><div className="mt-3 flex flex-wrap gap-3"><button type="button" onClick={onConfirm} className="rounded-lg bg-green-700 px-4 py-2 text-white">Clear cart and switch</button><button type="button" onClick={onCancel} className="rounded-lg border border-gray-300 bg-white px-4 py-2">Keep current store</button></div></div>;
}

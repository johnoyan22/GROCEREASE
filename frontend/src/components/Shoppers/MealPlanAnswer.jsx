import { formatCentavos as money } from '../../services/money';

export default function MealPlanAnswer({ data, onSwitchStore }) {
  const plan=data.plan, intent=data.intent;
  return <div className="mb-3 space-y-3 text-sm">
    {plan&&<><p className="font-semibold" role={plan.kind==='clarification'?'status':undefined}>{plan.answer}</p>
      {plan.kind!=='clarification'&&<>
        <p className="text-xs text-gray-600">{plan.meal} · {plan.servings_estimate} estimated servings{intent?.composition&&Object.keys(intent.composition).length?' · '+Object.entries(intent.composition).map(([role,n])=>n+' '+role).join(', '):''}</p>
        {plan.limitations.length>0&&<ul className="ml-4 list-disc text-amber-900">{plan.limitations.map(note=><li key={note}>{note}</li>)}</ul>}
        {plan.assumptions.length>0&&<details className="text-xs text-gray-600"><summary className="cursor-pointer">Serving and pantry assumptions</summary><ul className="ml-4 list-disc">{plan.assumptions.map(note=><li key={note}>{note}</li>)}</ul></details>}
        {plan.nutrition_note&&<p className="text-xs text-gray-600">{plan.nutrition_note}</p>}
        <p className="text-xs text-gray-600">{plan.allergen_note}</p>
      </>}
    </>}
    {data.needs_confirmation&&<p role="status" className="rounded-lg border border-amber-300 bg-white p-3">{data.clarification} Reply in Ask anything with the confirmed dish/product and package details. Photo-based ingredients and portions are estimates.</p>}
    {data.other_store_options?.length>0&&<section aria-label="Other supermarkets" className="rounded-lg border border-gray-200 bg-white p-3"><h3 className="font-semibold">Available at another supermarket</h3><p className="my-2 text-xs">These products are excluded from this store’s list and total. Switching stores requires your choice.</p>{data.other_store_options.map(p=><div key={p.store_inventory_id} className="mt-3"><p>{p.product_name}{p.size?' · '+p.size:''} · ₱{p.selling_price}</p><p className="text-xs text-gray-600">{p.store_name} · {p.address}</p><button type="button" onClick={()=>onSwitchStore?.(p.store_id)} className="mt-1 text-green-800 underline">Switch to {p.store_name}</button></div>)}</section>}
    {plan&&plan.kind!=='clarification'&&<div className="space-y-1 border-t border-green-200 pt-2 text-xs">
      <p>Grocery subtotal: <strong>{money(plan.subtotal_centavos)}</strong></p>
      <p>Estimated service fee: {money(plan.service_fee_centavos)}</p>
      <p>Estimated checkout total: <strong>{money(plan.checkout_estimate_centavos)}</strong></p>
      {plan.remaining_budget_centavos!==null&&<p>Budget remaining: {money(plan.remaining_budget_centavos)}</p>}
      <p className="text-gray-600">{plan.fee_note}</p>
    </div>}
  </div>;
}

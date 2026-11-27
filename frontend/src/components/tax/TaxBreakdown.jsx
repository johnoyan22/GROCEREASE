import { formatCentavos as money } from '../../services/money';

export default function TaxBreakdown({ snapshot, estimate=false }) {
 if(!snapshot?.merchandise)return <p className="mt-2 text-xs text-gray-600">Tax breakdown not recorded.</p>;
 const t=snapshot.merchandise;
 return <div className="mt-3 space-y-1 text-sm" aria-label={estimate?'Cart tax estimate':'Included tax breakdown'}>{estimate&&<p className="text-xs text-gray-600">Cart tax estimate; final amounts are reviewed at checkout.</p>}
  {[['taxable_base_centavos','Taxable sales (net of VAT)'],['vat_centavos','VAT included'],['exempt_centavos','VAT-exempt sales'],['zero_rated_centavos','Zero-rated sales'],['non_vat_centavos','Non-VAT sales']].filter(([key])=>t[key]>0).map(([key,label])=><p key={key}>{label}: {money(t[key])}</p>)}
  {snapshot.platform_fee&&<p className="text-xs">Platform fee included VAT (separate seller): {money(snapshot.platform_fee.vat_centavos)}</p>}
 </div>;
}

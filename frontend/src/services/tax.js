export function cartTaxSummary(rows) {
 const sum={gross_centavos:0,taxable_base_centavos:0,vat_centavos:0,exempt_centavos:0,zero_rated_centavos:0,non_vat_centavos:0};
 for(const row of rows){const p=row.product;if(!p?.tax_ready||row.priceError||!Number.isSafeInteger(row.lineCentavos)||row.lineCentavos<0||row.lineCentavos>4294967295)return null;
  const n=row.lineCentavos,c=p.tax_classification;if(!['vatable','exempt','zero_rated','non_vat'].includes(c))return null;
  if(c==='vatable'&&p.tax_rate_bps!==1200)return null;
  const vat=c==='vatable'?Number((BigInt(n)*12n+56n)/112n):0;sum.gross_centavos+=n;sum.vat_centavos+=vat;
  sum[c==='vatable'?'taxable_base_centavos':c+'_centavos']+=c==='vatable'?n-vat:n;
 }
 return {merchandise:sum};
}

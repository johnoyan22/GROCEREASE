import { useState } from 'react';
import { productImagePath } from '../services/product-images';

export default function ProductImage({ product, className = '' }) {
  const [failed, setFailed] = useState(null);
  const src = productImagePath(product);
  const name = product?.product_name || product?.name || 'Product';
  return <div className={'flex items-center justify-center overflow-hidden rounded-lg bg-white '+className}>
    {src && failed !== src
      ? <img src={src} alt={[name, product?.size].filter(Boolean).join(' ')} loading="lazy" decoding="async" onError={() => setFailed(src)} className="h-full w-full object-contain p-1" />
      : <span aria-label={'No image for '+name} className="flex h-full w-full items-center justify-center rounded-lg bg-green-50 text-lg font-bold text-green-800">{name.slice(0,2).toUpperCase()}</span>}
  </div>;
}

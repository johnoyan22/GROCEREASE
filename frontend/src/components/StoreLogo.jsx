import { useState } from 'react';
import { Store } from 'lucide-react';

export default function StoreLogo({ store, preview, className = 'h-12 w-12' }) {
  const [failed, setFailed] = useState(null);
  const path = store?.logo_url;
  const backend = (import.meta.env?.VITE_API_URL || 'http://localhost:8000/api').replace(/\/api\/?$/, '');
  const src = preview || (typeof path === 'string' && /^\/api\/public\/stores\/\d+\/logo(?:\?v=[a-f0-9]+)?$/.test(path) ? backend + path : null);
  return <span className={'flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-gray-200 bg-white text-green-800 '+className}>
    {src && failed !== src ? <img src={src} alt={(store?.store_name || 'Store')+' logo'} onError={() => setFailed(src)} decoding="async" className="h-full w-full object-contain p-1" /> : <Store className="h-6 w-6" aria-label="Store logo unavailable" />}
  </span>;
}

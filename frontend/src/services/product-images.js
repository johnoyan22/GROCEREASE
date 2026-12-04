export function productImagePath(product) {
  const path = product?.image_path;
  if (typeof path === 'string' && /^product-uploads\/[a-f0-9]{32}\.(jpg|png|webp)$/.test(path)) {
    const api = (import.meta.env?.VITE_API_URL || 'http://localhost:8000/api').replace(/\/$/, '');
    return api + '/public/product-photos/' + path.split('/').pop();
  }
  if (typeof path !== 'string' || !/^products\/[a-zA-Z0-9/_-]+\.(?:jpg|jpeg|png|webp)$/.test(path)) return null;
  return (import.meta.env?.BASE_URL || '/')+path;
}

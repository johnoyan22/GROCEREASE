export function productImagePath(product) {
  const path = product?.image_path;
  if (typeof path !== 'string' || !/^products\/[a-zA-Z0-9/_-]+\.(?:jpg|jpeg|png|webp)$/.test(path)) return null;
  return (import.meta.env?.BASE_URL || '/')+path;
}

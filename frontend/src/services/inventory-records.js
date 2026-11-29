export function recordPage(total, page, perPage = 10) {
  const last_page = Math.max(1, Math.ceil(total / perPage));
  const current_page = Math.max(1, Math.min(page, last_page));
  return {total, per_page:perPage, current_page, last_page, from:total ? (current_page-1)*perPage+1 : 0, to:Math.min(current_page*perPage,total)};
}

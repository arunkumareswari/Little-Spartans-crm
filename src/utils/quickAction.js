// A dashboard quick action that opens a form on another page: the dashboard asks for it, then switches the view;
// the page takes it once, on mount. Kept outside React state so it never lingers after it is used.
let pending = null;

export function requestQuickAction(key, data) {
  pending = { key, data };
}

/** Once, if this action was asked for: what came with it, or true. It is cleared as it is taken. */
export function takeQuickAction(key) {
  if (pending?.key !== key) return false;
  const { data } = pending;
  pending = null;
  return data || true;
}

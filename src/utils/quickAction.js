// A dashboard quick action that opens a form on another page: the dashboard asks for it, then switches the view;
// the page takes it once, on mount. Kept outside React state so it never lingers after it is used.
let pending = null;

export function requestQuickAction(key) {
  pending = key;
}

/** True once if this action was asked for; it is cleared as it is taken. */
export function takeQuickAction(key) {
  if (pending !== key) return false;
  pending = null;
  return true;
}

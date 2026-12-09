/**
 * Per-tab, in-memory stand-in for localStorage (same getItem/setItem/removeItem shape).
 * Used for browser-side working data that holds personal details (lead activity, kids' names
 * and parents' phones): it lives only while the tab is open and is gone after logout (the page
 * reloads) or when the tab closes. The server database is the record; nothing here is kept on disk.
 */
const store = new Map();

export const memoryStore = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => {
    store.set(key, String(value));
  },
  removeItem: (key) => {
    store.delete(key);
  },
  clear: () => store.clear(),
};

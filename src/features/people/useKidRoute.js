// The open kid profile lives in the address (`?view=people&subTab=students&kid=LS-KID-26001`): a refresh stays on it,
// the browser's Back button returns to the list, and the link can be opened again.
import { useSyncExternalStore } from 'react';

const CHANGED = 'kid-route-change';
const read = () => new URLSearchParams(window.location.search).get('kid') || '';
const subscribe = (notify) => {
  window.addEventListener('popstate', notify);
  window.addEventListener(CHANGED, notify);
  return () => {
    window.removeEventListener('popstate', notify);
    window.removeEventListener(CHANGED, notify);
  };
};
/** Tells the open page that the address was changed without the browser's Back or Forward. */
export const announceKidRoute = () => window.dispatchEvent(new Event(CHANGED));

export function openKid(code) {
  if (read() === code) return;
  const url = new URL(window.location.href);
  url.searchParams.set('view', 'people');
  url.searchParams.set('subTab', 'students');
  url.searchParams.set('kid', code);
  window.history.pushState({ kidFromList: true }, '', url);
  announceKidRoute();
}

/** Back to the list: the browser's own Back when the profile was opened from it, so no extra step is left behind. */
export function closeKid() {
  if (window.history.state?.kidFromList) {
    window.history.back();
    return;
  }
  const url = new URL(window.location.href);
  url.searchParams.delete('kid');
  window.history.replaceState({}, '', url);
  announceKidRoute();
}

/** The code of the kid whose profile is open, '' on the list. */
export const useOpenKidCode = () => useSyncExternalStore(subscribe, read);

// The open kid profile lives in the address (`?view=people&subTab=students&kid=LS-KID-26001&kidTab=program`): a refresh stays on it,
// the browser's Back button returns to the list, and the link can be opened again.
import { useSyncExternalStore } from 'react';

export const KID_ROUTE_CHANGED = 'kid-route-change';
const param = (name) => new URLSearchParams(window.location.search).get(name) || '';
const read = () => param('kid');
const readTab = () => param('kidTab');
const subscribe = (notify) => {
  window.addEventListener('popstate', notify);
  window.addEventListener(KID_ROUTE_CHANGED, notify);
  return () => {
    window.removeEventListener('popstate', notify);
    window.removeEventListener(KID_ROUTE_CHANGED, notify);
  };
};
/** Tells the open page that the address was changed without the browser's Back or Forward. */
export const announceKidRoute = () => window.dispatchEvent(new Event(KID_ROUTE_CHANGED));

/** Opens the profile from any screen; Back returns to that screen. */
export function openKid(code) {
  if (read() === code) return;
  const url = new URL(window.location.href);
  url.searchParams.set('view', 'people');
  url.searchParams.set('subTab', 'students');
  url.searchParams.set('kid', code);
  url.searchParams.delete('kidTab');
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
  url.searchParams.delete('kidTab');
  window.history.replaceState({}, '', url);
  announceKidRoute();
}

/** Opens a tab of the profile ('' = the first one). No new step in the history: Back still returns to the list. */
export function openKidTab(tab) {
  const url = new URL(window.location.href);
  if (tab) url.searchParams.set('kidTab', tab);
  else url.searchParams.delete('kidTab');
  window.history.replaceState(window.history.state, '', url);
  announceKidRoute();
}

/** The code of the kid whose profile is open, '' on the list. */
export const useOpenKidCode = () => useSyncExternalStore(subscribe, read);
export const useOpenKidTab = () => useSyncExternalStore(subscribe, readTab);

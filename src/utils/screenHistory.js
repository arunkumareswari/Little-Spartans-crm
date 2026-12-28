// The open screen lives in the address (`?view=...&subTab=...`). A screen or tab the person clicks is a new step, so the
// browser's Back returns to the one before. Changes the app makes by itself (a page settling on its first tab, a
// redirect after sign-in) rewrite the current step: otherwise Back would land on a step that jumps forward again.
let steppedFor = null; // the click that already made a step; one click often sets both the screen and its tab

/** @param {(url: URL) => void} change edits the address  @param {string} currentView named on a first step that has none */
export function goToAddress(change, currentView) {
  const url = new URL(window.location.href);
  const before = url.toString();
  change(url);
  if (url.toString() === before) return;
  const click = window.event?.type === 'click' ? window.event : null;
  if (!click || click === steppedFor) {
    window.history.replaceState(window.history.state, '', url);
    return;
  }
  steppedFor = click;
  if (currentView && !new URL(before).searchParams.get('view')) {
    const first = new URL(before);
    first.searchParams.set('view', currentView);
    window.history.replaceState(window.history.state, '', first);
  }
  window.history.pushState({}, '', url);
}

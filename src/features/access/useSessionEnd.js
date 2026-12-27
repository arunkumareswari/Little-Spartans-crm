// Sends the person to the login page when their server session ends while the app is open.
import { useEffect } from 'react';
import { fetchMe } from '../../services/authApi';
import { SIGNED_OUT_EVENT } from '../../services/http';

const ENDED_KEY = 'little_spartans_session_ended';

/** Kept for the tab only, so the message survives the page reload that signing out does. */
export const sessionEndedNote = {
  set: () => { try { sessionStorage.setItem(ENDED_KEY, '1'); } catch { /* storage blocked: no message */ } },
  clear: () => { try { sessionStorage.removeItem(ENDED_KEY); } catch { /* storage blocked */ } },
  text: () => {
    try { return sessionStorage.getItem(ENDED_KEY) ? 'Your session has ended. Please sign in again.' : ''; } catch { return ''; }
  },
};

export function useSessionEnd(isLoggedIn, logout) {
  useEffect(() => {
    if (!isLoggedIn) return undefined;
    let checking = false;
    let stopped = false;
    // Several requests fail together: ask the server once, and sign out only if it says so too.
    const onSignedOut = () => {
      if (checking) return;
      checking = true;
      fetchMe()
        .catch((err) => {
          if (stopped || err.status !== 401) return;
          stopped = true;
          sessionEndedNote.set();
          logout();
        })
        .finally(() => { checking = false; });
    };
    window.addEventListener(SIGNED_OUT_EVENT, onSignedOut);
    return () => {
      stopped = true;
      window.removeEventListener(SIGNED_OUT_EVENT, onSignedOut);
    };
    // logout is a new function on every render but always does the same thing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoggedIn]);
}

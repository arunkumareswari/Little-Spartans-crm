// New WhatsApp messages: the count shown on the header button, the sound, and this device's notifications.
import { request } from '../../services/http';

let unread = 0;
const listeners = new Set();
export const unreadStore = {
  get: () => unread,
  set: (n) => {
    if (n === unread) return;
    unread = n;
    listeners.forEach((l) => l());
  },
  subscribe: (l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

// The chat a clicked notification was about; the Inbox opens it.
let wanted = null;
export const wantedChat = {
  take: () => {
    const phone = wanted;
    wanted = null;
    return phone;
  },
  /** From "#inbox=+91…". Returns whether there was one. */
  set: (hash) => {
    const match = /^#inbox=(.+)$/.exec(hash || '');
    if (!match) return false;
    wanted = decodeURIComponent(match[1]);
    listeners.forEach((l) => l());
    return true;
  },
  peek: () => wanted,
};

let audio;
/** Two short tones. A browser plays them only after the page has been clicked once. */
export function playMessageSound() {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
    [[880, 0], [1175, 0.14]].forEach(([freq, at]) => {
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      const start = audio.currentTime + at;
      tone.frequency.value = freq;
      volume.gain.setValueAtTime(0.18, start);
      volume.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
      tone.connect(volume).connect(audio.destination);
      tone.start(start);
      tone.stop(start + 0.26);
    });
  } catch {
    // No sound on this browser: the count and the notification still show.
  }
}

export const canNotify = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const bytes = (base64url) => Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Registers this browser for notifications; asks the Admin to allow them when `ask` is true. */
export async function turnOnNotifications({ ask = true } = {}) {
  if (!canNotify()) throw new Error('This browser cannot show notifications. On an iPhone, add the portal to the Home Screen first.');
  const permission = ask ? await Notification.requestPermission() : Notification.permission;
  if (permission !== 'granted') throw new Error('Notifications are blocked. Allow them for this site in the browser settings.');
  await navigator.serviceWorker.register('/sw.js');
  const worker = await navigator.serviceWorker.ready;
  const { publicKey } = await request('GET', '/push/key');
  const subscription = (await worker.pushManager.getSubscription()) || (await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) }));
  const { endpoint, keys } = subscription.toJSON();
  await request('POST', '/push/subscribe', { endpoint, keys });
}

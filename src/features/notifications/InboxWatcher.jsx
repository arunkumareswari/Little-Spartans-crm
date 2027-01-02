// Mounted once for the Admin: looks for new WhatsApp messages on every page, also while the tab is in the background.
import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { listChats } from '../../services/whatsapp';
import { useCrm } from '../../context/CrmContext';
import { canNotify, playMessageSound, turnOnNotifications, unreadStore, wantedChat } from './inboxAlerts';

export default function InboxWatcher() {
  const { setCurrentView } = useCrm();
  // A clicked notification: in this tab, or the address the portal was just opened with.
  useEffect(() => {
    const open = (hash) => {
      if (wantedChat.set(hash)) setCurrentView('whatsapp', 'inbox');
    };
    if (window.location.hash.startsWith('#inbox=')) {
      open(window.location.hash);
      window.history.replaceState(null, '', window.location.pathname);
    }
    const onMessage = (event) => open(event.data?.openInbox);
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
    // Once per sign-in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const chats = useQuery({ queryKey: ['whatsapp', 'chats'], queryFn: listChats, refetchInterval: 15_000, refetchIntervalInBackground: true });
  const total = chats.data ? chats.data.reduce((n, c) => n + (c.unread || 0), 0) : null;
  const before = useRef(null);
  useEffect(() => {
    if (total === null) return;
    // Not on the first look: those messages were already waiting.
    // With the tab hidden and notifications on, the device makes its own sound.
    const deviceSounds = document.hidden && canNotify() && Notification.permission === 'granted';
    if (before.current !== null && total > before.current && !deviceSounds) playMessageSound();
    before.current = total;
    unreadStore.set(total);
  }, [total]);
  // Already allowed on this device: keep it registered (a new sign-in, or the browser renewed it).
  useEffect(() => {
    if (canNotify() && Notification.permission === 'granted') turnOnNotifications({ ask: false }).catch(() => {});
    return () => unreadStore.set(0);
  }, []);
  return null;
}

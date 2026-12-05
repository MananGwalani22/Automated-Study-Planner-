import { useState, useEffect, useCallback } from 'react';
import {
  getInboxSettings,
  getCalendarEvents,
  getInboxNotifications,
  updateSourcePermission,
  syncAndExtractMessages,
  toggleCalendarEventDone,
  deleteCalendarEvent,
  addManualCalendarEvent,
  markNotificationRead,
  markAllNotificationsRead,
  dismissNotification,
  generateUpcomingReminders,
  INBOX_UPDATED_EVENT,
} from '../lib/inbox.ts';
import {
  getGmailConnection,
  saveGmailConnection,
  disconnectGmail,
  fetchRecentGmailMessages,
  type GmailConnection,
} from '../lib/gmail.ts';
import type {
  CalendarEvent,
  InboxAccessSettings,
  InboxNotification,
  MessageSourcePermission,
  RawInboxMessage,
} from '../lib/types.ts';

export function useInbox(userId: string) {
  const [settings, setSettings] = useState<InboxAccessSettings>(() =>
    getInboxSettings(userId)
  );
  const [events, setEvents] = useState<CalendarEvent[]>(() =>
    getCalendarEvents(userId)
  );
  const [notifications, setNotifications] = useState<InboxNotification[]>(() =>
    getInboxNotifications(userId)
  );
  const [gmailConnection, setGmailConnection] = useState<GmailConnection | null>(() =>
    getGmailConnection(userId)
  );

  const refresh = useCallback(() => {
    setSettings(getInboxSettings(userId));
    setEvents(getCalendarEvents(userId));
    setNotifications(getInboxNotifications(userId));
    setGmailConnection(getGmailConnection(userId));
  }, [userId]);

  useEffect(() => {
    refresh();
    generateUpcomingReminders(userId);
  }, [userId, refresh]);

  useEffect(() => {
    const handler = () => refresh();
    window.addEventListener(INBOX_UPDATED_EVENT, handler);
    return () => window.removeEventListener(INBOX_UPDATED_EVENT, handler);
  }, [refresh]);

  const setPermission = useCallback(
    (source: 'email' | 'messages', perm: MessageSourcePermission) => {
      updateSourcePermission(userId, source, perm);
    },
    [userId]
  );

  const scanMessages = useCallback(
    async (messages: RawInboxMessage[]) => {
      const res = await syncAndExtractMessages(userId, messages);
      generateUpcomingReminders(userId);
      return res;
    },
    [userId]
  );

  const toggleDone = useCallback(
    (eventId: string) => {
      toggleCalendarEventDone(userId, eventId);
    },
    [userId]
  );

  const removeEvent = useCallback(
    (eventId: string) => {
      deleteCalendarEvent(userId, eventId);
    },
    [userId]
  );

  const addManualEvent = useCallback(
    (input: Parameters<typeof addManualCalendarEvent>[1]) => {
      addManualCalendarEvent(userId, input);
      generateUpcomingReminders(userId);
    },
    [userId]
  );

  const markRead = useCallback(
    (notifId: string) => {
      markNotificationRead(userId, notifId);
    },
    [userId]
  );

  const markAllRead = useCallback(() => {
    markAllNotificationsRead(userId);
  }, [userId]);

  const dismissNotif = useCallback(
    (notifId: string) => {
      dismissNotification(userId, notifId);
    },
    [userId]
  );

  const syncConnectedGmail = useCallback(async () => {
    const conn = getGmailConnection(userId);
    if (!conn || conn.mode !== 'oauth' || !conn.access_token) {
      throw new Error('Live Google OAuth session required. Please sign in with Gmail (Google OAuth) to fetch your real emails.');
    }
    updateSourcePermission(userId, 'email', 'granted');

    const msgs = await fetchRecentGmailMessages(conn.access_token, 15);
    const res = await syncAndExtractMessages(userId, msgs);
    generateUpcomingReminders(userId);
    saveGmailConnection(userId, {
      ...conn,
      last_fetched_at: new Date().toISOString(),
    });
    return { ...res, fetchedCount: msgs.length };
  }, [userId]);

  const disconnectGmailAccount = useCallback(() => {
    disconnectGmail(userId);
  }, [userId]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return {
    settings,
    events,
    notifications,
    unreadCount,
    gmailConnection,
    setPermission,
    scanMessages,
    syncConnectedGmail,
    disconnectGmailAccount,
    toggleDone,
    removeEvent,
    addManualEvent,
    markRead,
    markAllRead,
    dismissNotif,
    refresh,
  };
}

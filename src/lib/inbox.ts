import { safeStorage } from './api.ts';
import { geminiExtractCalendarEvents } from './gemini.ts';
import type {
  CalendarEvent,
  InboxAccessSettings,
  InboxNotification,
  MessageSourcePermission,
  RawInboxMessage,
} from './types.ts';

const getSettingsKey = (userId: string) => `meridian_inbox_settings_${userId}`;
const getEventsKey = (userId: string) => `meridian_calendar_events_${userId}`;
const getNotificationsKey = (userId: string) => `meridian_inbox_notifications_${userId}`;
const getMessagesKey = (userId: string) => `meridian_raw_messages_${userId}`;

export const INBOX_UPDATED_EVENT = 'meridian-inbox-updated';

export function emitInboxUpdate(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(INBOX_UPDATED_EVENT));
  }
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function formatLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatTime12Hr(time24: string | null | undefined): string {
  if (!time24) return 'Time not specified';
  const [hStr, mStr] = time24.split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr || '0', 10);
  if (Number.isNaN(h)) return time24;
  const hour12 = ((h + 11) % 12) + 1;
  const ampm = h < 12 ? 'AM' : 'PM';
  return `${hour12}:${String(m).padStart(2, '0')} ${ampm}`;
}

export function sortCalendarEvents(events: CalendarEvent[]): CalendarEvent[] {
  return [...events].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.time && b.time) return a.time.localeCompare(b.time);
    if (a.time && !b.time) return -1;
    if (!a.time && b.time) return 1;
    return a.title.localeCompare(b.title);
  });
}

// 1. Permission & Access Settings
export function getInboxSettings(userId: string): InboxAccessSettings {
  try {
    const raw = safeStorage.getItem(getSettingsKey(userId));
    if (raw) {
      return JSON.parse(raw) as InboxAccessSettings;
    }
  } catch {
    // ignore storage errors
  }
  return {
    email_permission: 'prompt',
    messages_permission: 'prompt',
    last_synced_at: null,
  };
}

export function saveInboxSettings(
  userId: string,
  updates: Partial<InboxAccessSettings>
): InboxAccessSettings {
  const current = getInboxSettings(userId);
  const next: InboxAccessSettings = { ...current, ...updates };
  safeStorage.setItem(getSettingsKey(userId), JSON.stringify(next));
  emitInboxUpdate();
  return next;
}

export function updateSourcePermission(
  userId: string,
  source: 'email' | 'messages',
  permission: MessageSourcePermission
): InboxAccessSettings {
  if (source === 'email') {
    return saveInboxSettings(userId, { email_permission: permission });
  }
  return saveInboxSettings(userId, { messages_permission: permission });
}

// 2. Calendar Events CRUD
export function getCalendarEvents(userId: string): CalendarEvent[] {
  try {
    const raw = safeStorage.getItem(getEventsKey(userId));
    if (raw) {
      return sortCalendarEvents(JSON.parse(raw) as CalendarEvent[]);
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveCalendarEvents(userId: string, events: CalendarEvent[]): CalendarEvent[] {
  const sorted = sortCalendarEvents(events);
  safeStorage.setItem(getEventsKey(userId), JSON.stringify(sorted));
  emitInboxUpdate();
  return sorted;
}

export function addManualCalendarEvent(
  userId: string,
  input: {
    title: string;
    category: CalendarEvent['category'];
    date: string;
    time: string | null;
    location?: string | null;
    priority?: CalendarEvent['priority'];
    summary?: string | null;
  }
): CalendarEvent {
  const existing = getCalendarEvents(userId);
  const newEvent: CalendarEvent = {
    id: makeId('evt'),
    user_id: userId,
    title: input.title.trim(),
    category: input.category,
    date: input.date,
    time: input.time || null,
    end_time: null,
    location: input.location || null,
    priority: input.priority || 'medium',
    source_type: 'manual',
    source_sender: 'You',
    summary: input.summary || null,
    done: false,
    created_at: new Date().toISOString(),
  };
  saveCalendarEvents(userId, [...existing, newEvent]);
  return newEvent;
}

export function toggleCalendarEventDone(userId: string, eventId: string): CalendarEvent[] {
  const events = getCalendarEvents(userId);
  const updated = events.map((e) => (e.id === eventId ? { ...e, done: !e.done } : e));
  return saveCalendarEvents(userId, updated);
}

export function deleteCalendarEvent(userId: string, eventId: string): CalendarEvent[] {
  const events = getCalendarEvents(userId).filter((e) => e.id !== eventId);
  return saveCalendarEvents(userId, events);
}

// 3. Inbox Notifications CRUD
export function getInboxNotifications(userId: string): InboxNotification[] {
  try {
    const raw = safeStorage.getItem(getNotificationsKey(userId));
    if (raw) {
      const list = JSON.parse(raw) as InboxNotification[];
      return [...list].sort((a, b) => b.created_at.localeCompare(a.created_at));
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveInboxNotifications(
  userId: string,
  notifications: InboxNotification[]
): InboxNotification[] {
  const sorted = [...notifications].sort((a, b) => b.created_at.localeCompare(a.created_at));
  safeStorage.setItem(getNotificationsKey(userId), JSON.stringify(sorted));
  emitInboxUpdate();
  return sorted;
}

export function markNotificationRead(userId: string, notificationId: string): InboxNotification[] {
  const list = getInboxNotifications(userId).map((n) =>
    n.id === notificationId ? { ...n, read: true } : n
  );
  return saveInboxNotifications(userId, list);
}

export function markAllNotificationsRead(userId: string): InboxNotification[] {
  const list = getInboxNotifications(userId).map((n) => ({ ...n, read: true }));
  return saveInboxNotifications(userId, list);
}

export function dismissNotification(userId: string, notificationId: string): InboxNotification[] {
  const list = getInboxNotifications(userId).filter((n) => n.id !== notificationId);
  return saveInboxNotifications(userId, list);
}

// 4. Scanned Messages History
export function getScannedMessages(userId: string): RawInboxMessage[] {
  try {
    const raw = safeStorage.getItem(getMessagesKey(userId));
    if (raw) return JSON.parse(raw) as RawInboxMessage[];
  } catch {
    // ignore
  }
  return [];
}

function saveScannedMessages(userId: string, msgs: RawInboxMessage[]): void {
  safeStorage.setItem(getMessagesKey(userId), JSON.stringify(msgs));
}

// 5. Realistic Sample Emails & Messages for Testing
export function getSampleEmailsAndMessages(referenceDate?: Date): RawInboxMessage[] {
  const base = referenceDate ? new Date(referenceDate) : new Date();
  const addDays = (n: number) => {
    const d = new Date(base);
    d.setDate(d.getDate() + n);
    return formatLocalIsoDate(d);
  };

  return [
    {
      id: 'sample_email_1',
      source: 'email',
      sender: 'Prof. Elena Vance <e.vance@university.edu>',
      subject: 'Algorithms & Dynamic Programming Guest Lecture',
      body: `Hi everyone, our special guest lecture on Dynamic Programming optimization is scheduled for ${addDays(1)} at 10:30 AM in Hall B-204. Attendance is important before next week's assessment.`,
      received_at: new Date().toISOString(),
    },
    {
      id: 'sample_msg_1',
      source: 'message',
      sender: 'Rohan (Project Team)',
      subject: 'Sprint Architecture Sync',
      body: `Hey, can we do our team project sync meeting on ${addDays(2)} at 4:00 PM on Google Meet? Need to finalize the API schema before submission.`,
      received_at: new Date().toISOString(),
    },
    {
      id: 'sample_email_2',
      source: 'email',
      sender: 'Academic Office <registrar@university.edu>',
      subject: 'Deadline: Term Paper Proposal Submission',
      body: `Reminder: Please submit your Term Paper Proposal PDF on the portal by ${addDays(3)} (no specific cutoff hour listed, end-of-day portal window).`,
      received_at: new Date().toISOString(),
    },
    {
      id: 'sample_msg_2',
      source: 'message',
      sender: 'Career Cell',
      subject: 'Tech Interview Prep Workshop',
      body: `Join the Career Readiness Workshop event on ${addDays(4)} at 2:00 PM in Auditorium A. Bring your resume draft.`,
      received_at: new Date().toISOString(),
    },
  ];
}

// 6. Core AI Extraction + Calendar Arrangement + Inbox Notification Pipeline
export async function syncAndExtractMessages(
  userId: string,
  messages: RawInboxMessage[],
  referenceDate?: string
): Promise<{
  addedEvents: CalendarEvent[];
  createdNotifications: InboxNotification[];
  skippedByPermission: number;
  source: 'gemini' | 'fallback';
}> {
  const settings = getInboxSettings(userId);
  const emailAllowed = settings.email_permission === 'granted';
  const messagesAllowed = settings.messages_permission === 'granted';

  if (!emailAllowed && !messagesAllowed) {
    throw new Error(
      'Permission required: Please grant access to Emails or Messages before scanning.'
    );
  }

  const permittedMessages = messages.filter((m) =>
    m.source === 'email' ? emailAllowed : messagesAllowed
  );
  const skippedByPermission = messages.length - permittedMessages.length;

  if (permittedMessages.length === 0) {
    return {
      addedEvents: [],
      createdNotifications: [],
      skippedByPermission,
      source: 'fallback',
    };
  }

  const refDate = referenceDate || formatLocalIsoDate(new Date());
  const { items, source } = await geminiExtractCalendarEvents(permittedMessages, refDate);

  const existingEvents = getCalendarEvents(userId);
  const existingNotifications = getInboxNotifications(userId);
  const existingKeys = new Set(
    existingEvents.map((e) => `${e.title.toLowerCase()}|${e.date}|${e.time || ''}`)
  );

  const nowIso = new Date().toISOString();
  const addedEvents: CalendarEvent[] = [];
  const createdNotifications: InboxNotification[] = [];

  for (const item of items) {
    const key = `${item.title.toLowerCase()}|${item.date}|${item.time || ''}`;
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);

    const newEvent: CalendarEvent = {
      id: makeId('evt'),
      user_id: userId,
      title: item.title,
      category: item.category,
      date: item.date,
      time: item.time,
      end_time: item.end_time,
      location: item.location,
      priority: item.priority,
      source_type: item.source_type,
      source_sender: item.source_sender,
      summary: item.summary,
      done: false,
      created_at: nowIso,
    };
    addedEvents.push(newEvent);

    const categoryLabel =
      item.category.charAt(0).toUpperCase() + item.category.slice(1);
    const timePart = item.time ? ` at ${formatTime12Hr(item.time)}` : ' (time not specified)';
    const locationPart = item.location ? ` · ${item.location}` : '';

    createdNotifications.push({
      id: makeId('notif'),
      user_id: userId,
      event_id: newEvent.id,
      title: `New ${categoryLabel}: ${item.title}`,
      body: `Scheduled for ${item.date}${timePart}${locationPart}. Detected from ${item.source_type} (${item.source_sender}).`,
      category: item.category,
      event_date: item.date,
      event_time: item.time,
      read: false,
      created_at: nowIso,
    });
  }

  if (addedEvents.length > 0) {
    saveCalendarEvents(userId, [...existingEvents, ...addedEvents]);
    saveInboxNotifications(userId, [...createdNotifications, ...existingNotifications]);
  }

  const prevMsgs = getScannedMessages(userId);
  const seenMsgIds = new Set(prevMsgs.map((m) => m.id));
  const mergedMsgs = [
    ...permittedMessages.filter((m) => !seenMsgIds.has(m.id)).map((m) => ({ ...m, processed: true })),
    ...prevMsgs,
  ].slice(0, 50);
  saveScannedMessages(userId, mergedMsgs);
  saveInboxSettings(userId, { last_synced_at: nowIso });

  return {
    addedEvents,
    createdNotifications,
    skippedByPermission,
    source,
  };
}

export function generateUpcomingReminders(
  userId: string,
  referenceDate?: Date
): InboxNotification[] {
  const base = referenceDate ? new Date(referenceDate) : new Date();
  const todayStr = formatLocalIsoDate(base);
  const tomorrow = new Date(base);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = formatLocalIsoDate(tomorrow);

  const events = getCalendarEvents(userId).filter(
    (e) => !e.done && (e.date === todayStr || e.date === tomorrowStr)
  );
  if (events.length === 0) return [];

  const existing = getInboxNotifications(userId);
  const alreadyReminded = new Set(
    existing
      .filter((n) => n.title.startsWith('Reminder:'))
      .map((n) => `${n.event_id || ''}|${n.event_date || ''}`)
  );

  const newReminders: InboxNotification[] = [];
  const nowIso = new Date().toISOString();

  for (const evt of events) {
    const key = `${evt.id}|${evt.date}`;
    if (alreadyReminded.has(key)) continue;
    alreadyReminded.add(key);

    const whenLabel = evt.date === todayStr ? 'Today' : 'Tomorrow';
    const timePart = evt.time ? ` at ${formatTime12Hr(evt.time)}` : '';
    newReminders.push({
      id: makeId('rem'),
      user_id: userId,
      event_id: evt.id,
      title: `Reminder: ${evt.title}`,
      body: `Upcoming ${evt.category} ${whenLabel} (${evt.date})${timePart}${evt.location ? ` · ${evt.location}` : ''}.`,
      category: evt.category,
      event_date: evt.date,
      event_time: evt.time,
      read: false,
      created_at: nowIso,
    });
  }

  if (newReminders.length > 0) {
    saveInboxNotifications(userId, [...newReminders, ...existing]);
  }
  return newReminders;
}

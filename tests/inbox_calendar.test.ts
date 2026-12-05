import { describe, it, expect, beforeEach } from 'vitest';
import {
  getInboxSettings,
  updateSourcePermission,
  syncAndExtractMessages,
  getCalendarEvents,
  getInboxNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  getSampleEmailsAndMessages,
  toggleCalendarEventDone,
} from '../src/lib/inbox.ts';
import {
  getGmailConnection,
  saveGmailConnection,
  disconnectGmail,
} from '../src/lib/gmail.ts';
import { safeStorage } from '../src/lib/api.ts';

describe('AI Inbox, Permissions, Calendar & Notifications', () => {
  beforeEach(() => {
    safeStorage.clear();
  });

  it('requires explicit user permission before scanning emails or messages', async () => {
    const userId = 'user_perm_test';
    const settings = getInboxSettings(userId);
    expect(settings.email_permission).toBe('prompt');
    expect(settings.messages_permission).toBe('prompt');

    const samples = getSampleEmailsAndMessages(new Date('2026-12-05T10:00:00'));

    await expect(syncAndExtractMessages(userId, samples, '2026-12-05')).rejects.toThrow(
      /Permission required/i
    );
    expect(getCalendarEvents(userId)).toHaveLength(0);
    expect(getInboxNotifications(userId)).toHaveLength(0);
  });

  it('only scans permitted sources when email is granted and messages are denied', async () => {
    const userId = 'user_email_only';
    updateSourcePermission(userId, 'email', 'granted');
    updateSourcePermission(userId, 'messages', 'denied');

    const samples = getSampleEmailsAndMessages(new Date('2026-12-05T10:00:00'));
    const res = await syncAndExtractMessages(userId, samples, '2026-12-05');

    // 2 sample emails, 2 sample messages -> 2 skipped
    expect(res.skippedByPermission).toBe(2);
    expect(res.addedEvents).toHaveLength(2);
    expect(res.addedEvents.every((e) => e.source_type === 'email')).toBe(true);
    expect(res.createdNotifications).toHaveLength(2);
  });

  it('extracts dates, times (or null when omitted), categories, and sorts chronologically', async () => {
    const userId = 'user_full_extract';
    updateSourcePermission(userId, 'email', 'granted');
    updateSourcePermission(userId, 'messages', 'granted');

    const messages = [
      {
        id: 'm1',
        source: 'message' as const,
        sender: 'Team Lead',
        subject: 'Architecture Sync Meeting',
        body: 'Team standup meeting on 2026-12-08 at 2:30 PM on Zoom.',
        received_at: '2026-12-05T09:00:00Z',
      },
      {
        id: 'm2',
        source: 'email' as const,
        sender: 'Prof. Kim',
        subject: 'Database Systems Lecture',
        body: 'Lecture tomorrow at 9:00 AM in Room 304.',
        received_at: '2026-12-05T09:05:00Z',
      },
      {
        id: 'm3',
        source: 'email' as const,
        sender: 'Registrar',
        subject: 'Submit Capstone Proposal',
        body: 'Please submit your capstone proposal by Dec 10.',
        received_at: '2026-12-05T09:10:00Z',
      },
    ];

    const res = await syncAndExtractMessages(userId, messages, '2026-12-05');
    expect(res.addedEvents).toHaveLength(3);

    const events = getCalendarEvents(userId);
    expect(events).toHaveLength(3);

    // Chronological order: 2026-12-06 (Lecture), 2026-12-08 (Meeting), 2026-12-10 (Task)
    expect(events[0].date).toBe('2026-12-06');
    expect(events[0].time).toBe('09:00');
    expect(events[0].category).toBe('lecture');
    expect(events[0].location).toBe('Room 304');

    expect(events[1].date).toBe('2026-12-08');
    expect(events[1].time).toBe('14:30');
    expect(events[1].category).toBe('meeting');
    expect(events[1].location).toBe('Zoom');

    expect(events[2].date).toBe('2026-12-10');
    expect(events[2].time).toBeNull();
    expect(events[2].category).toBe('task');

    // Deduplication: re-scanning same messages should not duplicate events
    const secondRun = await syncAndExtractMessages(userId, messages, '2026-12-05');
    expect(secondRun.addedEvents).toHaveLength(0);
    expect(getCalendarEvents(userId)).toHaveLength(3);
  });

  it('creates inbox notifications, supports mark-read, and isolates users', async () => {
    const userA = 'user_a';
    const userB = 'user_b';
    updateSourcePermission(userA, 'email', 'granted');
    updateSourcePermission(userA, 'messages', 'granted');

    const samples = getSampleEmailsAndMessages(new Date('2026-12-05T10:00:00'));
    await syncAndExtractMessages(userA, samples, '2026-12-05');

    const notifsA = getInboxNotifications(userA);
    expect(notifsA).toHaveLength(4);
    expect(notifsA.every((n) => !n.read)).toBe(true);

    // User B remains isolated
    expect(getInboxNotifications(userB)).toHaveLength(0);
    expect(getCalendarEvents(userB)).toHaveLength(0);

    // Mark single notification read
    const afterOne = markNotificationRead(userA, notifsA[0].id);
    expect(afterOne.filter((n) => !n.read)).toHaveLength(3);

    // Mark all read
    const afterAll = markAllNotificationsRead(userA);
    expect(afterAll.filter((n) => !n.read)).toHaveLength(0);

    // Toggle event completion
    const eventsA = getCalendarEvents(userA);
    const toggled = toggleCalendarEventDone(userA, eventsA[0].id);
    expect(toggled.find((e) => e.id === eventsA[0].id)?.done).toBe(true);
  });

  it('attaches Gmail account per user and disconnects cleanly', () => {
    const userA = 'gmail_user_a';
    const userB = 'gmail_user_b';

    expect(getGmailConnection(userA)).toBeNull();

    saveGmailConnection(userA, {
      email: 'ayush@gmail.com',
      name: 'Ayush',
      mode: 'local_preview',
      connected_at: '2026-12-05T08:00:00Z',
    });

    expect(getGmailConnection(userA)?.email).toBe('ayush@gmail.com');
    expect(getGmailConnection(userB)).toBeNull();

    disconnectGmail(userA);
    expect(getGmailConnection(userA)).toBeNull();
  });
});

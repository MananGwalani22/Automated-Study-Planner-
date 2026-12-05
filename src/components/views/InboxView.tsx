import React, { useState, useMemo } from 'react';
import { useAuth } from '../../hooks/useAuth.ts';
import { useInbox } from '../../hooks/useInbox.ts';
import {
  formatLocalIsoDate,
  formatTime12Hr,
  getSampleEmailsAndMessages,
} from '../../lib/inbox.ts';
import type {
  CalendarEvent,
  CalendarEventCategory,
  RawInboxMessage,
  ViewKey,
} from '../../lib/types.ts';

interface InboxViewProps {
  onNavigate: (view: ViewKey) => void;
}

const CATEGORY_LABELS: Record<CalendarEventCategory, string> = {
  meeting: 'Meeting',
  lecture: 'Lecture',
  event: 'Event',
  task: 'Task',
};

export const InboxView: React.FC<InboxViewProps> = ({ onNavigate }) => {
  const { profile } = useAuth();
  const userId = profile?.id || 'guest';

  const {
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
  } = useInbox(userId);

  // Scanner input state
  const [inputSource, setInputSource] = useState<'email' | 'message'>('email');
  const [senderInput, setSenderInput] = useState('');
  const [messageInput, setMessageInput] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  // Calendar state
  const today = useMemo(() => new Date(), []);
  const todayIso = useMemo(() => formatLocalIsoDate(today), [today]);
  const [calMonth, setCalMonth] = useState(
    () => new Date(today.getFullYear(), today.getMonth(), 1)
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | CalendarEventCategory>('all');

  // Manual event form state
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualTitle, setManualTitle] = useState('');
  const [manualCategory, setManualCategory] = useState<CalendarEventCategory>('meeting');
  const [manualDate, setManualDate] = useState(todayIso);
  const [manualTime, setManualTime] = useState('');
  const [manualLocation, setManualLocation] = useState('');

  const emailGranted = settings.email_permission === 'granted';
  const messagesGranted = settings.messages_permission === 'granted';
  const anyPermitted = emailGranted || messagesGranted;

  const handleScanCustom = async () => {
    setScanError(null);
    setScanFeedback(null);

    if (!anyPermitted) {
      setScanError('Please grant permission for Emails or Messages before scanning.');
      return;
    }

    if (inputSource === 'email' && !emailGranted) {
      setScanError('Email access is not permitted yet. Allow Email Access above or switch to Message.');
      return;
    }
    if (inputSource === 'message' && !messagesGranted) {
      setScanError('Messages access is not permitted yet. Allow Messages Access above or switch to Email.');
      return;
    }

    if (!messageInput.trim()) {
      setScanError('Please paste an email or message to analyze.');
      return;
    }

    setIsScanning(true);
    try {
      const chunks = messageInput
        .split(/\n---+\n/)
        .map((c) => c.trim())
        .filter(Boolean);

      const batch: RawInboxMessage[] = chunks.map((chunk, idx) => ({
        id: `custom_${Date.now()}_${idx}`,
        source: inputSource,
        sender: senderInput.trim() || (inputSource === 'email' ? 'Email Sender' : 'Direct Message'),
        body: chunk,
        received_at: new Date().toISOString(),
      }));

      const res = await scanMessages(batch);
      if (res.addedEvents.length === 0) {
        setScanFeedback('No new upcoming meetings, lectures, events, or tasks were detected (or they are already on your calendar).');
      } else {
        setScanFeedback(
          `Added ${res.addedEvents.length} item${res.addedEvents.length === 1 ? '' : 's'} to your calendar and created ${res.createdNotifications.length} inbox notification${res.createdNotifications.length === 1 ? '' : 's'} (${res.source === 'gemini' ? 'Gemini AI' : 'local parser'}).`
        );
        setMessageInput('');
        setSenderInput('');
      }
    } catch (err) {
      setScanError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsScanning(false);
    }
  };

  const handleSyncSamples = async () => {
    setScanError(null);
    setScanFeedback(null);

    if (!anyPermitted) {
      setScanError('Please grant access to Emails or Messages first.');
      return;
    }

    setIsScanning(true);
    try {
      const samples = getSampleEmailsAndMessages(today);
      const res = await scanMessages(samples);
      const skippedNote =
        res.skippedByPermission > 0
          ? ` (${res.skippedByPermission} skipped because that source is not permitted)`
          : '';
      if (res.addedEvents.length === 0) {
        setScanFeedback(`All permitted sample items are already synced to your calendar.${skippedNote}`);
      } else {
        setScanFeedback(
          `Synced ${res.addedEvents.length} upcoming item${res.addedEvents.length === 1 ? '' : 's'} to your calendar and sent ${res.createdNotifications.length} notification${res.createdNotifications.length === 1 ? '' : 's'} to your inbox${skippedNote}.`
        );
      }
    } catch (err) {
      setScanError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsScanning(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setMessageInput((prev) => (prev ? `${prev}\n---\n${text}` : text));
    e.target.value = '';
  };

  const handleCreateManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTitle.trim() || !manualDate) return;
    addManualEvent({
      title: manualTitle.trim(),
      category: manualCategory,
      date: manualDate,
      time: manualTime.trim() ? manualTime.trim() : null,
      location: manualLocation.trim() || null,
      priority: 'medium',
    });
    setManualTitle('');
    setManualTime('');
    setManualLocation('');
    setShowManualForm(false);
  };

  // Calendar grid calculations
  const monthYearLabel = calMonth.toLocaleDateString('en', {
    month: 'long',
    year: 'numeric',
  });
  const daysInMonth = new Date(
    calMonth.getFullYear(),
    calMonth.getMonth() + 1,
    0
  ).getDate();
  const firstDayOffset = (new Date(calMonth.getFullYear(), calMonth.getMonth(), 1).getDay() + 6) % 7;

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const evt of events) {
      const list = map.get(evt.date) || [];
      list.push(evt);
      map.set(evt.date, list);
    }
    return map;
  }, [events]);

  const filteredEvents = useMemo(() => {
    return events.filter((evt) => {
      if (selectedDate && evt.date !== selectedDate) return false;
      if (categoryFilter !== 'all' && evt.category !== categoryFilter) return false;
      return true;
    });
  }, [events, selectedDate, categoryFilter]);

  const upcomingCount = events.filter((e) => !e.done && e.date >= todayIso).length;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 className="title">Inbox &amp; Calendar</h1>
          <p className="sub">
            {upcomingCount} upcoming task{upcomingCount === 1 ? '' : 's'} &amp; event{upcomingCount === 1 ? '' : 's'} · {unreadCount} unread inbox notification{unreadCount === 1 ? '' : 's'}
          </p>
        </div>
        <button className="tx" onClick={() => onNavigate('schedule')}>
          Open Study Schedule
        </button>
      </div>

      {/* 0. Connected Gmail Account */}
      <h2 className="h2" style={{ marginTop: '28px' }}>Connected Gmail</h2>
      <div className="grp">
        {gmailConnection ? (
          <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ flex: 1, minWidth: '220px' }}>
              <div className="nm">
                {gmailConnection.email}
                {gmailConnection.name ? ` (${gmailConnection.name})` : ''}
              </div>
              <div className="mute sm">
                {gmailConnection.mode === 'oauth'
                  ? 'Live Google OAuth connected'
                  : 'Local preview connected'}
                {gmailConnection.last_fetched_at
                  ? ` · Last fetched ${new Date(gmailConnection.last_fetched_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                  : ''}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn"
                style={{ minHeight: '36px', fontSize: '13px', padding: '0 14px' }}
                disabled={isScanning}
                onClick={async () => {
                  setScanError(null);
                  setScanFeedback(null);
                  setIsScanning(true);
                  try {
                    const res = await syncConnectedGmail();
                    setScanFeedback(
                      `Fetched ${res.fetchedCount} mail${res.fetchedCount === 1 ? '' : 's'} from ${gmailConnection.email}: added ${res.addedEvents.length} upcoming item${res.addedEvents.length === 1 ? '' : 's'} to your calendar.`
                    );
                  } catch (err) {
                    setScanError(err instanceof Error ? err.message : String(err));
                  } finally {
                    setIsScanning(false);
                  }
                }}
              >
                {isScanning ? 'Fetching Mails...' : 'Fetch Mails Now'}
              </button>
              <button
                type="button"
                className="tx"
                style={{ fontSize: '13px' }}
                onClick={() => onNavigate('gmail-login')}
              >
                Switch Account
              </button>
              <button
                type="button"
                className="tx"
                style={{ fontSize: '13px' }}
                onClick={disconnectGmailAccount}
              >
                Disconnect
              </button>
            </div>
          </div>
        ) : (
          <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ flex: 1, minWidth: '220px' }}>
              <div className="nm">No Gmail account attached</div>
              <div className="mute sm">
                Sign in with Gmail to attach your email ID to the dashboard and automatically fetch upcoming events and tasks.
              </div>
            </div>
            <button
              type="button"
              className="btn"
              style={{ minHeight: '36px', fontSize: '13px', padding: '0 14px' }}
              onClick={() => onNavigate('gmail-login')}
            >
              Sign in with Gmail
            </button>
          </div>
        )}
      </div>

      {/* 1. Permission & Access Control */}
      <h2 className="h2" style={{ marginTop: '28px' }}>Permissions &amp; Message Access</h2>
      <div className="grp">
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
          <div style={{ flex: 1, minWidth: '220px' }}>
            <div className="nm">Email Access</div>
            <div className="mute sm">
              {emailGranted
                ? 'Permitted: AI can scan your emails for lectures, meetings, events, and deadlines.'
                : settings.email_permission === 'denied'
                ? 'Denied: Emails are not scanned.'
                : 'Permission needed before Meridian reads any email content.'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            {!emailGranted ? (
              <>
                <button
                  className="btn"
                  style={{ minHeight: '36px', fontSize: '13px', padding: '0 14px' }}
                  onClick={() => setPermission('email', 'granted')}
                >
                  Allow Email Access
                </button>
                {settings.email_permission === 'prompt' && (
                  <button
                    className="tx"
                    style={{ fontSize: '13px' }}
                    onClick={() => setPermission('email', 'denied')}
                  >
                    Deny
                  </button>
                )}
              </>
            ) : (
              <button
                className="tx"
                style={{ fontSize: '13px' }}
                onClick={() => setPermission('email', 'denied')}
              >
                Revoke Access
              </button>
            )}
          </div>
        </div>

        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
          <div style={{ flex: 1, minWidth: '220px' }}>
            <div className="nm">Messages &amp; Chat Access</div>
            <div className="mute sm">
              {messagesGranted
                ? 'Permitted: AI can scan your messages for upcoming meetings, events, and tasks.'
                : settings.messages_permission === 'denied'
                ? 'Denied: Messages are not scanned.'
                : 'Permission needed before Meridian reads any chat or SMS messages.'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            {!messagesGranted ? (
              <>
                <button
                  className="btn"
                  style={{ minHeight: '36px', fontSize: '13px', padding: '0 14px' }}
                  onClick={() => setPermission('messages', 'granted')}
                >
                  Allow Messages Access
                </button>
                {settings.messages_permission === 'prompt' && (
                  <button
                    className="tx"
                    style={{ fontSize: '13px' }}
                    onClick={() => setPermission('messages', 'denied')}
                  >
                    Deny
                  </button>
                )}
              </>
            ) : (
              <button
                className="tx"
                style={{ fontSize: '13px' }}
                onClick={() => setPermission('messages', 'denied')}
              >
                Revoke Access
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 2. AI Email & Message Scanner */}
      <h2 className="h2" style={{ marginTop: '28px' }}>AI Inbox Scanner</h2>
      <div className="grp">
        {!anyPermitted ? (
          <div className="row">
            <span className="mute">
              Grant permission to Email or Messages above to enable AI scanning and automatic calendar scheduling.
            </span>
          </div>
        ) : (
          <div className="fld">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
              <div className="seg" style={{ display: 'inline-flex' }}>
                <button
                  type="button"
                  className={inputSource === 'email' ? 'on' : ''}
                  onClick={() => setInputSource('email')}
                >
                  Email
                </button>
                <button
                  type="button"
                  className={inputSource === 'message' ? 'on' : ''}
                  onClick={() => setInputSource('message')}
                >
                  Message
                </button>
              </div>

              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <label className="tx sm" style={{ cursor: 'pointer', padding: '6px 10px', background: 'var(--s2)', borderRadius: '6px' }}>
                  Import .txt / .eml
                  <input
                    type="file"
                    accept=".txt,.eml,.md"
                    onChange={handleFileUpload}
                    style={{ display: 'none' }}
                  />
                </label>
                <button
                  type="button"
                  className="tx sm"
                  style={{ padding: '6px 10px', background: 'var(--s2)', borderRadius: '6px' }}
                  onClick={handleSyncSamples}
                  disabled={isScanning}
                >
                  Sync Sample Emails &amp; Messages
                </button>
              </div>
            </div>

            <input
              type="text"
              placeholder={inputSource === 'email' ? 'Sender (e.g. prof@university.edu)' : 'Sender (e.g. Team Chat, Alex)'}
              value={senderInput}
              onChange={(e) => setSenderInput(e.target.value)}
              style={{ marginBottom: '10px' }}
            />

            <textarea
              rows={4}
              placeholder="Paste one or more emails or messages here (separate multiple messages with --- on its own line). AI will extract upcoming meetings, lectures, events, and tasks with dates and times."
              value={messageInput}
              onChange={(e) => setMessageInput(e.target.value)}
            />

            {scanError && (
              <div style={{ marginTop: '10px', color: '#dc2626', fontSize: '13px' }}>
                {scanError}
              </div>
            )}
            {scanFeedback && (
              <div style={{ marginTop: '10px', color: 'var(--ac)', fontSize: '13px' }}>
                {scanFeedback}
              </div>
            )}

            <div style={{ marginTop: '12px', display: 'flex', gap: '10px', alignItems: 'center' }}>
              <button
                type="button"
                className="btn"
                onClick={handleScanCustom}
                disabled={isScanning}
              >
                {isScanning ? 'Analyzing with AI...' : 'Extract & Add to Calendar'}
              </button>
              {settings.last_synced_at && (
                <span className="mute sm">
                  Last synced: {new Date(settings.last_synced_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 3. Inbox Notifications */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '28px', marginBottom: '10px' }}>
        <h2 className="h2" style={{ margin: 0 }}>
          Inbox Notifications {unreadCount > 0 ? `(${unreadCount} unread)` : ''}
        </h2>
        {unreadCount > 0 && (
          <button className="tx sm" onClick={markAllRead}>
            Mark all read
          </button>
        )}
      </div>
      <div className="grp">
        {notifications.length === 0 ? (
          <div className="row mute">
            No notifications yet. When AI detects upcoming meetings, lectures, events, or tasks, notifications will appear here.
          </div>
        ) : (
          notifications.slice(0, 12).map((notif) => (
            <div
              key={notif.id}
              className="row"
              style={{
                alignItems: 'flex-start',
                gap: '12px',
                opacity: notif.read ? 0.72 : 1,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  marginTop: '8px',
                  flex: 'none',
                  background: notif.read ? 'transparent' : 'var(--ac)',
                  border: notif.read ? '1px solid var(--mute)' : 'none',
                }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="nm">{notif.title}</div>
                <div className="mute sm" style={{ marginTop: '2px' }}>{notif.body}</div>
              </div>
              <div style={{ display: 'flex', gap: '8px', flex: 'none' }}>
                {notif.event_date && (
                  <button
                    className="tx sm"
                    onClick={() => {
                      setSelectedDate(notif.event_date || null);
                      const parts = (notif.event_date || '').split('-').map(Number);
                      if (parts.length === 3) {
                        setCalMonth(new Date(parts[0], parts[1] - 1, 1));
                      }
                      if (!notif.read) markRead(notif.id);
                    }}
                  >
                    View date
                  </button>
                )}
                {!notif.read && (
                  <button className="tx sm" onClick={() => markRead(notif.id)}>
                    Mark read
                  </button>
                )}
                <button className="tx sm" onClick={() => dismissNotif(notif.id)}>
                  Dismiss
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* 4. Inbuilt Calendar & Upcoming Tasks/Events */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '32px', marginBottom: '10px', flexWrap: 'wrap', gap: '10px' }}>
        <h2 className="h2" style={{ margin: 0 }}>Inbuilt Calendar</h2>
        <button
          className="tx sm"
          onClick={() => setShowManualForm(!showManualForm)}
        >
          {showManualForm ? 'Cancel' : 'Add Event / Task'}
        </button>
      </div>

      {showManualForm && (
        <form onSubmit={handleCreateManual} className="grp" style={{ marginBottom: '16px' }}>
          <div className="fld" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <input
              type="text"
              placeholder="Title (e.g. Linear Algebra Lecture)"
              value={manualTitle}
              onChange={(e) => setManualTitle(e.target.value)}
              required
            />
            <select
              value={manualCategory}
              onChange={(e) => setManualCategory(e.target.value as CalendarEventCategory)}
            >
              <option value="meeting">Meeting</option>
              <option value="lecture">Lecture</option>
              <option value="event">Event</option>
              <option value="task">Task</option>
            </select>
            <input
              type="date"
              value={manualDate}
              onChange={(e) => setManualDate(e.target.value)}
              required
            />
            <input
              type="time"
              value={manualTime}
              onChange={(e) => setManualTime(e.target.value)}
              aria-label="Event time (optional)"
            />
            <input
              type="text"
              placeholder="Location or link (optional)"
              value={manualLocation}
              onChange={(e) => setManualLocation(e.target.value)}
              style={{ gridColumn: '1 / -1' }}
            />
            <div style={{ gridColumn: '1 / -1' }}>
              <button type="submit" className="btn">
                Save to Calendar
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Month Grid */}
      <div className="grp">
        <div className="dn" style={{ padding: '12px 16px 0' }}>
          <button
            className="tx"
            onClick={() =>
              setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1))
            }
          >
            Prev
          </button>
          <span className="nm">{monthYearLabel}</span>
          <button
            className="tx"
            onClick={() =>
              setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1))
            }
          >
            Next
          </button>
        </div>

        <div className="cal">
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
            <span key={i} className="mute sm" style={{ textAlign: 'center' }}>
              {d}
            </span>
          ))}

          {Array.from({ length: firstDayOffset }, (_, i) => (
            <span key={`empty-${i}`} />
          ))}

          {Array.from({ length: daysInMonth }, (_, idx) => {
            const dayNum = idx + 1;
            const iso = formatLocalIsoDate(
              new Date(calMonth.getFullYear(), calMonth.getMonth(), dayNum)
            );
            const dayEvents = eventsByDate.get(iso) || [];
            const isToday = iso === todayIso;
            const isSelected = iso === selectedDate;
            const fillRatio = Math.min(1, dayEvents.length / 4);

            return (
              <button
                key={iso}
                type="button"
                className={`mc ${isToday ? 'td' : ''}`}
                style={
                  isSelected
                    ? { outline: '2px solid var(--ac)', outlineOffset: '-2px' }
                    : undefined
                }
                onClick={() => setSelectedDate(isSelected ? null : iso)}
                title={
                  dayEvents.length > 0
                    ? dayEvents.map((e) => `${e.time ? formatTime12Hr(e.time) + ' ' : ''}${e.title}`).join('\n')
                    : 'No events'
                }
              >
                <b>{dayNum}</b>
                {dayEvents.length > 0 && (
                  <em style={{ fontSize: '10px', color: 'var(--ac)', fontStyle: 'normal' }}>
                    {dayEvents.length}
                  </em>
                )}
                <i style={{ transform: `scaleX(${fillRatio})` }} />
              </button>
            );
          })}
        </div>
      </div>

      {/* Category Filter & Selected Day Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '20px', flexWrap: 'wrap', gap: '10px' }}>
        <div className="seg" style={{ display: 'inline-flex' }}>
          {(['all', 'meeting', 'lecture', 'event', 'task'] as const).map((cat) => (
            <button
              key={cat}
              className={categoryFilter === cat ? 'on' : ''}
              onClick={() => setCategoryFilter(cat)}
            >
              {cat === 'all' ? 'All' : `${CATEGORY_LABELS[cat]}s`}
            </button>
          ))}
        </div>

        {selectedDate && (
          <button className="tx sm" onClick={() => setSelectedDate(null)}>
            Showing {selectedDate} · Show all dates
          </button>
        )}
      </div>

      {/* Chronological Agenda List */}
      <div className="grp" style={{ marginTop: '12px' }}>
        {filteredEvents.length === 0 ? (
          <div className="row mute">
            {selectedDate
              ? `No upcoming items scheduled for ${selectedDate}.`
              : 'Your calendar is clear. Scan emails or messages above to populate upcoming meetings, lectures, events, and tasks.'}
          </div>
        ) : (
          filteredEvents.map((evt) => (
            <div
              key={evt.id}
              className="row"
              style={{
                alignItems: 'flex-start',
                gap: '12px',
                opacity: evt.done ? 0.55 : 1,
              }}
            >
              <button
                type="button"
                className={`ck ${evt.done ? 'on' : ''}`}
                aria-label={`Mark ${evt.title} as ${evt.done ? 'incomplete' : 'complete'}`}
                onClick={() => toggleDone(evt.id)}
                style={{ marginTop: '2px' }}
              />
              <div style={{ width: '112px', flex: 'none' }}>
                <div className="sm" style={{ fontWeight: 600 }}>{evt.date}</div>
                <div className="mute sm">{formatTime12Hr(evt.time)}</div>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span className="nm" style={{ textDecoration: evt.done ? 'line-through' : 'none' }}>
                    {evt.title}
                  </span>
                  <span
                    className="sm"
                    style={{
                      padding: '1px 8px',
                      borderRadius: '99px',
                      background: 'var(--s2)',
                      fontSize: '11px',
                      textTransform: 'uppercase',
                    }}
                  >
                    {CATEGORY_LABELS[evt.category]}
                  </span>
                  {evt.priority === 'high' && (
                    <span
                      className="sm"
                      style={{
                        padding: '1px 8px',
                        borderRadius: '99px',
                        background: 'rgba(239, 68, 68, 0.14)',
                        color: '#dc2626',
                        fontSize: '11px',
                        fontWeight: 600,
                      }}
                    >
                      High Priority
                    </span>
                  )}
                </div>
                <div className="mute sm" style={{ marginTop: '3px' }}>
                  {evt.location ? `${evt.location} · ` : ''}
                  Source: {evt.source_type}{evt.source_sender ? ` (${evt.source_sender})` : ''}
                </div>
                {evt.summary && (
                  <div className="mute sm" style={{ marginTop: '3px' }}>
                    {evt.summary}
                  </div>
                )}
              </div>
              <button
                type="button"
                className="tx sm"
                onClick={() => removeEvent(evt.id)}
              >
                Remove
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

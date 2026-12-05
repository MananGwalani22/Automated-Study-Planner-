import React, { useState } from 'react';
import { useTopics } from '../../hooks/useTopics.ts';
import { useAuth } from '../../hooks/useAuth.ts';
import { generatePlan, ScheduledDay, ScheduledBlock } from '../../lib/scheduler.ts';
import { ViewKey } from '../../lib/types.ts';
import { getStoredScreenTime } from '../../lib/screentime.ts';
import { useInbox } from '../../hooks/useInbox.ts';
import { formatLocalIsoDate, formatTime12Hr } from '../../lib/inbox.ts';

interface ScheduleViewProps {
  onNavigate: (view: ViewKey) => void;
  onSelectTopicForFocus: (topicId: string) => void;
}

type ScheduleMode = 'day' | 'week' | 'month';

export const ScheduleView: React.FC<ScheduleViewProps> = ({
  onNavigate,
  onSelectTopicForFocus,
}) => {
  const { topics } = useTopics();
  const { profile } = useAuth();
  const { events: calendarEvents } = useInbox(profile?.id || 'guest');

  const [mode, setMode] = useState<ScheduleMode>('day');
  const [selectedDayIndex, setSelectedDayIndex] = useState(0);

  if (topics.length === 0 && calendarEvents.length === 0) {
    return (
      <div>
        <h1 className="title">Schedule</h1>
        <div className="grp" style={{ marginTop: '22px' }}>
          <div className="row" style={{ padding: '20px 16px', flexWrap: 'wrap' }}>
            <span className="mute" style={{ flex: 1 }}>
              Add your topics and your full plan appears here.
            </span>
            <button className="btn" onClick={() => onNavigate('plan')}>
              Add topics
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Days until exam
  const calculateDaysLeft = (): number => {
    if (profile?.exam_date) {
      const diffMs = new Date(profile.exam_date).getTime() - Date.now();
      return Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
    }
    return 14;
  };

  const daysLeft = calculateDaysLeft();
  const openTopics = topics.filter((t) => !t.done);

  // Compute total logged today across topics
  const loggedTodayMinutes = topics.reduce((acc, t) => acc + (t.logged_minutes || 0), 0) % 480;

  const screenTime = getStoredScreenTime(profile?.id || 'guest');
  const fatigueReduction = screenTime.permission === 'granted' ? screenTime.workload_reduction_pct / 100 : 0;

  const parseTimeMins = (timeStr?: string | null): number | undefined => {
    if (!timeStr) return undefined;
    const parts = timeStr.split(':').map((x) => parseInt(x, 10));
    return (parts[0] || 0) * 60 + (parts[1] || 0);
  };

  const hasCommitments = Boolean(profile?.work_start && profile?.work_end);
  const isBurnoutGuardActive = profile?.burnout_guard_enabled ?? true;

  const plan = generatePlan({
    topics,
    dailyHours: profile?.daily_hours || 4,
    peakHour: profile?.peak_hour || 20,
    hardInPeak: profile?.hard_in_peak ?? true,
    daysUntilExam: daysLeft,
    loggedTodayMinutes,
    burnoutGuard: isBurnoutGuardActive && hasCommitments,
    workStartMinutes: parseTimeMins(profile?.work_start),
    workEndMinutes: parseTimeMins(profile?.work_end),
    workDays: profile?.work_days,
    maxWeekdayHours: profile?.daily_hours ? Math.min(profile.daily_hours, 3.0) : 2.5,
    screenTimeFatigueReduction: fatigueReduction,
  });

  const numDays = plan.days.length;
  const activeIndex = Math.min(selectedDayIndex, numDays - 1);
  const avgHoursPerDay = (
    plan.days.reduce((acc, d) => acc + d.totalMins, 0) /
    (numDays || 1) /
    60
  ).toFixed(1);

  const formatTime12 = (minutesFromMidnight: number) => {
    const h = Math.floor(minutesFromMidnight / 60);
    const m = minutesFromMidnight % 60;
    const hour12 = ((h + 11) % 12) + 1;
    const ampm = h < 12 ? 'AM' : 'PM';
    return `${hour12}:${String(m).padStart(2, '0')} ${ampm}`;
  };

  const formatDateLabel = (d: Date) =>
    d.toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short' });

  // Renders the study and review blocks + calendar events for a given day
  const renderDayBlocks = (day: ScheduledDay, dayIdx: number) => {
    const dayIso = formatLocalIsoDate(day.date);
    const dayEvents = calendarEvents.filter((e) => e.date === dayIso);

    if (day.blocks.length === 0 && dayEvents.length === 0) {
      return <div className="row mute">Nothing planned. Rest up.</div>;
    }

    return (
      <>
        {dayEvents.map((evt) => (
          <div
            key={evt.id}
            className="row"
            style={{
              borderLeft: '3px solid var(--ac)',
              opacity: evt.done ? 0.55 : 1,
            }}
          >
            <div className="sm" style={{ width: '78px', flex: 'none', color: 'var(--ac)', fontWeight: 600 }}>
              {evt.time ? formatTime12Hr(evt.time) : 'All day'}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="nm" style={{ textDecoration: evt.done ? 'line-through' : 'none' }}>
                {evt.title}
              </div>
              <div className="mute sm">
                {evt.category.charAt(0).toUpperCase() + evt.category.slice(1)}
                {evt.location ? ` · ${evt.location}` : ''}
                {evt.source_sender ? ` · From ${evt.source_sender}` : ''}
              </div>
            </div>
            <button className="tx sm" onClick={() => onNavigate('inbox')}>
              Inbox
            </button>
          </div>
        ))}
        {day.blocks.map((b: ScheduledBlock, k: number) => {
      const prevBlock = day.blocks[k - 1];
      const gap = prevBlock
        ? b.startMinutes - prevBlock.startMinutes - prevBlock.mins
        : 0;

      return (
        <React.Fragment key={`${b.topic.id}-${b.startMinutes}-${k}`}>
          {gap >= 15 && (
            <div className="row mute sm" style={{ minHeight: '36px' }}>
              {gap <= 30 ? `Break · ${gap} min` : `Free · ${(gap / 60).toFixed(1)} h`}
            </div>
          )}
          <div className="row">
            <div className="sm mute" style={{ width: '78px', flex: 'none' }}>
              {formatTime12(b.startMinutes)}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="nm">{b.topic.name}</div>
              <div className="mute sm">
                {b.mins} min ·{' '}
                {b.kind === 'review'
                  ? b.tag
                  : ['Easy', 'Medium', 'Hard'][b.topic.difficulty - 1]}
                {b.hard ? ' · Best hour' : ''}
              </div>
            </div>
            {dayIdx === 0 && (
              <button
                className="tx"
                onClick={() => {
                  onSelectTopicForFocus(b.topic.id);
                  onNavigate('focus');
                }}
              >
                Start
              </button>
            )}
          </div>
        </React.Fragment>
      );
    })}
      </>
    );
  };

  return (
    <div>
      <h1 className="title">Your schedule</h1>
      <p className="sub">
        {openTopics.length} topic{openTopics.length === 1 ? '' : 's'} over {numDays} day
        {numDays === 1 ? '' : 's'}, about {avgHoursPerDay} h a day, with 1, 3 and 7 day reviews built in.
        {plan.left > 0 && (
          <span style={{ color: 'var(--ac)', fontWeight: 600 }}>
            {` ${plan.left} won’t fit before the exam, so add study time or trim topics.`}
          </span>
        )}
      </p>

      {hasCommitments && isBurnoutGuardActive && (
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '12px',
            fontWeight: 500,
            background: 'var(--s2)',
            color: 'var(--ink)',
            padding: '3px 10px',
            borderRadius: '99px',
            marginTop: '4px',
            marginBottom: '10px',
            border: '1px solid var(--bdr)',
          }}
        >
          <span>Burnout Guard: Study scheduled outside your commitment hours ({profile?.work_start} – {profile?.work_end})</span>
        </div>
      )}

      {/* View Switcher: Day / 7 days / Month */}
      <div className="ctr" style={{ justifyContent: 'flex-start', marginTop: '20px' }}>
        <div className="seg">
          <button
            className={mode === 'day' ? 'on' : ''}
            onClick={() => setMode('day')}
          >
            Day
          </button>
          <button
            className={mode === 'week' ? 'on' : ''}
            onClick={() => setMode('week')}
          >
            7 days
          </button>
          <button
            className={mode === 'month' ? 'on' : ''}
            onClick={() => setMode('month')}
          >
            Month
          </button>
        </div>
      </div>

      {/* Day Mode */}
      {mode === 'day' && plan.days[activeIndex] && (
        <>
          <div className="dn">
            <button
              className="tx"
              disabled={activeIndex === 0}
              onClick={() => setSelectedDayIndex((prev) => Math.max(0, prev - 1))}
            >
              ‹ Prev
            </button>
            <span className="nm">
              {activeIndex === 0 ? 'Today' : formatDateLabel(plan.days[activeIndex].date)} ·{' '}
              {(plan.days[activeIndex].totalMins / 60).toFixed(1)} h
            </span>
            <button
              className="tx"
              disabled={activeIndex >= numDays - 1}
              onClick={() => setSelectedDayIndex((prev) => Math.min(numDays - 1, prev + 1))}
            >
              Next ›
            </button>
          </div>

          <div className="grp">
            {renderDayBlocks(plan.days[activeIndex], activeIndex)}
          </div>
        </>
      )}

      {/* 7 Days Mode */}
      {mode === 'week' && (
        <div style={{ marginTop: '16px' }}>
          {plan.days.slice(0, 7).map((d, k) => (
            <div key={d.date.toISOString()} style={{ marginBottom: '24px' }}>
              <h2 className="h2">
                {k === 0 ? 'Today' : formatDateLabel(d.date)} · {(d.totalMins / 60).toFixed(1)} h
              </h2>
              <div className="grp">{renderDayBlocks(d, k)}</div>
            </div>
          ))}
        </div>
      )}

      {/* Month Mode */}
      {mode === 'month' && (
        <div style={{ marginTop: '20px' }}>
          <div className="grp">
            <div className="cal">
              {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((dayHeader, idx) => (
                <span key={idx} className="mute sm" style={{ textAlign: 'center' }}>
                  {dayHeader}
                </span>
              ))}

              {/* Offset days before the first day of plan */}
              {Array.from(
                { length: (plan.days[0].date.getDay() + 6) % 7 },
                (_, i) => (
                  <span key={`empty-${i}`} />
                )
              )}

              {/* Days grid */}
              {plan.days.slice(0, 30).map((d, k) => {
                const maxDaily = (profile?.daily_hours || 4) * 60;
                const progressRatio = Math.min(1, d.totalMins / maxDaily);
                const isToday = k === 0;
                const dayIso = formatLocalIsoDate(d.date);
                const dayEvents = calendarEvents.filter((e) => e.date === dayIso);

                return (
                  <button
                    key={d.date.toISOString()}
                    className={`mc ${isToday ? 'td' : ''}`}
                    onClick={() => {
                      setSelectedDayIndex(k);
                      setMode('day');
                    }}
                    title={[
                      ...dayEvents.map((e) => `${e.time ? formatTime12Hr(e.time) + ' ' : ''}${e.title}`),
                      ...d.blocks.map((b) => b.topic.name),
                    ].join(', ') || 'No study'}
                    aria-label={formatDateLabel(d.date)}
                  >
                    <b>{d.date.getDate()}</b>
                    {dayEvents.length > 0 && (
                      <em style={{ fontSize: '10px', color: 'var(--ac)', fontStyle: 'normal' }}>
                        {dayEvents.length} evt
                      </em>
                    )}
                    <i style={{ transform: `scaleX(${progressRatio})` }} />
                  </button>
                );
              })}

              {/* Exam indicator tile */}
              {daysLeft <= 30 && (
                <span className="mc ex">
                  <b>{new Date(Date.now() + daysLeft * 864e5).getDate()}</b>
                  <em>Exam</em>
                </span>
              )}
            </div>
          </div>
          <p className="mute sm" style={{ marginTop: '12px' }}>
            Tap a day for its detailed plan. Bars show how full each day is.
          </p>
        </div>
      )}
    </div>
  );
};

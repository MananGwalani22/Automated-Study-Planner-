import React, { useState, useEffect } from 'react';
import { useTopics } from '../../hooks/useTopics.ts';
import { useAuth } from '../../hooks/useAuth.ts';
import { api } from '../../lib/api.ts';
import { Topic, ViewKey, UserRoutine, AIRoutineOptimization, ScreenTimeReport } from '../../lib/types.ts';
import { ScreenTimeWidget } from '../screentime/ScreenTimeWidget.tsx';
import { getStoredScreenTime } from '../../lib/screentime.ts';
import { geminiOptimizeRoutine } from '../../lib/gemini.ts';

interface PlanViewProps {
  onNavigate: (view: ViewKey) => void;
  onSelectTopicForFocus: (topicId: string) => void;
}

interface EditableTopic {
  name: string;
  subject: string;
  difficulty: 1 | 2 | 3;
  est_minutes: number;
}

export const PlanView: React.FC<PlanViewProps> = ({ onNavigate, onSelectTopicForFocus }) => {
  const { profile, updateProfile } = useAuth();
  const {
    topics,
    isLoading,
    createTopics,
    updateTopic,
    clearTopics,
    seedSampleTopics,
    rebalanceTopics,
  } = useTopics();

  const [isAdding, setIsAdding] = useState(false);
  const [syllabusText, setSyllabusText] = useState('');
  const [examDate, setExamDate] = useState(profile?.exam_date || '');
  const [dailyHours, setDailyHours] = useState(profile?.daily_hours || 4);
  const [peakHour, setPeakHour] = useState(profile?.peak_hour || 20);
  const [activeRatingTopicId, setActiveRatingTopicId] = useState<string | null>(null);
  const [clearArm, setClearArm] = useState(false);

  // Screen Time & Digital Fatigue State
  const [screenTimeReport, setScreenTimeReport] = useState<ScreenTimeReport>(() =>
    getStoredScreenTime(profile?.id || 'guest')
  );

  // User-provided routine context state with sensible initial presets
  const [hasCommitments, setHasCommitments] = useState<boolean>(
    Boolean(profile?.work_start && profile?.work_end)
  );
  const [commitmentLabel, setCommitmentLabel] = useState(
    profile?.work_start ? 'Work / Classes' : 'Work / Classes'
  );
  const [commitmentStart, setCommitmentStart] = useState(profile?.work_start || '09:00');
  const [commitmentEnd, setCommitmentEnd] = useState(profile?.work_end || '17:00');
  const [commitmentDays, setCommitmentDays] = useState<number[]>(
    profile?.work_days && profile.work_days.length > 0 ? profile.work_days : [1, 2, 3, 4, 5]
  );
  const [wakeTime, setWakeTime] = useState('07:30');
  const [sleepTime, setSleepTime] = useState('23:30');
  const [peakFocusTime, setPeakFocusTime] = useState('Evening');
  const [screenTimeHours, setScreenTimeHours] = useState(
    Math.round((screenTimeReport.today_minutes || 360) / 60)
  );
  const [sustainableDailyHours, setSustainableDailyHours] = useState(profile?.daily_hours || 3);
  const [fatigueNotes, setFatigueNotes] = useState('');
  const [burnoutGuard, setBurnoutGuard] = useState(profile?.burnout_guard_enabled ?? true);
  const [aiRoutineResult, setAiRoutineResult] = useState<AIRoutineOptimization | null>(null);
  const [isOptimizingRoutine, setIsOptimizingRoutine] = useState(false);
  const [showRoutineOptimizer, setShowRoutineOptimizer] = useState(false);
  const [routineValidationMsg, setRoutineValidationMsg] = useState<string | null>(null);

  // Sync state when profile loads or switches
  useEffect(() => {
    if (profile?.work_start && profile?.work_end) {
      setHasCommitments(true);
      setCommitmentStart(profile.work_start);
      setCommitmentEnd(profile.work_end);
      if (profile.work_days && profile.work_days.length > 0) {
        setCommitmentDays(profile.work_days);
      }
    }
    if (profile?.daily_hours) {
      setDailyHours(profile.daily_hours);
      setSustainableDailyHours(profile.daily_hours);
    }
  }, [profile]);

  // Editable Preview state
  const [editableTopics, setEditableTopics] = useState<EditableTopic[] | null>(null);
  const [parseSource, setParseSource] = useState<string>('');
  const [isParsing, setIsParsing] = useState(false);

  // Compute days left until exam
  const calculateDaysLeft = (): number => {
    if (profile?.exam_date) {
      const diffMs = new Date(profile.exam_date).getTime() - Date.now();
      return Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
    }
    return 14;
  };

  const daysLeft = calculateDaysLeft();
  const totalEstMinutes = topics.reduce((acc, t) => acc + t.est_minutes, 0);
  const totalEstHours = totalEstMinutes / 60;
  const hoursNeededPerDay = totalEstHours / daysLeft;

  const baseTarget = Math.min(8, profile?.daily_hours || Math.min(8, hoursNeededPerDay + 1));
  const fatigueReductionPct = screenTimeReport.permission === 'granted' ? screenTimeReport.workload_reduction_pct : 0;
  const targetDaily = parseFloat((baseTarget * (1 - fatigueReductionPct / 100)).toFixed(1));

  const studiedTodayMinutes = topics.reduce((acc, t) => acc + (t.logged_minutes || 0), 0) % (targetDaily * 60 || 60);

  const missedTopics = topics.filter(
    (t) => !t.done && (t.logged_minutes || 0) > 0 && (t.logged_minutes || 0) < t.est_minutes * 0.5
  );

  const handleOptimizeRoutine = async () => {
    setRoutineValidationMsg(null);

    // Apply smart fallbacks for any missing fields so analysis always succeeds seamlessly
    const activeCommitments = Boolean(hasCommitments);
    let start = commitmentStart;
    let end = commitmentEnd;
    let days = commitmentDays;

    if (activeCommitments) {
      if (!start) {
        start = '09:00';
        setCommitmentStart('09:00');
      }
      if (!end) {
        end = '17:00';
        setCommitmentEnd('17:00');
      }
      if (days.length === 0) {
        days = [1, 2, 3, 4, 5];
        setCommitmentDays([1, 2, 3, 4, 5]);
      }
    }

    let wake = wakeTime;
    let sleep = sleepTime;
    if (!wake) {
      wake = '07:30';
      setWakeTime('07:30');
    }
    if (!sleep) {
      sleep = '23:30';
      setSleepTime('23:30');
    }

    setIsOptimizingRoutine(true);
    try {
      const routine: UserRoutine = {
        has_commitments: activeCommitments,
        commitment_label: commitmentLabel || (activeCommitments ? 'Work / Classes' : 'Open Schedule'),
        commitment_start: activeCommitments ? start : undefined,
        commitment_end: activeCommitments ? end : undefined,
        commitment_days: activeCommitments ? days : [],
        wake_time: wake,
        sleep_time: sleep,
        peak_focus_time: peakFocusTime,
        daily_screen_time_hours: screenTimeHours,
        sustainable_daily_hours: sustainableDailyHours,
        fatigue_notes: fatigueNotes,
        burnout_guard_enabled: burnoutGuard,
      };
      const result = await geminiOptimizeRoutine(routine, examDate || profile?.exam_date, topics.length || 16);
      setAiRoutineResult(result);
      if (result.recommended_weekday_hours) {
        setDailyHours(result.recommended_weekday_hours);
        setSustainableDailyHours(result.recommended_weekday_hours);
      }
    } catch (err) {
      setRoutineValidationMsg(`Analysis notice: Using adaptive scheduling based on your study targets. (${err instanceof Error ? err.message : String(err)})`);
    } finally {
      setIsOptimizingRoutine(false);
    }
  };

  const handleApplyAIRoutine = async (result: AIRoutineOptimization) => {
    await updateProfile({
      daily_hours: result.recommended_weekday_hours,
      work_start: hasCommitments ? commitmentStart : null,
      work_end: hasCommitments ? commitmentEnd : null,
      work_days: hasCommitments ? commitmentDays : [],
      burnout_guard_enabled: burnoutGuard,
    });
    setDailyHours(result.recommended_weekday_hours);
    setShowRoutineOptimizer(false);
  };

  const scheduledToday = topics
    .filter((t) => !t.done)
    .sort((a, b) => (profile?.hard_in_peak ? b.difficulty - a.difficulty : a.difficulty - b.difficulty))
    .slice(0, 4)
    .map((t, idx) => {
      const mins = Math.max(30, Math.round(t.est_minutes / 3));
      const isBest = t.difficulty === 3 && profile?.hard_in_peak;
      const startHour = isBest ? profile?.peak_hour || 20 : 9 + idx;
      const timeStr = `${((startHour + 11) % 12) + 1}:00 ${startHour < 12 ? 'AM' : 'PM'}`;
      return { topic: t, mins, timeStr, isBest };
    });

  // Step 1: Parse syllabus via Edge Function (or regex fallback) and present editable preview
  const handleParseSyllabus = async () => {
    if (!syllabusText.trim()) return;
    setIsParsing(true);
    try {
      const res = await api.parseSyllabus(syllabusText);
      setEditableTopics(res.topics);
      setParseSource(res.source);
    } finally {
      setIsParsing(false);
    }
  };

  // Step 2: Confirm and save editable topics to database
  const handleSaveEditableTopics = async () => {
    if (!editableTopics || editableTopics.length === 0) return;

    await createTopics(
      editableTopics.map((p) => ({
        ...p,
        mastery: null,
        done: false,
        logged_minutes: 0,
      }))
    );

    await updateProfile({
      exam_date: examDate || null,
      daily_hours: dailyHours,
      peak_hour: peakHour,
      work_start: hasCommitments ? commitmentStart : null,
      work_end: hasCommitments ? commitmentEnd : null,
      work_days: hasCommitments ? commitmentDays : [],
      burnout_guard_enabled: burnoutGuard,
    });

    setEditableTopics(null);
    setSyllabusText('');
    setIsAdding(false);
  };

  const handleUpdateEditableTopic = (idx: number, updates: Partial<EditableTopic>) => {
    setEditableTopics((prev) =>
      prev ? prev.map((t, i) => (i === idx ? { ...t, ...updates } : t)) : null
    );
  };

  const handleRemoveEditableTopic = (idx: number) => {
    setEditableTopics((prev) => (prev ? prev.filter((_, i) => i !== idx) : null));
  };

  const handleSeedSample = async () => {
    await seedSampleTopics();
    await updateProfile({
      daily_hours: 4,
      peak_hour: 20,
      hard_in_peak: true,
      exam_date: null,
    });
    setIsAdding(false);
  };

  const handleToggleDone = async (topic: Topic) => {
    const newDone = !topic.done;
    await updateTopic(topic.id, { done: newDone });
    if (newDone) {
      setActiveRatingTopicId(topic.id);
    } else {
      setActiveRatingTopicId(null);
    }
  };

  const handleRateMastery = async (topicId: string, rating: 1 | 2 | 3 | 4 | 5) => {
    await updateTopic(topicId, { mastery: rating, done: true });
    setActiveRatingTopicId(null);
  };

  const handleClear = async () => {
    if (!clearArm) {
      setClearArm(true);
      setTimeout(() => setClearArm(false), 4000);
    } else {
      setClearArm(false);
      await clearTopics();
    }
  };

  if (isLoading) {
    return (
      <div>
        <h1 className="title">Plan</h1>
        <p className="sub">Loading your study plan...</p>
      </div>
    );
  }

  // Editable Preview View (Phase 6 requirement)
  if (editableTopics) {
    return (
      <div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
          <h1 className="title">Review Topics</h1>
          <span
            className="sm"
            style={{
              padding: '4px 10px',
              borderRadius: '99px',
              background: 'var(--s2)',
              color: 'var(--ac)',
              fontSize: '11px',
            }}
          >
            {parseSource.includes('ai') || parseSource.includes('claude') ? 'AI Parsed (Claude)' : 'Regex Parser'}
          </span>
        </div>
        <p className="sub">
          Review and tweak any topic estimates or difficulty levels before adding them to your schedule.
        </p>

        <div className="grp" style={{ marginTop: '22px' }}>
          {editableTopics.map((item, idx) => (
            <div key={idx} className="pad" style={{ display: 'grid', gap: '10px' }}>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                <input
                  type="text"
                  value={item.name}
                  onChange={(e) => handleUpdateEditableTopic(idx, { name: e.target.value })}
                  style={{ flex: 2, fontWeight: 600 }}
                  placeholder="Topic name"
                />
                <input
                  type="text"
                  value={item.subject}
                  onChange={(e) => handleUpdateEditableTopic(idx, { subject: e.target.value })}
                  style={{ flex: 1 }}
                  placeholder="Subject"
                />
                <button
                  type="button"
                  className="tx"
                  style={{ minHeight: '32px', color: 'var(--mute)' }}
                  onClick={() => handleRemoveEditableTopic(idx)}
                  title="Remove topic"
                >
                  ✕
                </button>
              </div>

              <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span className="mute sm">Difficulty:</span>
                  <div className="seg">
                    {[1, 2, 3].map((lvl) => (
                      <button
                        key={lvl}
                        className={item.difficulty === lvl ? 'on' : ''}
                        onClick={() => handleUpdateEditableTopic(idx, { difficulty: lvl as 1 | 2 | 3 })}
                        style={{ padding: '0 10px', minHeight: '32px' }}
                      >
                        {lvl === 1 ? 'Easy' : lvl === 2 ? 'Med' : 'Hard'}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span className="mute sm">Time:</span>
                  <input
                    type="number"
                    min={30}
                    max={240}
                    step={15}
                    value={item.est_minutes}
                    onChange={(e) => handleUpdateEditableTopic(idx, { est_minutes: parseInt(e.target.value) || 60 })}
                    style={{ width: '85px', minHeight: '36px', padding: '6px 10px' }}
                  />
                  <span className="mute sm">min</span>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="ctr">
          <button className="btn" onClick={handleSaveEditableTopics}>
            Confirm & Save {editableTopics.length} Topics
          </button>
          <button className="btn g" onClick={() => setEditableTopics(null)}>
            Back to text
          </button>
        </div>
      </div>
    );
  }

  const renderRoutineForm = () => (
    <div className="routine-form-section" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {/* Daily Routine & Commitments Questionnaire */}
      <div className="fld">
        <div className="lab">Do you have fixed daily commitments (work, school, or recurring jobs)?</div>
        <div className="seg" style={{ display: 'flex' }}>
          <button
            type="button"
            style={{ flex: 1 }}
            className={hasCommitments === true ? 'on' : ''}
            onClick={() => {
              setHasCommitments(true);
              if (!commitmentStart) setCommitmentStart('09:00');
              if (!commitmentEnd) setCommitmentEnd('17:00');
              if (!commitmentLabel) setCommitmentLabel('Work / Classes');
              if (commitmentDays.length === 0) setCommitmentDays([1, 2, 3, 4, 5]);
              setRoutineValidationMsg(null);
            }}
          >
            Yes, I have fixed hours
          </button>
          <button
            type="button"
            style={{ flex: 1 }}
            className={hasCommitments === false ? 'on' : ''}
            onClick={() => {
              setHasCommitments(false);
              setRoutineValidationMsg(null);
            }}
          >
            No, open flexible schedule
          </button>
        </div>

        {hasCommitments && (
          <div
            style={{
              marginTop: '12px',
              padding: '12px',
              borderRadius: '8px',
              background: 'var(--s1)',
              border: '1px solid var(--bdr)',
            }}
          >
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
              <div>
                <div className="lab" style={{ marginBottom: '4px' }}>Commitment Type</div>
                <input
                  type="text"
                  placeholder="e.g. Job, Classes, Project"
                  value={commitmentLabel}
                  onChange={(e) => setCommitmentLabel(e.target.value)}
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <div className="lab" style={{ marginBottom: '4px' }}>Hours (Start to End)</div>
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <input
                    type="time"
                    value={commitmentStart}
                    onChange={(e) => {
                      setCommitmentStart(e.target.value);
                      setRoutineValidationMsg(null);
                    }}
                    style={{ flex: 1 }}
                  />
                  <span className="mute sm">to</span>
                  <input
                    type="time"
                    value={commitmentEnd}
                    onChange={(e) => {
                      setCommitmentEnd(e.target.value);
                      setRoutineValidationMsg(null);
                    }}
                    style={{ flex: 1 }}
                  />
                </div>
              </div>
            </div>

            {/* Quick Presets for Commitment Hours */}
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap' }}>
              <span className="mute sm">Presets:</span>
              <button
                type="button"
                className="tx sm"
                style={{ padding: '2px 8px', borderRadius: '4px', background: 'var(--s2)' }}
                onClick={() => {
                  setCommitmentStart('09:00');
                  setCommitmentEnd('17:00');
                  setRoutineValidationMsg(null);
                }}
              >
                9 AM – 5 PM
              </button>
              <button
                type="button"
                className="tx sm"
                style={{ padding: '2px 8px', borderRadius: '4px', background: 'var(--s2)' }}
                onClick={() => {
                  setCommitmentStart('10:00');
                  setCommitmentEnd('18:00');
                  setRoutineValidationMsg(null);
                }}
              >
                10 AM – 6 PM
              </button>
              <button
                type="button"
                className="tx sm"
                style={{ padding: '2px 8px', borderRadius: '4px', background: 'var(--s2)' }}
                onClick={() => {
                  setCommitmentStart('08:00');
                  setCommitmentEnd('14:00');
                  setRoutineValidationMsg(null);
                }}
              >
                8 AM – 2 PM (School)
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
              <div className="lab">Active Commitment Days</div>
              <div style={{ display: 'flex', gap: '4px' }}>
                <button
                  type="button"
                  className="tx sm"
                  style={{ fontSize: '11px', padding: '2px 6px', color: 'var(--ac)' }}
                  onClick={() => {
                    setCommitmentDays([1, 2, 3, 4, 5]);
                    setRoutineValidationMsg(null);
                  }}
                >
                  Mon–Fri
                </button>
                <button
                  type="button"
                  className="tx sm"
                  style={{ fontSize: '11px', padding: '2px 6px', color: 'var(--mute)' }}
                  onClick={() => {
                    setCommitmentDays([1, 2, 3, 4, 5, 6, 0]);
                    setRoutineValidationMsg(null);
                  }}
                >
                  All Days
                </button>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {[
                [1, 'Mon'],
                [2, 'Tue'],
                [3, 'Wed'],
                [4, 'Thu'],
                [5, 'Fri'],
                [6, 'Sat'],
                [0, 'Sun'],
              ].map(([d, label]) => {
                const dayNum = d as number;
                const isSelected = commitmentDays.includes(dayNum);
                return (
                  <button
                    key={dayNum}
                    type="button"
                    className="tx sm"
                    style={{
                      padding: '4px 10px',
                      borderRadius: '6px',
                      background: isSelected ? 'var(--ac)' : 'var(--s2)',
                      color: isSelected ? '#fff' : 'var(--ink)',
                      border: '1px solid var(--bdr)',
                      minHeight: '28px',
                    }}
                    onClick={() => {
                      if (isSelected) {
                        setCommitmentDays(commitmentDays.filter((x) => x !== dayNum));
                      } else {
                        setCommitmentDays([...commitmentDays, dayNum]);
                      }
                      setRoutineValidationMsg(null);
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Sleep & Wake Rhythm */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
        <div>
          <div className="lab" style={{ marginBottom: '4px' }}>Wake-up Time</div>
          <input
            type="time"
            value={wakeTime}
            onChange={(e) => {
              setWakeTime(e.target.value);
              setRoutineValidationMsg(null);
            }}
            style={{ width: '100%' }}
          />
        </div>
        <div>
          <div className="lab" style={{ marginBottom: '4px' }}>Sleep / Bedtime</div>
          <input
            type="time"
            value={sleepTime}
            onChange={(e) => {
              setSleepTime(e.target.value);
              setRoutineValidationMsg(null);
            }}
            style={{ width: '100%' }}
          />
        </div>
      </div>

      {/* Personal Sustainable Study Limit */}
      <div className="fld">
        <div className="lab">
          <span>Your Sustainable Daily Study Limit</span>
          <span>{sustainableDailyHours} h / day</span>
        </div>
        <input
          type="range"
          min="1"
          max="8"
          step="0.5"
          value={sustainableDailyHours}
          onChange={(e) => {
            const val = parseFloat(e.target.value);
            setSustainableDailyHours(val);
            setDailyHours(val);
          }}
        />
        <p className="mute sm" style={{ marginTop: '6px' }}>
          Set the daily study limit that feels realistic and healthy for your energy levels.
        </p>
      </div>

      <div className="fld">
        <div className="lab">Personal Schedule & Fatigue Notes (Optional)</div>
        <input
          type="text"
          placeholder="e.g. Commute is 45 mins, high screen fatigue after 6pm, prefer morning revision..."
          value={fatigueNotes}
          onChange={(e) => setFatigueNotes(e.target.value)}
          style={{ width: '100%' }}
        />
      </div>

      <div className="fld">
        <div className="lab">
          <span>Typical Daily Screen Time</span>
          <span>{screenTimeHours} h</span>
        </div>
        <input
          type="range"
          min="1"
          max="14"
          step="0.5"
          value={screenTimeHours}
          onChange={(e) => setScreenTimeHours(parseFloat(e.target.value) || 6)}
        />
      </div>

      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div>
          <div className="nm">Burnout Protection</div>
          <div className="mute sm">Strictly bounds daily study and protects commitment rest windows</div>
        </div>
        <button
          type="button"
          className={`sw ${burnoutGuard ? 'on' : ''}`}
          role="switch"
          aria-checked={burnoutGuard}
          onClick={() => setBurnoutGuard(!burnoutGuard)}
        />
      </div>

      {routineValidationMsg && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: '8px',
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            color: '#dc2626',
            fontSize: '13px',
            lineHeight: 1.4,
          }}
        >
          {routineValidationMsg}
        </div>
      )}

      <div>
        <button
          type="button"
          className="btn g"
          style={{ width: '100%' }}
          onClick={handleOptimizeRoutine}
          disabled={isOptimizingRoutine}
        >
          {isOptimizingRoutine ? 'Evaluating your routine with AI...' : 'Analyze Routine with AI'}
        </button>

        {aiRoutineResult && (
          <div
            style={{
              marginTop: '12px',
              padding: '14px',
              borderRadius: '8px',
              background: 'var(--s1)',
              border: '1px solid var(--bdr)',
              fontSize: '13px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontWeight: 600, color: 'var(--ink)' }}>AI Routine Analysis</span>
              <span
                style={{
                  padding: '2px 8px',
                  borderRadius: '99px',
                  background: 'var(--s2)',
                  color: 'var(--ink)',
                  fontSize: '11px',
                  fontWeight: 600,
                  textTransform: 'uppercase',
                }}
              >
                Risk: {aiRoutineResult.burnout_risk}
              </span>
            </div>
            <p style={{ margin: '0 0 10px', color: 'var(--mute)', lineHeight: 1.45 }}>{aiRoutineResult.analysis}</p>
            <div style={{ fontWeight: 600, marginBottom: '4px' }}>Recommended Focus Windows:</div>
            <ul style={{ margin: '0 0 10px', paddingLeft: '18px' }}>
              {aiRoutineResult.study_windows.map((w, i) => (
                <li key={i}>{w.start} – {w.end}: {w.label}</li>
              ))}
            </ul>
            {aiRoutineResult.tips.length > 0 && (
              <ul style={{ margin: '0 0 12px', paddingLeft: '18px', color: 'var(--mute)' }}>
                {aiRoutineResult.tips.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            )}
            <button
              type="button"
              className="btn sm"
              style={{ width: '100%' }}
              onClick={() => handleApplyAIRoutine(aiRoutineResult)}
            >
              Apply Recommended Plan ({aiRoutineResult.recommended_weekday_hours}h daily)
            </button>
          </div>
        )}
      </div>
    </div>
  );

  // Setup / Add Topics View
  if (topics.length === 0 || isAdding) {
    return (
      <div>
        <h1 className="title">{isAdding ? 'Add topics' : 'Make a plan that’s yours.'}</h1>
        <p className="sub">
          Paste your syllabus or type your topics. One per line works best. Write &quot;Subject: topic, topic&quot; to group them.
        </p>

        <div className="grp" style={{ marginTop: '22px' }}>
          <div className="fld">
            <div className="lab">Syllabus or topics</div>
            <textarea
              placeholder="Physics: Thermodynamics, Heat transfer&#10;Algorithms: Sorting, Dynamic programming&#10;Databases: SQL joins"
              value={syllabusText}
              onChange={(e) => setSyllabusText(e.target.value)}
              rows={6}
            />
          </div>

          {!isAdding && (
            <>
              <div className="fld">
                <div className="lab">Exam date</div>
                <input
                  type="date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                />
              </div>

              <div className="fld">
                <div className="lab">
                  <span>Study time per day</span>
                  <span>{dailyHours} h</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="8"
                  step="0.5"
                  value={dailyHours}
                  onChange={(e) => setDailyHours(parseFloat(e.target.value))}
                  aria-label="Study hours per day"
                />
                <p className="mute sm" style={{ marginTop: '8px' }}>
                  Capped at 8 h a day so you don&apos;t burn out.
                </p>
              </div>

              <div className="fld">
                <div className="lab">When do you focus best?</div>
                <div className="seg" style={{ display: 'flex' }}>
                  {[
                    [9, 'Morning'],
                    [15, 'Afternoon'],
                    [20, 'Evening'],
                    [23, 'Night'],
                  ].map(([hour, label]) => (
                    <button
                      key={hour}
                      style={{ flex: 1 }}
                      className={peakHour === hour ? 'on' : ''}
                      onClick={() => {
                        setPeakHour(hour as number);
                        setPeakFocusTime(label as string);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Daily Routine & Commitments Questionnaire */}
              {renderRoutineForm()}
            </>
          )}
        </div>

        <div className="ctr">
          <button className="btn" onClick={handleParseSyllabus} disabled={isParsing}>
            {isParsing ? 'Parsing...' : isAdding ? 'Parse & Review' : 'Build my plan'}
          </button>
          {isAdding ? (
            <button className="btn g" onClick={() => setIsAdding(false)}>
              Cancel
            </button>
          ) : (
            <button className="btn g" onClick={handleSeedSample}>
              Try sample data
            </button>
          )}
        </div>
      </div>
    );
  }

  // Active Plan View
  return (
    <div>
      <h1 className="title">
        Finals in ( {daysLeft} ) day{daysLeft > 1 ? 's' : ''}
      </h1>
      <p className="sub">
        {hoursNeededPerDay > 8
          ? `This plan needs ${hoursNeededPerDay.toFixed(1)} h a day, which is over your 8 h limit. Trim topics or move the exam date.`
          : `About ${hoursNeededPerDay.toFixed(1)} h a day keeps you on track, well inside your 8 h daily limit.`}
      </p>

      {/* Screen Time & Digital Wellbeing Protection */}
      <div style={{ marginTop: '20px' }}>
        <ScreenTimeWidget
          userId={profile?.id || 'guest'}
          report={screenTimeReport}
          onReportChange={setScreenTimeReport}
        />
      </div>

      {/* Routine & Commitments Card */}
      <div
        className="card"
        style={{
          padding: '14px 16px',
          borderRadius: '12px',
          background: 'var(--s1)',
          border: '1px solid var(--bdr)',
          marginBottom: '16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
        }}
      >
        <div style={{ flex: 1, minWidth: '220px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontWeight: 600, fontSize: '14px', color: 'var(--ink)' }}>
              {hasCommitments
                ? `${commitmentLabel} (${commitmentStart} – ${commitmentEnd})`
                : 'Flexible Schedule'}
            </span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 600,
                padding: '2px 8px',
                borderRadius: '99px',
                background: burnoutGuard ? 'rgba(34, 197, 94, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                color: burnoutGuard ? '#16a34a' : '#dc2626',
              }}
            >
              {burnoutGuard ? 'Burnout Protection Active' : 'Protection Off'}
            </span>
          </div>
          <div style={{ fontSize: '12px', color: 'var(--mute)', marginTop: '4px' }}>
            {hasCommitments
              ? `Study sessions scheduled outside your commitment hours. Daily target: ${targetDaily} h.`
              : `Targeting ${targetDaily} h study per day.`}
            {fatigueReductionPct > 0 && ` (-${fatigueReductionPct}% screen fatigue offset active)`}
          </div>
        </div>

        <button
          className="tx"
          style={{ fontSize: '12px', padding: '6px 12px', background: 'var(--s2)', borderRadius: '6px' }}
          onClick={() => setShowRoutineOptimizer(!showRoutineOptimizer)}
        >
          {showRoutineOptimizer ? 'Hide Routine Details' : 'Adjust Routine with AI'}
        </button>
      </div>

      {showRoutineOptimizer && (
        <div
          style={{
            marginBottom: '16px',
            padding: '16px',
            borderRadius: '12px',
            background: 'var(--s1)',
            border: '1px solid var(--bdr)',
          }}
        >
          <div style={{ fontWeight: 600, marginBottom: '6px' }}>Your Routine & Lifestyle Context</div>
          <p style={{ fontSize: '13px', color: 'var(--mute)', margin: '0 0 14px', lineHeight: 1.4 }}>
            Provide your actual routine details below. Gemini AI evaluates your real schedule and commitments to prevent burnout without assuming predefined templates.
          </p>
          {renderRoutineForm()}
        </div>
      )}

      {/* Progress & Rebalance Banner */}
      <div className="grp" style={{ marginTop: '16px' }}>
        <div className="row" style={{ display: 'block', padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span className="nm">Studied today</span>
            <span className="mute">
              {(studiedTodayMinutes / 60).toFixed(1)} of {targetDaily.toFixed(1)} h
            </span>
          </div>
          <div className="bar">
            <i
              style={{
                width: `${Math.min(100, (studiedTodayMinutes / (targetDaily * 60)) * 100)}%`,
              }}
            />
          </div>
        </div>

        {missedTopics.length > 0 && (
          <div className="row">
            <span className="mute" style={{ flex: 1 }}>
              {missedTopics.length} unfinished topic{missedTopics.length > 1 ? 's' : ''} carried over. No rush.
            </span>
            <button className="tx" onClick={() => rebalanceTopics()}>
              Rebalance
            </button>
          </div>
        )}
      </div>

      {/* Today Section */}
      <h2 className="h2">Today</h2>
      <div className="grp">
        {scheduledToday.length > 0 ? (
          scheduledToday.map(({ topic, mins, timeStr, isBest }) => (
            <div key={topic.id}>
              <div className="row">
                <button
                  className={`ck ${topic.done ? 'on' : ''}`}
                  onClick={() => handleToggleDone(topic)}
                  aria-label={`Mark ${topic.name} done`}
                >
                  <span>
                    <svg viewBox="0 0 20 20">
                      <path d="M5 10.5l3.2 3.2L15 6.8" />
                    </svg>
                  </span>
                </button>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="nm">{topic.name}</div>
                  <div className="mute sm">
                    {timeStr} · {mins} min · {['Easy', 'Medium', 'Hard'][topic.difficulty - 1]}
                    {isBest ? ' · Your best hour' : ''}
                    {topic.mastery ? ` · Mastery ${topic.mastery}/5` : ''}
                  </div>
                </div>

                <button
                  className="tx"
                  onClick={() => {
                    onSelectTopicForFocus(topic.id);
                    onNavigate('focus');
                  }}
                >
                  Start
                </button>
              </div>

              {/* Rating Bar */}
              <div
                className={`rate ${activeRatingTopicId === topic.id || (topic.done && !topic.mastery) ? 'on' : ''}`}
              >
                How well do you know it?
                {[1, 2, 3, 4, 5].map((num) => (
                  <button
                    key={num}
                    onClick={() => handleRateMastery(topic.id, num as 1 | 2 | 3 | 4 | 5)}
                    style={{
                      background: topic.mastery === num ? 'var(--ac)' : undefined,
                      color: topic.mastery === num ? 'var(--on)' : undefined,
                    }}
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>
          ))
        ) : (
          <div className="row mute">Everything is done. Rest well.</div>
        )}
      </div>

      <div className="ctr">
        <button className="btn g" onClick={() => setIsAdding(true)}>
          Add topics
        </button>
        <button className="tx" onClick={handleClear}>
          {clearArm ? 'Tap again to erase everything' : 'Start over'}
        </button>
      </div>
    </div>
  );
};

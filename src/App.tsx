import React, { useState } from 'react';
import { PaletteKey, PALETTES } from './lib/theme.ts';
import { ViewKey } from './lib/types.ts';
import { useAuth } from './hooks/useAuth.ts';
import { AuthModal } from './components/auth/AuthModal.tsx';
import { UserBadge } from './components/auth/UserBadge.tsx';

import { PlanView } from './components/views/PlanView.tsx';
import { InboxView } from './components/views/InboxView.tsx';
import { GmailLoginView } from './components/views/GmailLoginView.tsx';
import { ScheduleView } from './components/views/ScheduleView.tsx';
import { FocusView } from './components/views/FocusView.tsx';
import { ProgressView } from './components/views/ProgressView.tsx';
import { LearnView } from './components/views/LearnView.tsx';
import { PrivacyView } from './components/views/PrivacyView.tsx';
import { hasPrototypeData, importPrototypeData } from './lib/migration.ts';
import { api } from './lib/api.ts';
import { getGeminiApiKey, setGeminiApiKey } from './lib/gemini.ts';
import { useQueryClient } from '@tanstack/react-query';
import { FloatingCapsule } from './components/layout/FloatingCapsule.tsx';
import { useFocusTimer } from './hooks/useFocusTimer.ts';
import { useInbox } from './hooks/useInbox.ts';

const NAV_ITEMS: [ViewKey, string][] = [
  ['plan', 'Plan'],
  ['inbox', 'Inbox'],
  ['schedule', 'Schedule'],
  ['focus', 'Focus'],
  ['learn', 'Learn'],
  ['progress', 'Progress'],
  ['look', 'Appearance'],
];

const ICONS: Record<ViewKey, React.ReactNode> = {
  plan: (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="5" width="16" height="15" rx="3.5" />
      <path d="M4 10h16M9 3v4M15 3v4" />
    </svg>
  ),
  inbox: (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="M3 8l9 6 9-6" />
    </svg>
  ),
  'gmail-login': (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="M3 8l9 6 9-6" />
    </svg>
  ),
  schedule: (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />
    </svg>
  ),
  focus: (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 1.5M9.5 3h5" />
    </svg>
  ),
  learn: (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 6c0-1 1.2-2 3.2-2H12v15H7.2C5.2 19 4 19.7 4 20.5zM20 6c0-1-1.2-2-3.2-2H12v15h4.8c2 0 3.2.7 3.2 1.5z" />
    </svg>
  ),
  progress: (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 20v-8M12 20V5M19 20V9" />
    </svg>
  ),
  look: (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" />
    </svg>
  ),
  privacy: (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  ),
};

export function App() {
  const [activeView, setActiveView] = useState<ViewKey>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('view') === 'privacy' || window.location.pathname === '/privacy') {
        return 'privacy';
      }
    }
    return 'plan';
  });
  const [showImportBanner, setShowImportBanner] = useState<boolean>(() => hasPrototypeData());
  const [deleteArm, setDeleteArm] = useState(false);

  const queryClient = useQueryClient();
  const { setSelectedTopicId } = useFocusTimer();
  const { user, profile, updateProfile, isConfigured } = useAuth();
  const { unreadCount, notifications, markAllRead, gmailConnection, syncConnectedGmail } = useInbox(profile?.id || 'guest');
  const [isSyncingGmail, setIsSyncingGmail] = useState(false);
  const currentPalette = (profile?.palette || 'graphite') as PaletteKey;

  const handlePaletteSelect = async (palKey: PaletteKey) => {
    await updateProfile({ palette: palKey });
  };

  const handleImportData = async () => {
    if (!user) return;
    await importPrototypeData(user.id);
    setShowImportBanner(false);
    queryClient.invalidateQueries();
  };

  const handleDeleteData = async () => {
    if (!user) return;
    if (!deleteArm) {
      setDeleteArm(true);
      setTimeout(() => setDeleteArm(false), 5000);
    } else {
      setDeleteArm(false);
      await api.deleteUserData(user.id);
      window.location.reload();
    }
  };

  return (
    <>
      <nav id="nav" aria-label="Main Navigation">
        <div className="brand">Meridian</div>
        {NAV_ITEMS.map(([key, label]) => (
          <button
            key={key}
            className={`nv ${activeView === key ? 'on' : ''}`}
            onClick={() => setActiveView(key)}
            aria-current={activeView === key ? 'page' : undefined}
          >
            {ICONS[key]}
            <span style={{ flex: 1, textAlign: 'left' }}>{label}</span>
            {key === 'inbox' && unreadCount > 0 && (
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 600,
                  padding: '1px 7px',
                  borderRadius: '99px',
                  background: 'var(--ac)',
                  color: 'var(--on)',
                }}
              >
                {unreadCount}
              </span>
            )}
          </button>
        ))}

        <div
          style={{
            marginTop: 'auto',
            marginBottom: '10px',
            padding: '10px 12px',
            borderRadius: '10px',
            background: 'var(--s1)',
            border: '1px solid var(--line)',
            fontSize: '12px',
          }}
        >
          {gmailConnection ? (
            <div>
              <div className="mute" style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Gmail Attached
              </div>
              <div
                style={{
                  fontWeight: 600,
                  marginTop: '2px',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={gmailConnection.email}
              >
                {gmailConnection.email}
              </div>
              <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                <button
                  type="button"
                  className="tx sm"
                  disabled={isSyncingGmail}
                  onClick={async () => {
                    setIsSyncingGmail(true);
                    try {
                      await syncConnectedGmail();
                      setActiveView('inbox');
                    } catch (err) {
                      alert(err instanceof Error ? err.message : String(err));
                    } finally {
                      setIsSyncingGmail(false);
                    }
                  }}
                >
                  {isSyncingGmail ? 'Syncing...' : 'Sync Mails'}
                </button>
                <button
                  type="button"
                  className="tx sm"
                  onClick={() => setActiveView('gmail-login')}
                >
                  Manage
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div className="mute" style={{ fontSize: '11px', marginBottom: '6px' }}>
                No Gmail attached
              </div>
              <button
                type="button"
                className="tx sm"
                style={{ fontWeight: 600, color: 'var(--ac)' }}
                onClick={() => setActiveView('gmail-login')}
              >
                Connect Gmail
              </button>
            </div>
          )}
        </div>

        <UserBadge />
      </nav>

      <main id="main">
        <div className="view in">
          {showImportBanner && (
            <div className="grp pad" style={{ marginBottom: '24px', border: '1px solid var(--ac)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <div className="nm">Found existing prototype study data (&quot;mer3&quot;)</div>
                  <p className="mute sm" style={{ marginTop: '2px' }}>
                    Would you like to import your previous topics and notes into this account?
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button className="btn" style={{ minHeight: '36px', fontSize: '13px' }} onClick={handleImportData}>
                    Import my data
                  </button>
                  <button className="tx" style={{ minHeight: '36px', fontSize: '13px' }} onClick={() => setShowImportBanner(false)}>
                    Dismiss
                  </button>
                </div>
              </div>
            </div>
          )}
          {unreadCount > 0 && activeView !== 'inbox' && (
            <div className="grp pad" style={{ marginBottom: '20px', border: '1px solid var(--ac)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <div className="nm">
                    {unreadCount} new inbox notification{unreadCount === 1 ? '' : 's'}
                  </div>
                  <p className="mute sm" style={{ marginTop: '2px' }}>
                    {notifications.find((n) => !n.read)?.title || 'Upcoming meetings, lectures, or tasks detected.'}
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button className="btn" style={{ minHeight: '36px', fontSize: '13px' }} onClick={() => setActiveView('inbox')}>
                    Open Inbox &amp; Calendar
                  </button>
                  <button className="tx" style={{ minHeight: '36px', fontSize: '13px' }} onClick={markAllRead}>
                    Mark read
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeView === 'plan' && (
            <PlanView
              onNavigate={setActiveView}
              onSelectTopicForFocus={setSelectedTopicId}
            />
          )}

          {activeView === 'inbox' && (
            <InboxView onNavigate={setActiveView} />
          )}

          {activeView === 'gmail-login' && (
            <GmailLoginView onNavigate={setActiveView} />
          )}

          {activeView === 'schedule' && (
            <ScheduleView
              onNavigate={setActiveView}
              onSelectTopicForFocus={setSelectedTopicId}
            />
          )}

          {activeView === 'focus' && (
            <FocusView onNavigate={setActiveView} />
          )}

          {activeView === 'progress' && (
            <ProgressView onNavigate={setActiveView} />
          )}

          {activeView === 'look' && (
            <div>
              <h1 className="title">Appearance & Preferences</h1>
              <p className="sub">
                Pick a look. It is saved directly to your account profile ({profile?.display_name || 'Current User'}).
              </p>

              <div className="pgrid">
                {(Object.keys(PALETTES) as PaletteKey[]).map((key) => {
                  const p = PALETTES[key];
                  const isSelected = currentPalette === key;
                  return (
                    <button
                      key={key}
                      className={`pc ${isSelected ? 'on' : ''}`}
                      onClick={() => handlePaletteSelect(key)}
                      aria-pressed={isSelected}
                    >
                      <span className="pv" style={{ background: p.bg }}>
                        <span style={{ background: p.s1 }}>
                          <b style={{ background: p.ink }} />
                          <b style={{ background: p.s2, width: '60%' }} />
                          <u style={{ background: p.ac }} />
                        </span>
                      </span>
                      <span className="nm">
                        <span>{p.name}</span>
                        <span style={{ color: 'var(--ac)' }}>{isSelected ? '✓' : ''}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <h2 className="h2" style={{ marginTop: '36px' }}>Study Preferences</h2>
              <div className="grp">
                <div className="fld">
                  <div className="lab">
                    <span>Daily Study Cap</span>
                    <span>{profile?.daily_hours || 4} h / day</span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="8"
                    step="0.5"
                    value={profile?.daily_hours || 4}
                    onChange={(e) => updateProfile({ daily_hours: parseFloat(e.target.value) })}
                  />
                  <p className="mute sm" style={{ marginTop: '8px' }}>
                    Capped at 8 h a day to prevent study burnout.
                  </p>
                </div>

                <div className="fld">
                  <div className="lab">Peak Focus Hour</div>
                  <div className="seg" style={{ display: 'flex' }}>
                    {[
                      [9, 'Morning (9 AM)'],
                      [15, 'Afternoon (3 PM)'],
                      [20, 'Evening (8 PM)'],
                      [23, 'Night (11 PM)'],
                    ].map(([hour, label]) => (
                      <button
                        key={hour}
                        style={{ flex: 1, padding: '0 8px' }}
                        className={profile?.peak_hour === hour ? 'on' : ''}
                        onClick={() => updateProfile({ peak_hour: hour as number })}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span>Place hard topics in peak hour</span>
                  <button
                    className={`sw ${profile?.hard_in_peak ? 'on' : ''}`}
                    role="switch"
                    aria-checked={profile?.hard_in_peak}
                    onClick={() => updateProfile({ hard_in_peak: !profile?.hard_in_peak })}
                  />
                </div>

                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <div className="nm">Burnout Protection & Commitment Guard</div>
                    <div className="mute sm">Prevents overbooking and schedules study blocks around your commitments</div>
                  </div>
                  <button
                    className={`sw ${profile?.burnout_guard_enabled ?? true ? 'on' : ''}`}
                    role="switch"
                    aria-checked={profile?.burnout_guard_enabled ?? true}
                    onClick={() => updateProfile({ burnout_guard_enabled: !(profile?.burnout_guard_enabled ?? true) })}
                  />
                </div>

                <div className="fld" style={{ marginTop: '12px' }}>
                  <div className="lab">Gemini AI Key</div>
                  <input
                    type="password"
                    placeholder="AIza... or AQ..."
                    defaultValue={getGeminiApiKey()}
                    onChange={(e) => setGeminiApiKey(e.target.value)}
                  />
                  <p className="mute sm" style={{ marginTop: '6px' }}>
                    Connected. Powers AI notes, summaries, flashcards, quizzes, and routine optimization.
                  </p>
                </div>
              </div>

              <h2 className="h2" style={{ marginTop: '36px' }}>Account & Data Privacy</h2>
              <div className="grp">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <div className="nm">Privacy & Protection Policy</div>
                    <div className="mute sm">How your notes and data are secured with RLS</div>
                  </div>
                  <button className="tx" onClick={() => setActiveView('privacy')}>
                    Read Policy
                  </button>
                </div>

                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <div className="nm">Delete My Account & Data</div>
                    <div className="mute sm">Permanently erase all your topics, sessions, and notes</div>
                  </div>
                  <button
                    className="tx"
                    style={{ color: 'var(--ac)' }}
                    onClick={handleDeleteData}
                  >
                    {deleteArm ? 'Confirm: Tap to permanently delete' : 'Delete Data'}
                  </button>
                </div>
              </div>

              {!isConfigured && (
                <div className="grp pad" style={{ marginTop: '20px', border: '1px dashed var(--line)' }}>
                  <div className="nm">Local Development Mode Active</div>
                  <p className="mute sm" style={{ marginTop: '4px' }}>
                    Data is stored locally per profile. Use the <strong>Switch</strong> button in the sidebar to test account isolation between Alex (Graphite) and Jordan (Plum).
                  </p>
                </div>
              )}
            </div>
          )}

          {activeView === 'privacy' && (
            <PrivacyView onBack={() => setActiveView('look')} />
          )}

          {activeView === 'learn' && (
            <LearnView />
          )}
        </div>
      </main>

      <AuthModal />
      <FloatingCapsule currentView={activeView} onNavigate={setActiveView} />
    </>
  );
}

export default App;

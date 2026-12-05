import React, { useState } from 'react';
import { useAuth } from '../../hooks/useAuth.ts';
import {
  getGoogleClientId,
  setGoogleClientId,
  requestGmailOAuthToken,
  fetchGmailUserProfile,
  fetchRecentGmailMessages,
  saveGmailConnection,
} from '../../lib/gmail.ts';
import {
  updateSourcePermission,
  syncAndExtractMessages,
  generateUpcomingReminders,
} from '../../lib/inbox.ts';
import type { ViewKey } from '../../lib/types.ts';

interface GmailLoginViewProps {
  onNavigate: (view: ViewKey) => void;
}

export const GmailLoginView: React.FC<GmailLoginViewProps> = ({ onNavigate }) => {
  const { profile } = useAuth();
  const userId = profile?.id || 'guest';

  const [readPermissionChecked, setReadPermissionChecked] = useState(false);
  const [clientIdInput, setClientIdInput] = useState(() => getGoogleClientId());
  const [showClientIdConfig, setShowClientIdConfig] = useState(() => !getGoogleClientId());

  const [isConnecting, setIsConnecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleGoogleOAuthConnect = async () => {
    setErrorMsg(null);
    setStatusMsg(null);

    if (!readPermissionChecked) {
      setErrorMsg('Please confirm read-only mail access permission before signing in with Gmail.');
      return;
    }

    const activeClientId = clientIdInput.trim() || getGoogleClientId();
    if (!activeClientId) {
      setShowClientIdConfig(true);
      setErrorMsg(
        'A Google OAuth Client ID is required to connect your real Gmail account. Follow the setup steps below and paste your Client ID.'
      );
      return;
    }

    setGoogleClientId(activeClientId);
    setIsConnecting(true);
    try {
      setStatusMsg('Waiting for Google Gmail authorization...');
      const accessToken = await requestGmailOAuthToken(activeClientId);

      setStatusMsg('Fetching your Gmail profile...');
      const userProfile = await fetchGmailUserProfile(accessToken);

      updateSourcePermission(userId, 'email', 'granted');
      saveGmailConnection(userId, {
        email: userProfile.email,
        name: userProfile.name,
        mode: 'oauth',
        access_token: accessToken,
        connected_at: new Date().toISOString(),
        last_fetched_at: new Date().toISOString(),
      });

      setStatusMsg(`Connected ${userProfile.email}. Fetching your recent emails with AI...`);
      const messages = await fetchRecentGmailMessages(accessToken, 15);
      await syncAndExtractMessages(userId, messages);
      generateUpcomingReminders(userId);

      onNavigate('inbox');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setStatusMsg(null);
    } finally {
      setIsConnecting(false);
    }
  };

  return (
    <div style={{ maxWidth: '640px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
        <button type="button" className="tx sm" onClick={() => onNavigate('inbox')}>
          Back to Inbox &amp; Calendar
        </button>
      </div>

      <h1 className="title">Gmail Login</h1>
      <p className="sub">
        Attach your Gmail ID to your Meridian dashboard. Once you grant read-only mail access, Meridian fetches your recent emails and uses Gemini AI to arrange upcoming meetings, lectures, events, and tasks onto your calendar.
      </p>

      {/* Read-Only Permission Consent */}
      <div className="grp" style={{ marginTop: '24px' }}>
        <div className="fld">
          <div className="lab">Step 1: Mail Read Permission</div>
          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '12px',
              cursor: 'pointer',
              padding: '10px 12px',
              borderRadius: '8px',
              background: 'var(--s2)',
            }}
          >
            <input
              type="checkbox"
              checked={readPermissionChecked}
              onChange={(e) => {
                setReadPermissionChecked(e.target.checked);
                setErrorMsg(null);
              }}
              style={{ marginTop: '3px', width: '16px', height: '16px', flex: 'none' }}
            />
            <span style={{ fontSize: '14px', lineHeight: 1.45 }}>
              I grant Meridian read-only access to my Gmail inbox (`gmail.readonly`) to extract upcoming meetings, lectures, events, and tasks into my calendar and inbox notifications.
            </span>
          </label>
        </div>
      </div>

      {errorMsg && (
        <div
          style={{
            marginTop: '14px',
            padding: '12px 14px',
            borderRadius: '8px',
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            color: '#dc2626',
            fontSize: '13px',
            lineHeight: 1.45,
          }}
        >
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div
          style={{
            marginTop: '14px',
            padding: '12px 14px',
            borderRadius: '8px',
            background: 'var(--s1)',
            border: '1px solid var(--ac)',
            color: 'var(--ink)',
            fontSize: '13px',
          }}
        >
          {statusMsg}
        </div>
      )}

      {/* Option A: Live Google OAuth */}
      <h2 className="h2" style={{ marginTop: '26px' }}>Step 2: Sign in with Google OAuth</h2>
      <div className="grp">
        <div className="fld">
          <p className="mute sm" style={{ marginBottom: '12px', lineHeight: 1.45 }}>
            Connect directly to your real Gmail account via Google OAuth 2.0. Your Gmail address will be attached to the dashboard and your recent emails will be fetched directly from Gmail.
          </p>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className="btn"
              onClick={handleGoogleOAuthConnect}
              disabled={isConnecting}
            >
              {isConnecting ? 'Connecting...' : 'Sign in with Gmail (Google OAuth)'}
            </button>
            <button
              type="button"
              className="tx sm"
              onClick={() => setShowClientIdConfig(!showClientIdConfig)}
            >
              {showClientIdConfig ? 'Hide OAuth Client ID' : 'Configure Google Client ID'}
            </button>
          </div>

          {showClientIdConfig && (
            <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid var(--line)' }}>
              <div className="lab" style={{ marginBottom: '6px' }}>Google OAuth Client ID</div>
              <input
                type="text"
                placeholder="xxxxxxxxxxxx-xxxxxxxxxxxxxxxx.apps.googleusercontent.com"
                value={clientIdInput}
                onChange={(e) => setClientIdInput(e.target.value)}
              />
              <ol className="mute sm" style={{ marginTop: '10px', paddingLeft: '18px', lineHeight: 1.55 }}>
                <li>Open Google Cloud Console and create/select a project.</li>
                <li>Enable the <strong>Gmail API</strong> under APIs &amp; Services.</li>
                <li>Configure the OAuth consent screen (External) and add your email under Test Users.</li>
                <li>Create an OAuth 2.0 Client ID (Web application) and add <code>http://localhost:5180</code> to Authorized JavaScript origins.</li>
                <li>Paste the Client ID above (or set <code>VITE_GOOGLE_CLIENT_ID</code> in <code>.env.local</code>).</li>
              </ol>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

import React from 'react';

interface PrivacyViewProps {
  onBack: () => void;
}

export const PrivacyView: React.FC<PrivacyViewProps> = ({ onBack }) => {
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
        <h1 className="title">Privacy & Data Protection</h1>
        <button className="tx" onClick={onBack} style={{ textDecoration: 'none' }}>
          ‹ Back
        </button>
      </div>
      <p className="sub">
        Meridian is built for students with privacy, security, and data ownership as first principles.
      </p>

      <div className="grp" style={{ marginTop: '24px' }}>
        <div className="pad">
          <div className="nm" style={{ fontSize: '18px', marginBottom: '6px' }}>
            1. Row-Level Database Security (RLS)
          </div>
          <p className="mute" style={{ fontSize: '15px', lineHeight: 1.5 }}>
            Every table in our PostgreSQL database has strict Row Level Security enabled. Policies enforce that only your authenticated account (`auth.uid() = user_id`) can query, insert, or update your topics, sessions, flashcards, and notes. No student or third party can view your study plan.
          </p>
        </div>

        <div className="pad">
          <div className="nm" style={{ fontSize: '18px', marginBottom: '6px' }}>
            2. How AI Processes Your Notes
          </div>
          <p className="mute" style={{ fontSize: '15px', lineHeight: 1.5 }}>
            When generating summaries, flashcards, or quizzes, your study text is sent exclusively through secure Supabase Edge Functions to Anthropic&apos;s Claude API. Your notes are enclosed in isolated data tags (`&lt;notes&gt;`) and are never used to train public AI models.
          </p>
        </div>

        <div className="pad">
          <div className="nm" style={{ fontSize: '18px', marginBottom: '6px' }}>
            3. Zero Client-Side Secret Exposure
          </div>
          <p className="mute" style={{ fontSize: '15px', lineHeight: 1.5 }}>
            No administrative database service keys or Anthropic API keys are ever bundled or exposed in client browser code. All privileged operations execute inside isolated serverless edge functions.
          </p>
        </div>

        <div className="pad">
          <div className="nm" style={{ fontSize: '18px', marginBottom: '6px' }}>
            4. Google &amp; Gmail Read-Only Access
          </div>
          <p className="mute" style={{ fontSize: '15px', lineHeight: 1.5 }}>
            If you choose to connect your Google account, Meridian requests read-only Gmail access (<code>gmail.readonly</code>) strictly to scan your recent emails for upcoming meetings, lectures, events, and deadlines. Your email content is never sold, shared with third-party advertisers, or stored on external servers without your consent, and you can revoke access at any time from Inbox &amp; Calendar or your Google Account permissions.
          </p>
        </div>

        <div className="pad">
          <div className="nm" style={{ fontSize: '18px', marginBottom: '6px' }}>
            5. Total Control &amp; &quot;Delete My Data&quot;
          </div>
          <p className="mute" style={{ fontSize: '15px', lineHeight: 1.5 }}>
            You have full ownership of your data. You can export your data at any time, or click <strong>&quot;Delete My Account &amp; Data&quot;</strong> in Preferences to permanently purge all your notes, sessions, and records from our database.
          </p>
        </div>
      </div>

      <div className="ctr" style={{ marginTop: '28px' }}>
        <button className="btn" onClick={onBack}>
          Return to Planner
        </button>
      </div>
    </div>
  );
};

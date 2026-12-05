import React, { useState } from 'react';
import { useAuth } from '../../hooks/useAuth.ts';

export const AuthModal: React.FC = () => {
  const {
    isAuthModalOpen,
    closeAuthModal,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    isConfigured,
  } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [grantGmailRead, setGrantGmailRead] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isAuthModalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);

    try {
      if (mode === 'signin') {
        const { error } = await signInWithEmail(email, password);
        if (error) setErrorMsg(error.message);
        else closeAuthModal();
      } else {
        const { error } = await signUpWithEmail(email, password, displayName);
        if (error) setErrorMsg(error.message);
        else closeAuthModal();
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.65)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
        zIndex: 100,
        display: 'grid',
        placeItems: 'center',
        padding: '20px',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) closeAuthModal();
      }}
    >
      <div
        className="grp pad"
        style={{
          width: 'min(460px, 94vw)',
          border: '1px solid var(--line)',
          boxShadow: '0 24px 64px rgba(0,0,0,0.4)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h2 className="title" style={{ fontSize: '2.4rem' }}>
            {mode === 'signin' ? 'Sign In' : 'Create Account'}
          </h2>
          <button
            onClick={closeAuthModal}
            className="tx"
            style={{ minHeight: '32px', padding: '0 6px', textDecoration: 'none' }}
          >
            ✕
          </button>
        </div>

        <p className="sub" style={{ fontSize: '15px', marginTop: 0, marginBottom: '20px' }}>
          {isConfigured
            ? 'Sign in or create an account to sync your study plan across devices.'
            : 'Create an account or sign in with Google to attach your email and calendar.'}
        </p>

        {errorMsg && (
          <div style={{ color: '#dc2626', fontSize: '14px', marginBottom: '16px', fontFamily: 'var(--font)', lineHeight: 1.4 }}>
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '14px' }}>
          {mode === 'signup' && (
            <div>
              <div className="lab">Display Name</div>
              <input
                type="text"
                placeholder="Alex Rivera"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
              />
            </div>
          )}

          <div>
            <div className="lab">Email Address</div>
            <input
              type="email"
              placeholder="student@university.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div>
            <div className="lab">Password</div>
            <input
              type="password"
              placeholder="••••••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
            />
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '10px',
              fontSize: '13px',
              color: 'var(--mute)',
              cursor: 'pointer',
              lineHeight: 1.4,
            }}
          >
            <input
              type="checkbox"
              checked={grantGmailRead}
              onChange={(e) => setGrantGmailRead(e.target.checked)}
              style={{ marginTop: '2px', width: '15px', height: '15px', flex: 'none' }}
            />
            <span>
              Grant read-only Gmail access when signing in with Google to automatically fetch upcoming events and tasks.
            </span>
          </label>

          <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
            <button type="submit" className="btn" style={{ flex: 1 }} disabled={isSubmitting}>
              {isSubmitting ? 'Processing...' : mode === 'signin' ? 'Sign In' : 'Create Account'}
            </button>
            <button
              type="button"
              className="btn g"
              disabled={isSubmitting}
              onClick={async () => {
                setErrorMsg(null);
                setIsSubmitting(true);
                const { error } = await signInWithGoogle({ grantGmailRead });
                if (error) setErrorMsg(error.message);
                setIsSubmitting(false);
              }}
              style={{ flex: 1 }}
            >
              Google
            </button>
          </div>
        </form>

        <div style={{ textAlign: 'center', marginTop: '20px' }}>
          <button
            type="button"
            className="tx"
            style={{ fontSize: '14px' }}
            onClick={() => {
              setMode(mode === 'signin' ? 'signup' : 'signin');
              setErrorMsg(null);
            }}
          >
            {mode === 'signin' ? "Don't have an account? Sign up" : 'Already have an account? Sign in'}
          </button>
        </div>
      </div>
    </div>
  );
};

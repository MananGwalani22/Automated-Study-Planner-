import React from 'react';
import { useAuth } from '../../hooks/useAuth.ts';

export const UserBadge: React.FC = () => {
  const { user, profile, openAuthModal, signOut } = useAuth();

  return (
    <div
      style={{
        marginTop: 'auto',
        padding: '14px 12px',
        borderTop: '1px solid var(--line)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
      }}
    >
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className="nm" style={{ fontSize: '14px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {user ? (profile?.display_name || user.email?.split('@')[0] || 'Account') : 'Not signed in'}
        </div>
        <div className="mute sm" style={{ fontSize: '11px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {user?.email || 'Sign in to attach email'}
        </div>
      </div>

      <div style={{ display: 'flex', gap: '4px' }}>
        <button
          onClick={openAuthModal}
          className="tx"
          style={{
            fontSize: '12px',
            minHeight: '28px',
            padding: '0 6px',
            fontFamily: 'Space Mono, monospace',
            textDecoration: 'none',
          }}
          title={user ? 'Account' : 'Sign In'}
        >
          {user ? 'Account' : 'Sign In'}
        </button>
        {user && (
          <button
            onClick={() => signOut()}
            className="tx"
            style={{
              fontSize: '12px',
              minHeight: '28px',
              padding: '0 6px',
              color: 'var(--mute)',
              fontFamily: 'Space Mono, monospace',
              textDecoration: 'none',
            }}
            title="Sign Out"
          >
            Out
          </button>
        )}
      </div>
    </div>
  );
};

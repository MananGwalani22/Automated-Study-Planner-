import React, { useEffect, useState, useCallback } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '../lib/supabase.ts';
import { safeStorage } from '../lib/api.ts';
import { Profile } from '../lib/types.ts';
import { applyPalette, PaletteKey } from '../lib/theme.ts';
import { AuthContext } from './authContextDef.ts';
import {
  getGoogleClientId,
  requestGmailOAuthToken,
  fetchGmailUserProfile,
  fetchRecentGmailMessages,
  saveGmailConnection,
} from '../lib/gmail.ts';
import {
  updateSourcePermission,
  syncAndExtractMessages,
  generateUpcomingReminders,
} from '../lib/inbox.ts';

const LOCAL_ACCOUNTS_KEY = 'meridian_local_accounts_v1';
const LOCAL_SESSION_KEY = 'meridian_local_session_email_v1';
const getLocalProfileKey = (userId: string) => `meridian_local_profile_${userId}`;

interface LocalAccountRecord {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  salt: string;
  createdAt: string;
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const input = `${salt}:${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic hash for non-WebCrypto test environments
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function loadLocalAccounts(): Record<string, LocalAccountRecord> {
  try {
    const raw = safeStorage.getItem(LOCAL_ACCOUNTS_KEY);
    if (raw) return JSON.parse(raw) as Record<string, LocalAccountRecord>;
  } catch {
    // ignore
  }
  return {};
}

function saveLocalAccounts(accounts: Record<string, LocalAccountRecord>): void {
  safeStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
}

function buildLocalUser(acc: LocalAccountRecord): User {
  return {
    id: acc.id,
    app_metadata: {},
    user_metadata: { full_name: acc.displayName },
    aud: 'authenticated',
    created_at: acc.createdAt,
    email: acc.email,
    phone: '',
    role: 'authenticated',
    updated_at: acc.createdAt,
  };
}

function loadOrCreateLocalProfile(acc: LocalAccountRecord): Profile {
  try {
    const raw = safeStorage.getItem(getLocalProfileKey(acc.id));
    if (raw) return JSON.parse(raw) as Profile;
  } catch {
    // ignore
  }
  const fresh: Profile = {
    id: acc.id,
    display_name: acc.displayName,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
    palette: 'graphite',
    daily_hours: 4.0,
    peak_hour: 20,
    hard_in_peak: true,
    exam_date: null,
    created_at: acc.createdAt,
  };
  safeStorage.setItem(getLocalProfileKey(acc.id), JSON.stringify(fresh));
  return fresh;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  const fetchProfile = useCallback(async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();

      if (error && error.code !== 'PGRST116') {
        console.warn('Could not fetch profile:', error.message);
        return;
      }

      if (data) {
        setProfile(data);
        if (data.palette) {
          applyPalette(data.palette as PaletteKey);
        }
      }
    } catch (err) {
      console.warn('Profile fetch exception:', err);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      const activeEmail = safeStorage.getItem(LOCAL_SESSION_KEY);
      if (activeEmail) {
        const accounts = loadLocalAccounts();
        const acc = accounts[activeEmail.toLowerCase()];
        if (acc) {
          const localUser = buildLocalUser(acc);
          const localProfile = loadOrCreateLocalProfile(acc);
          setUser(localUser);
          setProfile(localProfile);
          applyPalette(localProfile.palette as PaletteKey);
        }
      }
      setLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchProfile(session.user.id);
      }
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchProfile(session.user.id);
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, [fetchProfile]);

  const signInWithEmail = async (email: string, password: string) => {
    const normalized = email.trim().toLowerCase();
    if (!normalized || !password) {
      return { error: new Error('Email and password are required.') };
    }

    if (!isSupabaseConfigured) {
      const accounts = loadLocalAccounts();
      const acc = accounts[normalized];
      if (!acc) {
        return { error: new Error('No account found for this email. Please sign up first.') };
      }
      const attemptHash = await hashPassword(password, acc.salt);
      if (attemptHash !== acc.passwordHash) {
        return { error: new Error('Incorrect password. Please try again.') };
      }
      const localUser = buildLocalUser(acc);
      const localProfile = loadOrCreateLocalProfile(acc);
      safeStorage.setItem(LOCAL_SESSION_KEY, normalized);
      setUser(localUser);
      setProfile(localProfile);
      applyPalette(localProfile.palette as PaletteKey);
      return { error: null };
    }

    const { error } = await supabase.auth.signInWithPassword({ email: normalized, password });
    return { error: error ? new Error(error.message) : null };
  };

  const signUpWithEmail = async (email: string, password: string, displayName?: string) => {
    const normalized = email.trim().toLowerCase();
    if (!normalized || !normalized.includes('@')) {
      return { error: new Error('Please enter a valid email address.') };
    }
    if (!password || password.length < 6) {
      return { error: new Error('Password must be at least 6 characters.') };
    }

    if (!isSupabaseConfigured) {
      const accounts = loadLocalAccounts();
      if (accounts[normalized]) {
        return { error: new Error('An account with this email already exists. Please sign in.') };
      }
      const salt = Math.random().toString(36).slice(2, 12);
      const passwordHash = await hashPassword(password, salt);
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `user_${Date.now()}`;
      const newAcc: LocalAccountRecord = {
        id,
        email: normalized,
        displayName: displayName?.trim() || normalized.split('@')[0],
        passwordHash,
        salt,
        createdAt: new Date().toISOString(),
      };
      accounts[normalized] = newAcc;
      saveLocalAccounts(accounts);
      safeStorage.setItem(LOCAL_SESSION_KEY, normalized);

      const localUser = buildLocalUser(newAcc);
      const localProfile = loadOrCreateLocalProfile(newAcc);
      setUser(localUser);
      setProfile(localProfile);
      applyPalette(localProfile.palette as PaletteKey);
      return { error: null };
    }

    const { error } = await supabase.auth.signUp({
      email: normalized,
      password,
      options: {
        data: {
          full_name: displayName,
        },
      },
    });
    return { error: error ? new Error(error.message) : null };
  };

  const signInWithGoogle = async (options?: { grantGmailRead?: boolean }) => {
    if (isSupabaseConfigured) {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          scopes: options?.grantGmailRead
            ? 'https://www.googleapis.com/auth/gmail.readonly'
            : undefined,
          redirectTo: window.location.origin,
        },
      });
      return { error: error ? new Error(error.message) : null };
    }

    const clientId = getGoogleClientId();
    if (!clientId) {
      return {
        error: new Error(
          'Google OAuth Client ID is not configured yet. Add VITE_GOOGLE_CLIENT_ID to .env.local or configure it in the Gmail Login page.'
        ),
      };
    }

    try {
      const accessToken = await requestGmailOAuthToken(clientId);
      const gProfile = await fetchGmailUserProfile(accessToken);
      const normalized = gProfile.email.toLowerCase();

      const accounts = loadLocalAccounts();
      let acc = accounts[normalized];
      if (!acc) {
        const salt = Math.random().toString(36).slice(2, 12);
        const id =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `user_${Date.now()}`;
        acc = {
          id,
          email: normalized,
          displayName: gProfile.name || normalized.split('@')[0],
          passwordHash: '',
          salt,
          createdAt: new Date().toISOString(),
        };
        accounts[normalized] = acc;
        saveLocalAccounts(accounts);
      }

      safeStorage.setItem(LOCAL_SESSION_KEY, normalized);
      const localUser = buildLocalUser(acc);
      const localProfile = loadOrCreateLocalProfile(acc);
      setUser(localUser);
      setProfile(localProfile);
      applyPalette(localProfile.palette as PaletteKey);

      saveGmailConnection(acc.id, {
        email: normalized,
        name: gProfile.name,
        mode: 'oauth',
        access_token: accessToken,
        connected_at: new Date().toISOString(),
        last_fetched_at: options?.grantGmailRead ? new Date().toISOString() : null,
      });

      if (options?.grantGmailRead) {
        updateSourcePermission(acc.id, 'email', 'granted');
        const messages = await fetchRecentGmailMessages(accessToken, 15);
        await syncAndExtractMessages(acc.id, messages);
        generateUpcomingReminders(acc.id);
      }

      setIsAuthModalOpen(false);
      return { error: null };
    } catch (err) {
      return { error: err instanceof Error ? err : new Error(String(err)) };
    }
  };

  const signOut = async () => {
    if (!isSupabaseConfigured) {
      safeStorage.removeItem(LOCAL_SESSION_KEY);
      setUser(null);
      setProfile(null);
      return;
    }
    await supabase.auth.signOut();
  };

  const updateProfile = async (updates: Partial<Profile>) => {
    if (!user) return { error: new Error('User not logged in') };

    const updatedProfile = {
      ...(profile || {
        id: user.id,
        display_name: user.user_metadata?.full_name || 'Student',
        timezone: 'Asia/Kolkata',
        palette: 'graphite',
        daily_hours: 4,
        peak_hour: 20,
        hard_in_peak: true,
        exam_date: null,
        created_at: new Date().toISOString(),
      }),
      ...updates,
    };

    setProfile(updatedProfile);
    if (updates.palette) {
      applyPalette(updates.palette as PaletteKey);
    }

    if (isSupabaseConfigured) {
      const { error } = await supabase
        .from('profiles')
        .upsert(updatedProfile)
        .eq('id', user.id);

      if (error) {
        return { error: new Error(error.message) };
      }
    } else {
      safeStorage.setItem(getLocalProfileKey(user.id), JSON.stringify(updatedProfile));
    }

    return { error: null };
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        loading,
        isConfigured: isSupabaseConfigured,
        isAuthModalOpen,
        openAuthModal: () => setIsAuthModalOpen(true),
        closeAuthModal: () => setIsAuthModalOpen(false),
        signInWithEmail,
        signUpWithEmail,
        signInWithGoogle,
        signOut,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

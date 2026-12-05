import { safeStorage } from './api.ts';
import { emitInboxUpdate } from './inbox.ts';
import type { RawInboxMessage } from './types.ts';

const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
].join(' ');

const getGmailConnKey = (userId: string) => `meridian_gmail_conn_${userId}`;
const CLIENT_ID_STORAGE_KEY = 'meridian_google_client_id';

export interface GmailConnection {
  email: string;
  name?: string | null;
  mode: 'oauth' | 'local_preview';
  access_token?: string | null;
  connected_at: string;
  last_fetched_at?: string | null;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            prompt?: string;
            callback: (response: {
              access_token?: string;
              error?: string;
              error_description?: string;
            }) => void;
          }) => {
            requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
          };
        };
      };
    };
  }
}

export function getGoogleClientId(): string {
  const envId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  if (envId && String(envId).trim()) return String(envId).trim();
  const stored = safeStorage.getItem(CLIENT_ID_STORAGE_KEY);
  return stored ? stored.trim() : '';
}

export function setGoogleClientId(clientId: string): void {
  if (clientId.trim()) {
    safeStorage.setItem(CLIENT_ID_STORAGE_KEY, clientId.trim());
  } else {
    safeStorage.removeItem(CLIENT_ID_STORAGE_KEY);
  }
}

export function getGmailConnection(userId: string): GmailConnection | null {
  try {
    const raw = safeStorage.getItem(getGmailConnKey(userId));
    if (raw) return JSON.parse(raw) as GmailConnection;
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveGmailConnection(
  userId: string,
  conn: GmailConnection
): GmailConnection {
  safeStorage.setItem(getGmailConnKey(userId), JSON.stringify(conn));
  emitInboxUpdate();
  return conn;
}

export function disconnectGmail(userId: string): void {
  safeStorage.removeItem(getGmailConnKey(userId));
  emitInboxUpdate();
}

export function isGoogleGsiLoaded(): boolean {
  return Boolean(
    typeof window !== 'undefined' &&
      window.google?.accounts?.oauth2?.initTokenClient
  );
}

export function ensureGoogleGsiLoaded(timeoutMs = 6000): Promise<void> {
  if (isGoogleGsiLoaded()) return Promise.resolve();
  if (typeof document === 'undefined') {
    return Promise.reject(new Error('Browser environment required for Google Sign-In.'));
  }

  return new Promise((resolve, reject) => {
    const start = Date.now();
    const existing = document.querySelector('script[src*="accounts.google.com/gsi/client"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    const interval = window.setInterval(() => {
      if (isGoogleGsiLoaded()) {
        window.clearInterval(interval);
        resolve();
      } else if (Date.now() - start >= timeoutMs) {
        window.clearInterval(interval);
        reject(
          new Error(
            'Google Identity Services could not load. Check your internet connection or disable script-blocking shields for localhost:5180.'
          )
        );
      }
    }, 100);
  });
}

export async function requestGmailOAuthToken(clientId: string): Promise<string> {
  await ensureGoogleGsiLoaded();
  return new Promise((resolve, reject) => {

    const tokenClient = window.google!.accounts!.oauth2!.initTokenClient({
      client_id: clientId,
      scope: GMAIL_SCOPES,
      prompt: 'consent',
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(
            new Error(
              resp.error_description || resp.error || 'Gmail OAuth authorization was cancelled.'
            )
          );
          return;
        }
        resolve(resp.access_token);
      },
    });

    tokenClient.requestAccessToken({ prompt: 'consent' });
  });
}

export async function fetchGmailUserProfile(
  accessToken: string
): Promise<{ email: string; name: string | null }> {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch Google user profile (${res.status})`);
  }
  const data = (await res.json()) as { email?: string; name?: string };
  if (!data.email) {
    throw new Error('Google account did not return an email address.');
  }
  return { email: data.email, name: data.name || null };
}

function decodeBase64Url(encoded: string): string {
  try {
    const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return '';
  }
}

interface GmailPayloadPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPayloadPart[];
}

function extractPlainTextFromPayload(payload?: GmailPayloadPart): string {
  if (!payload) return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }
  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      const found = extractPlainTextFromPayload(part);
      if (found) return found;
    }
    for (const part of payload.parts) {
      if (part.mimeType === 'text/html' && part.body?.data) {
        const html = decodeBase64Url(part.body.data);
        return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      }
    }
  }
  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }
  return '';
}

export async function fetchRecentGmailMessages(
  accessToken: string,
  maxResults = 15
): Promise<RawInboxMessage[]> {
  const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}&q=${encodeURIComponent(
    'newer_than:14d'
  )}`;
  const listRes = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!listRes.ok) {
    throw new Error(`Gmail API error (${listRes.status}): Could not list messages.`);
  }
  const listJson = (await listRes.json()) as {
    messages?: Array<{ id: string }>;
  };
  const messageRefs = listJson.messages || [];
  if (messageRefs.length === 0) return [];

  const fetched = await Promise.all(
    messageRefs.slice(0, maxResults).map(async (ref) => {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${ref.id}?format=full`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (!msgRes.ok) return null;
      const msgData = (await msgRes.json()) as {
        id: string;
        snippet?: string;
        internalDate?: string;
        payload?: GmailPayloadPart & {
          headers?: Array<{ name: string; value: string }>;
        };
      };

      const headers = msgData.payload?.headers || [];
      const getHeader = (name: string) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

      const from = getHeader('From') || 'Gmail Sender';
      const subject = getHeader('Subject') || undefined;
      const bodyText =
        extractPlainTextFromPayload(msgData.payload) || msgData.snippet || '';
      const receivedAt = msgData.internalDate
        ? new Date(Number(msgData.internalDate)).toISOString()
        : new Date().toISOString();

      return {
        id: `gmail_${msgData.id}`,
        source: 'email' as const,
        sender: from,
        subject,
        body: bodyText.slice(0, 2000),
        received_at: receivedAt,
      };
    })
  );

  return fetched.filter((m): m is NonNullable<typeof m> => m !== null);
}

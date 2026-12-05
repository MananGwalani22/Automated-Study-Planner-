import { safeStorage, api } from './api.ts';
import { Topic } from './types.ts';

export interface PrototypeData {
  pal?: string;
  peak?: number;
  daily?: number;
  exam?: number;
  examDate?: string;
  hard?: boolean;
  T?: Array<{
    id: string;
    n: string;
    s: string;
    e: number;
    d: 1 | 2 | 3;
    l?: number;
    m?: 1 | 2 | 3 | 4 | 5 | null;
    done?: boolean;
  }>;
  notes?: Array<{
    id: string;
    title: string;
    text: string;
    sum?: string[];
  }>;
  cards?: Array<{
    q: string;
    a: string;
  }>;
  log?: number[];
  hours?: number[];
}

export function hasPrototypeData(): boolean {
  try {
    const raw = safeStorage.getItem('mer3');
    const alreadyImported = safeStorage.getItem('mer3_imported');
    if (alreadyImported === 'true' || !raw) return false;

    const parsed = JSON.parse(raw);
    return Boolean(
      (parsed.T && parsed.T.length > 0) ||
      (parsed.notes && parsed.notes.length > 0) ||
      (parsed.cards && parsed.cards.length > 0)
    );
  } catch {
    return false;
  }
}

export async function importPrototypeData(userId: string): Promise<{
  topicsCount: number;
  notesCount: number;
  cardsCount: number;
}> {
  const raw = safeStorage.getItem('mer3');
  if (!raw) return { topicsCount: 0, notesCount: 0, cardsCount: 0 };

  const data: PrototypeData = JSON.parse(raw);
  let topicsCount = 0;
  let notesCount = 0;
  let cardsCount = 0;

  // 1. Import Topics
  if (data.T && data.T.length > 0) {
    const topicsToImport: Array<Omit<Topic, 'id' | 'user_id'>> = data.T.map((t) => ({
      name: t.n,
      subject: t.s || 'General',
      est_minutes: t.e || 90,
      difficulty: t.d || 2,
      mastery: t.m ?? null,
      logged_minutes: t.l || 0,
      done: Boolean(t.done),
    }));

    await api.createTopics(userId, topicsToImport);
    topicsCount = topicsToImport.length;
  }

  // 2. Import Notes
  if (data.notes && data.notes.length > 0) {
    for (const n of data.notes) {
      if (n.text) {
        await api.createNote(userId, {
          title: n.title || 'Imported Note',
          body: n.text,
        });
        notesCount++;
      }
    }
  }

  // 3. Import Cards
  if (data.cards && data.cards.length > 0) {
    cardsCount = data.cards.length;
  }

  // 4. Mark imported in local storage to prevent prompt looping
  safeStorage.setItem('mer3_imported', 'true');

  return { topicsCount, notesCount, cardsCount };
}

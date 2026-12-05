import { supabase, isSupabaseConfigured } from './supabase.ts';
import { Topic, StudySession, ProgressData, Note, Flashcard, QuizQuestion } from './types.ts';
import { getSampleTopics } from './sampleData.ts';
import { parseSyllabus as regexParseFallback } from './parser.ts';
import {
  geminiGenerateNotes,
  geminiSummarizeNote,
  geminiGenerateCards,
  geminiGenerateQuiz,
} from './gemini.ts';

// Local storage mock store for offline/demo development, strictly isolated by userId
const getLocalStoreKey = (userId: string) => `meridian_topics_${userId}`;
const getSessionStoreKey = (userId: string) => `meridian_sessions_${userId}`;
const getNotesStoreKey = (userId: string) => `meridian_notes_${userId}`;
const getCardsStoreKey = (userId: string) => `meridian_cards_${userId}`;
const getQuizStoreKey = (userId: string) => `meridian_quiz_${userId}`;

const memoryStorage = new Map<string, string>();

const safeStorage = {
  getItem(key: string): string | null {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
    return memoryStorage.get(key) || null;
  },
  setItem(key: string, val: string): void {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, val);
    } else {
      memoryStorage.set(key, val);
    }
  },
  removeItem(key: string): void {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    } else {
      memoryStorage.delete(key);
    }
  },
  clear(): void {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.clear();
    }
    memoryStorage.clear();
  },
};

export { safeStorage };

function loadLocalTopics(userId: string): Topic[] {
  try {
    const raw = safeStorage.getItem(getLocalStoreKey(userId));
    if (raw) return JSON.parse(raw);
  } catch (err) {
    console.warn('Failed reading local topics:', err);
  }
  return [];
}

function saveLocalTopics(userId: string, topics: Topic[]): void {
  try {
    safeStorage.setItem(getLocalStoreKey(userId), JSON.stringify(topics));
  } catch (err) {
    console.warn('Failed saving local topics:', err);
  }
}

function loadLocalSessions(userId: string): StudySession[] {
  try {
    const raw = safeStorage.getItem(getSessionStoreKey(userId));
    if (raw) return JSON.parse(raw);
  } catch (err) {
    console.warn('Failed reading local sessions:', err);
  }
  return [];
}

function saveLocalSessions(userId: string, sessions: StudySession[]): void {
  try {
    safeStorage.setItem(getSessionStoreKey(userId), JSON.stringify(sessions));
  } catch (err) {
    console.warn('Failed saving local sessions:', err);
  }
}

function loadLocalNotes(userId: string): Note[] {
  try {
    const raw = safeStorage.getItem(getNotesStoreKey(userId));
    if (raw) return JSON.parse(raw);
  } catch (err) {
    console.warn('Failed reading local notes:', err);
  }
  return [];
}

function saveLocalNotes(userId: string, notes: Note[]): void {
  try {
    safeStorage.setItem(getNotesStoreKey(userId), JSON.stringify(notes));
  } catch (err) {
    console.warn('Failed saving local notes:', err);
  }
}

function loadLocalCards(userId: string): Flashcard[] {
  try {
    const raw = safeStorage.getItem(getCardsStoreKey(userId));
    if (raw) return JSON.parse(raw);
  } catch (err) {
    console.warn('Failed reading local cards:', err);
  }
  return [];
}

function saveLocalCards(userId: string, cards: Flashcard[]): void {
  try {
    safeStorage.setItem(getCardsStoreKey(userId), JSON.stringify(cards));
  } catch (err) {
    console.warn('Failed saving local cards:', err);
  }
}

function loadLocalQuizzes(userId: string): QuizQuestion[] {
  try {
    const raw = safeStorage.getItem(getQuizStoreKey(userId));
    if (raw) return JSON.parse(raw);
  } catch (err) {
    console.warn('Failed reading local quizzes:', err);
  }
  return [];
}

function saveLocalQuizzes(userId: string, questions: QuizQuestion[]): void {
  try {
    safeStorage.setItem(getQuizStoreKey(userId), JSON.stringify(questions));
  } catch (err) {
    console.warn('Failed saving local quizzes:', err);
  }
}

export const api = {
  async getTopics(userId: string): Promise<Topic[]> {
    if (!isSupabaseConfigured) {
      return loadLocalTopics(userId);
    }

    const { data: topicsData, error: topicsError } = await supabase
      .from('topics')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true });

    if (topicsError) throw new Error(topicsError.message);

    // Group logged minutes by topic_id from study_sessions
    const { data: sessionData, error: sessionError } = await supabase
      .from('study_sessions')
      .select('topic_id, minutes')
      .eq('user_id', userId);

    if (sessionError) throw new Error(sessionError.message);

    const minutesMap = new Map<string, number>();
    (sessionData || []).forEach((s) => {
      if (s.topic_id) {
        minutesMap.set(s.topic_id, (minutesMap.get(s.topic_id) || 0) + s.minutes);
      }
    });

    return (topicsData || []).map((t) => ({
      ...t,
      logged_minutes: minutesMap.get(t.id) || 0,
    }));
  },

  async createTopics(
    userId: string,
    newTopics: Array<Omit<Topic, 'id' | 'user_id'>>
  ): Promise<Topic[]> {
    if (!isSupabaseConfigured) {
      const existing = loadLocalTopics(userId);
      const added: Topic[] = newTopics.map((t, idx) => ({
        ...t,
        id: `local-t-${Date.now()}-${idx}`,
        user_id: userId,
        logged_minutes: t.logged_minutes || 0,
        mastery: t.mastery ?? null,
        done: t.done ?? false,
      }));
      const combined = [...existing, ...added];
      saveLocalTopics(userId, combined);
      return added;
    }

    const rowsToInsert = newTopics.map((t) => ({
      user_id: userId,
      name: t.name,
      subject: t.subject || 'General',
      est_minutes: t.est_minutes,
      difficulty: t.difficulty,
      mastery: t.mastery ?? null,
      done: t.done ?? false,
    }));

    const { data, error } = await supabase
      .from('topics')
      .insert(rowsToInsert)
      .select('*');

    if (error) throw new Error(error.message);
    return data || [];
  },

  async updateTopic(
    userId: string,
    topicId: string,
    updates: Partial<Topic>
  ): Promise<void> {
    if (!isSupabaseConfigured) {
      const existing = loadLocalTopics(userId);
      const updated = existing.map((t) =>
        t.id === topicId ? { ...t, ...updates } : t
      );
      saveLocalTopics(userId, updated);
      return;
    }

    const { error } = await supabase
      .from('topics')
      .update(updates)
      .eq('id', topicId)
      .eq('user_id', userId);

    if (error) throw new Error(error.message);
  },

  async deleteTopic(userId: string, topicId: string): Promise<void> {
    if (!isSupabaseConfigured) {
      const existing = loadLocalTopics(userId);
      saveLocalTopics(userId, existing.filter((t) => t.id !== topicId));
      return;
    }

    const { error } = await supabase
      .from('topics')
      .delete()
      .eq('id', topicId)
      .eq('user_id', userId);

    if (error) throw new Error(error.message);
  },

  async clearTopics(userId: string): Promise<void> {
    if (!isSupabaseConfigured) {
      saveLocalTopics(userId, []);
      return;
    }

    const { error } = await supabase
      .from('topics')
      .delete()
      .eq('user_id', userId);

    if (error) throw new Error(error.message);
  },

  async seedSampleTopics(userId: string): Promise<Topic[]> {
    const samples = getSampleTopics(userId);
    if (!isSupabaseConfigured) {
      const topicsWithIds: Topic[] = samples.map((s, idx) => ({
        ...s,
        id: `sample-t-${idx + 1}`,
      }));
      saveLocalTopics(userId, topicsWithIds);
      return topicsWithIds;
    }

    // Clear existing topics first to avoid unique constraint collisions
    await this.clearTopics(userId);

    const { data, error } = await supabase
      .from('topics')
      .insert(
        samples.map((s) => ({
          user_id: s.user_id,
          name: s.name,
          subject: s.subject,
          est_minutes: s.est_minutes,
          difficulty: s.difficulty,
          mastery: s.mastery,
          done: s.done,
        }))
      )
      .select('*');

    if (error) throw new Error(error.message);

    // Also seed sample study sessions so logged minutes exist
    const sessionsToInsert = (data || [])
      .map((t) => {
        const sampleMatch = samples.find((s) => s.name === t.name);
        const logged = sampleMatch?.logged_minutes || 0;
        if (logged <= 0) return null;
        return {
          user_id: userId,
          topic_id: t.id,
          mode: 'stopwatch' as const,
          started_at: new Date(Date.now() - 3600000).toISOString(),
          ended_at: new Date().toISOString(),
          minutes: logged,
        };
      })
      .filter((s): s is NonNullable<typeof s> => s !== null);

    if (sessionsToInsert.length > 0) {
      await supabase.from('study_sessions').insert(sessionsToInsert);
    }

    return (data || []).map((t) => {
      const sampleMatch = samples.find((s) => s.name === t.name);
      return {
        ...t,
        logged_minutes: sampleMatch?.logged_minutes || 0,
      };
    });
  },

  async rebalanceTopics(userId: string): Promise<void> {
    const topics = await this.getTopics(userId);
    const toUpdate = topics.filter(
      (t) =>
        !t.done &&
        (t.logged_minutes || 0) > 0 &&
        (t.logged_minutes || 0) < t.est_minutes * 0.5
    );

    for (const t of toUpdate) {
      const newMinutes = Math.round(t.est_minutes * 0.5);
      if (!isSupabaseConfigured) {
        await this.updateTopic(userId, t.id, { logged_minutes: newMinutes });
      } else {
        const diff = newMinutes - (t.logged_minutes || 0);
        if (diff > 0) {
          await supabase.from('study_sessions').insert({
            user_id: userId,
            topic_id: t.id,
            mode: 'stopwatch',
            started_at: new Date().toISOString(),
            ended_at: new Date().toISOString(),
            minutes: diff,
          });
        }
      }
    }
  },

  async adaptEstimates(userId: string, topicId: string): Promise<void> {
    const topics = await this.getTopics(userId);
    const target = topics.find((t) => t.id === topicId);
    if (!target || target.est_minutes <= 0) return;

    const logged = target.logged_minutes || 0;
    const ratio = logged / target.est_minutes;

    const siblings = topics.filter(
      (t) => t.subject === target.subject && !t.done && t.id !== target.id
    );

    for (const sib of siblings) {
      const newEstimate = Math.max(30, Math.round(sib.est_minutes * ratio));
      await this.updateTopic(userId, sib.id, { est_minutes: newEstimate });
    }
  },

  async getSessions(userId: string): Promise<StudySession[]> {
    if (!isSupabaseConfigured) {
      return loadLocalSessions(userId);
    }
    const { data, error } = await supabase
      .from('study_sessions')
      .select('*')
      .eq('user_id', userId)
      .order('started_at', { ascending: false });
    if (error) throw new Error(error.message);
    return data || [];
  },

  async logSession(
    userId: string,
    session: {
      topicId: string | null;
      mode: 'stopwatch' | 'pomodoro';
      startedAt: string;
      endedAt: string;
      minutes: number;
    }
  ): Promise<StudySession> {
    if (session.minutes <= 0) {
      throw new Error('Session minutes must be greater than 0');
    }

    if (!isSupabaseConfigured) {
      const existing = loadLocalSessions(userId);
      const newSession: StudySession = {
        id: `sess-${Date.now()}`,
        user_id: userId,
        topic_id: session.topicId,
        mode: session.mode,
        started_at: session.startedAt,
        ended_at: session.endedAt,
        minutes: session.minutes,
      };
      saveLocalSessions(userId, [newSession, ...existing]);

      if (session.topicId) {
        const topics = loadLocalTopics(userId);
        const updated = topics.map((t) =>
          t.id === session.topicId
            ? { ...t, logged_minutes: (t.logged_minutes || 0) + session.minutes }
            : t
        );
        saveLocalTopics(userId, updated);
      }
      return newSession;
    }

    const { data, error } = await supabase
      .from('study_sessions')
      .insert({
        user_id: userId,
        topic_id: session.topicId,
        mode: session.mode,
        started_at: session.startedAt,
        ended_at: session.endedAt,
        minutes: session.minutes,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return data;
  },

  async getProgress(userId: string): Promise<ProgressData> {
    if (isSupabaseConfigured) {
      const { data, error } = await supabase.rpc('get_progress', { p_user_id: userId });
      if (error) throw new Error(error.message);
      return data as ProgressData;
    }

    // Local / Offline calculation mirroring the SQL function
    const topics = loadLocalTopics(userId);
    const sessions = loadLocalSessions(userId);

    const mosaic = topics.map((t) => ({
      id: t.id,
      name: t.name,
      est_minutes: t.est_minutes,
      logged_minutes: t.logged_minutes || 0,
      difficulty: t.difficulty,
      mastery: t.mastery,
    }));

    // Pace calculation
    const studiedTopics = topics.filter((t) => (t.logged_minutes || 0) > 0);
    const totalEst = studiedTopics.reduce((acc, t) => acc + t.est_minutes, 0);
    const totalLogged = studiedTopics.reduce((acc, t) => acc + (t.logged_minutes || 0), 0);
    const pace = studiedTopics.length > 0 && totalLogged > 0
      ? Math.min(1.0, totalEst / totalLogged)
      : null;

    // Mastery calculation
    const ratedTopics = topics.filter((t) => t.mastery !== null && t.mastery !== undefined);
    const mastery = ratedTopics.length > 0
      ? ratedTopics.reduce((acc, t) => acc + (t.mastery || 0), 0) / ratedTopics.length / 5.0
      : null;

    // Consistency calculation (past 6 days)
    const sixDaysAgo = Date.now() - 6 * 864e5;
    const recentSessions = sessions.filter((s) => new Date(s.started_at).getTime() >= sixDaysAgo);
    const distinctDays = new Set(recentSessions.map((s) => new Date(s.started_at).toDateString()));
    const consistency = distinctDays.size > 0
      ? Math.min(1.0, distinctDays.size / 6.0)
      : null;

    // Overall readiness score
    const scoreParts = [pace, mastery, consistency].filter((x): x is number => x !== null);
    const score = scoreParts.length > 0
      ? Math.round((scoreParts.reduce((a, b) => a + b, 0) / scoreParts.length) * 100)
      : 0;

    // Hours (0..23)
    const hours = Array(24).fill(0);
    sessions.forEach((s) => {
      const hr = new Date(s.started_at).getHours();
      if (hr >= 0 && hr < 24) {
        hours[hr] += s.minutes;
      }
    });

    // Slowest topic
    const slowest = [...studiedTopics].sort((a, b) => {
      const ratioA = (a.logged_minutes || 0) / (a.est_minutes || 1);
      const ratioB = (b.logged_minutes || 0) / (b.est_minutes || 1);
      return ratioB - ratioA;
    })[0];

    return {
      pace,
      mastery,
      consistency,
      score,
      hours,
      slowest_topic: slowest
        ? {
            id: slowest.id,
            name: slowest.name,
            est_minutes: slowest.est_minutes,
            logged_minutes: slowest.logged_minutes || 0,
          }
        : null,
      mosaic,
    };
  },

  async parseSyllabus(text: string): Promise<{
    topics: Array<{
      name: string;
      subject: string;
      difficulty: 1 | 2 | 3;
      est_minutes: number;
    }>;
    source: string;
  }> {
    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase.functions.invoke('parse-syllabus', {
          body: { text },
        });
        if (!error && data?.topics && Array.isArray(data.topics) && data.topics.length > 0) {
          return {
            topics: data.topics,
            source: data.source || 'claude_ai',
          };
        }
      } catch (err) {
        console.warn('Edge function parse-syllabus invocation failed, falling back:', err);
      }
    }

    // Graceful fallback to regex parser
    const fallbackTopics = regexParseFallback(text);
    return {
      topics: fallbackTopics,
      source: 'regex_fallback',
    };
  },

  async getNotes(userId: string): Promise<Note[]> {
    if (!isSupabaseConfigured) {
      return loadLocalNotes(userId);
    }
    const { data, error } = await supabase
      .from('notes')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return data || [];
  },

  async createNote(
    userId: string,
    note: { title: string; body: string; topicId?: string | null }
  ): Promise<Note> {
    if (note.body.length > 50000) {
      throw new Error('Note body exceeds 50,000 character limit');
    }

    let hash = 0;
    for (let i = 0; i < note.body.length; i++) {
      hash = (hash << 5) - hash + note.body.charCodeAt(i);
      hash |= 0;
    }
    const contentHash = Math.abs(hash).toString(36);

    if (!isSupabaseConfigured) {
      const existing = loadLocalNotes(userId);
      const newNote: Note = {
        id: `note-${Date.now()}`,
        user_id: userId,
        topic_id: note.topicId || null,
        title: note.title,
        body: note.body,
        content_hash: contentHash,
        summary: null,
        created_at: new Date().toISOString(),
      };
      saveLocalNotes(userId, [newNote, ...existing]);
      return newNote;
    }

    const { data, error } = await supabase
      .from('notes')
      .insert({
        user_id: userId,
        topic_id: note.topicId || null,
        title: note.title,
        body: note.body,
        content_hash: contentHash,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return data;
  },

  async deleteNote(userId: string, noteId: string): Promise<void> {
    if (!isSupabaseConfigured) {
      const existing = loadLocalNotes(userId);
      saveLocalNotes(userId, existing.filter((n) => n.id !== noteId));
      return;
    }
    const { error } = await supabase
      .from('notes')
      .delete()
      .eq('id', noteId)
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
  },

  async summarizeNote(
    userId: string,
    noteId: string
  ): Promise<{ bullets: string[]; key_terms: string[] }> {
    const notes = await this.getNotes(userId);
    const note = notes.find((n) => n.id === noteId);
    if (!note) throw new Error('Note not found');

    if (note.summary) return note.summary;

    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase.functions.invoke('summarize-note', {
          body: { noteId: note.id, text: note.body },
        });
        if (!error && data?.summary) {
          return data.summary;
        }
      } catch (err) {
        console.warn('Edge function summarize-note failed, using fallback:', err);
      }
    }

    // Direct Gemini AI summarization
    try {
      const aiSummary = await geminiSummarizeNote(note.body);
      if (aiSummary && aiSummary.bullets.length > 0) {
        if (!isSupabaseConfigured) {
          const existing = loadLocalNotes(userId);
          saveLocalNotes(
            userId,
            existing.map((n) => (n.id === noteId ? { ...n, summary: aiSummary } : n))
          );
        }
        return aiSummary;
      }
    } catch (aiErr) {
      console.warn('Gemini summarization failed, falling back to extractive:', aiErr);
    }

    // Local extractive sentence frequency fallback
    const sentences = (note.body.replace(/\s+/g, ' ').match(/[^.!?]+[.!?]/g) || [note.body])
      .map((s) => s.trim())
      .filter((s) => s.length > 25);
    const freq: Record<string, number> = {};
    const words = (x: string) => x.toLowerCase().match(/[a-z]{4,}/g) || [];
    words(note.body).forEach((w) => (freq[w] = (freq[w] || 0) + 1));

    const scored = sentences
      .map((s, idx) => [words(s).reduce((a, w) => a + (freq[w] || 0), 0) / Math.sqrt(s.length), idx] as [number, number])
      .sort((a, b) => b[0] - a[0])
      .slice(0, 4)
      .sort((a, b) => a[1] - b[1])
      .map((x) => sentences[x[1]]);

    const summary = {
      bullets: scored.length ? scored : [note.body.slice(0, 150) + '...'],
      key_terms: Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w]) => w),
    };

    if (!isSupabaseConfigured) {
      const existing = loadLocalNotes(userId);
      saveLocalNotes(
        userId,
        existing.map((n) => (n.id === noteId ? { ...n, summary } : n))
      );
    }

    return summary;
  },

  async getFlashcards(userId: string): Promise<Flashcard[]> {
    if (!isSupabaseConfigured) {
      return loadLocalCards(userId);
    }
    const { data, error } = await supabase
      .from('flashcards')
      .select('*')
      .eq('user_id', userId)
      .order('due_at', { ascending: true });
    if (error) throw new Error(error.message);
    return data || [];
  },

  async getDueCards(userId: string): Promise<Flashcard[]> {
    const nowIso = new Date().toISOString();
    if (!isSupabaseConfigured) {
      const allCards = loadLocalCards(userId);
      return allCards
        .filter((c) => c.due_at <= nowIso)
        .sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime());
    }

    const { data, error } = await supabase
      .from('flashcards')
      .select('*')
      .eq('user_id', userId)
      .lte('due_at', nowIso)
      .order('due_at', { ascending: true });

    if (error) throw new Error(error.message);
    return data || [];
  },

  async reviewCard(
    userId: string,
    cardId: string,
    intervalDays: number
  ): Promise<Flashcard> {
    const cards = await this.getFlashcards(userId);
    const target = cards.find((c) => c.id === cardId);
    if (!target) throw new Error('Flashcard not found');

    const prevInterval = target.interval_days || 0;
    const currentEase = target.ease || 2.5;

    let updatedEase = currentEase;
    if (intervalDays <= prevInterval && prevInterval > 0) {
      updatedEase = Math.max(1.3, currentEase - 0.15);
    } else if (intervalDays > prevInterval) {
      updatedEase = Math.min(3.0, currentEase + 0.15);
    }

    const nextDueAt = new Date(Date.now() + intervalDays * 864e5).toISOString();
    const updatedFields = {
      interval_days: intervalDays,
      ease: parseFloat(updatedEase.toFixed(2)),
      reps: (target.reps || 0) + 1,
      due_at: nextDueAt,
    };

    if (!isSupabaseConfigured) {
      const existing = loadLocalCards(userId);
      const updatedList = existing.map((c) =>
        c.id === cardId ? { ...c, ...updatedFields } : c
      );
      saveLocalCards(userId, updatedList);
      return { ...target, ...updatedFields };
    }

    const { data, error } = await supabase
      .from('flashcards')
      .update(updatedFields)
      .eq('id', cardId)
      .eq('user_id', userId)
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return data;
  },

  async generateCards(
    userId: string,
    noteId: string
  ): Promise<Flashcard[]> {
    const notes = await this.getNotes(userId);
    const note = notes.find((n) => n.id === noteId);
    if (!note) throw new Error('Note not found');

    let generated: Array<{ question: string; answer: string }> = [];

    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase.functions.invoke('generate-cards', {
          body: { noteId: note.id, text: note.body },
        });
        if (!error && data?.cards?.length) {
          generated = data.cards;
        }
      } catch (err) {
        console.warn('generate-cards failed, using fallback:', err);
      }
    }

    if (!generated.length) {
      // Direct Gemini AI flashcard generation
      try {
        const aiCards = await geminiGenerateCards(note.body, note.title);
        if (aiCards && aiCards.length > 0) {
          generated = aiCards;
        }
      } catch (aiErr) {
        console.warn('Gemini generateCards fallback engaged:', aiErr);
      }
    }

    if (!generated.length) {
      // Regex fallback
      const sentences = note.body.replace(/\s+/g, ' ').match(/[^.!?]+[.!?]/g) || [];
      for (const s of sentences) {
        const trimmed = s.trim();
        const m = trimmed.match(/^(.{3,60}?)\s+(?:is|are|means|refers to|is defined as|is called)\s+(.{12,200})[.!?]$/i);
        if (m) {
          generated.push({
            question: `What is ${m[1].replace(/^(the|a|an)\s+/i, '')}?`,
            answer: m[2].trim(),
          });
        }
      }
      if (!generated.length) {
        generated.push({
          question: `Key concept from ${note.title}?`,
          answer: note.body.slice(0, 100),
        });
      }
    }

    const cardsToInsert = generated.map((c) => ({
      user_id: userId,
      note_id: noteId,
      topic_id: note.topic_id,
      question: c.question,
      answer: c.answer,
      due_at: new Date().toISOString(),
      interval_days: 0,
      ease: 2.5,
      reps: 0,
    }));

    if (!isSupabaseConfigured) {
      const existing = loadLocalCards(userId);
      const newCards: Flashcard[] = cardsToInsert.map((c, i) => ({
        ...c,
        id: `card-${Date.now()}-${i}`,
      }));
      saveLocalCards(userId, [...existing, ...newCards]);
      return newCards;
    }

    const { data, error } = await supabase
      .from('flashcards')
      .insert(cardsToInsert)
      .select('*');

    if (error) throw new Error(error.message);
    return data || [];
  },

  async getQuizQuestions(userId: string): Promise<QuizQuestion[]> {
    if (!isSupabaseConfigured) {
      return loadLocalQuizzes(userId);
    }
    const { data, error } = await supabase
      .from('quiz_questions')
      .select('*')
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
    return data || [];
  },

  async generateQuiz(
    userId: string,
    noteId: string
  ): Promise<QuizQuestion[]> {
    const notes = await this.getNotes(userId);
    const note = notes.find((n) => n.id === noteId);
    if (!note) throw new Error('Note not found');

    let questions: Array<{
      question: string;
      options: string[];
      correct_index: number;
      explanation?: string;
    }> = [];

    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase.functions.invoke('generate-quiz', {
          body: { noteId: note.id, text: note.body },
        });
        if (!error && data?.questions?.length) {
          questions = data.questions;
        }
      } catch (err) {
        console.warn('generate-quiz failed, using fallback:', err);
      }
    }

    if (!questions.length) {
      // Direct Gemini AI diagnostic quiz generation
      try {
        const aiQuiz = await geminiGenerateQuiz(note.body, note.title);
        if (aiQuiz && aiQuiz.length > 0) {
          questions = aiQuiz;
        }
      } catch (aiErr) {
        console.warn('Gemini generateQuiz fallback engaged:', aiErr);
      }
    }

    if (!questions.length) {
      questions.push({
        question: `According to "${note.title}", which statement is correct?`,
        options: [
          note.body.slice(0, 50),
          'The concept is deprecated and never used',
          'Only applies to non-standard legacy architectures',
          'Contradicts the primary theorem',
        ],
        correct_index: 0,
        explanation: 'The correct answer is directly stated in your notes.',
      });
    }

    const rowsToInsert = questions.map((q) => ({
      user_id: userId,
      note_id: noteId,
      topic_id: note.topic_id,
      question: q.question,
      options: q.options,
      correct_index: q.correct_index,
      explanation: q.explanation || null,
    }));

    if (!isSupabaseConfigured) {
      const existing = loadLocalQuizzes(userId);
      const newQ: QuizQuestion[] = rowsToInsert.map((r, i) => ({
        ...r,
        id: `quiz-${Date.now()}-${i}`,
      }));
      saveLocalQuizzes(userId, [...existing, ...newQ]);
      return newQ;
    }

    const { data, error } = await supabase
      .from('quiz_questions')
      .insert(rowsToInsert)
      .select('*');

    if (error) throw new Error(error.message);
    return data || [];
  },

  async submitQuizAnswer(
    userId: string,
    attempt: {
      questionId: string;
      chosenIndex: number;
      correct: boolean;
      topicId?: string | null;
    }
  ): Promise<{ newMastery: number | null }> {
    // 1. Record attempt in database
    if (isSupabaseConfigured) {
      await supabase.from('quiz_attempts').insert({
        user_id: userId,
        question_id: attempt.questionId,
        chosen_index: attempt.chosenIndex,
        correct: attempt.correct,
      });
    }

    // 2. Deterministic Mastery Rule (Section 7.2 of Guide):
    // "A correct quiz answer on a topic increases mastery by 1 (max 5).
    // A wrong answer saves the question to a mistakes list and reduces mastery by 1 (min 1)."
    let targetTopic: Topic | undefined;
    const topics = await this.getTopics(userId);

    if (attempt.topicId) {
      targetTopic = topics.find((t) => t.id === attempt.topicId);
    } else {
      targetTopic = topics.find((t) => t.mastery !== null && t.mastery !== undefined);
    }

    if (!targetTopic) return { newMastery: null };

    const currentMastery = targetTopic.mastery || 3;
    const updatedMastery = attempt.correct
      ? Math.min(5, currentMastery + 1)
      : Math.max(1, currentMastery - 1);

    await this.updateTopic(userId, targetTopic.id, { mastery: updatedMastery as 1 | 2 | 3 | 4 | 5 });
    return { newMastery: updatedMastery };
  },

  async generateNoteWithAI(
    userId: string,
    params: {
      topic: string;
      subject?: string;
      focusAreas?: string;
      depth?: 'concise' | 'standard' | 'comprehensive';
      topicId?: string | null;
    }
  ): Promise<Note> {
    const generated = await geminiGenerateNotes(params);
    const createdNote = await this.createNote(userId, {
      title: generated.title || params.topic,
      body: generated.body,
      topicId: params.topicId || null,
    });

    if (generated.key_takeaways && generated.key_takeaways.length > 0) {
      const summary = {
        bullets: generated.key_takeaways,
        key_terms: [params.topic, params.subject || 'Core'].filter(Boolean),
      };
      if (!isSupabaseConfigured) {
        const existing = loadLocalNotes(userId);
        saveLocalNotes(
          userId,
          existing.map((n) => (n.id === createdNote.id ? { ...n, summary } : n))
        );
      }
      createdNote.summary = summary;
    }

    return createdNote;
  },

  async deleteUserData(userId: string): Promise<void> {
    if (!isSupabaseConfigured) {
      safeStorage.removeItem(getLocalStoreKey(userId));
      safeStorage.removeItem(getSessionStoreKey(userId));
      safeStorage.removeItem(getNotesStoreKey(userId));
      safeStorage.removeItem(getCardsStoreKey(userId));
      safeStorage.removeItem(getQuizStoreKey(userId));
      safeStorage.removeItem(`meridian_focus_timer_${userId}`);
      return;
    }

    await Promise.allSettled([
      supabase.from('study_sessions').delete().eq('user_id', userId),
      supabase.from('flashcards').delete().eq('user_id', userId),
      supabase.from('quiz_attempts').delete().eq('user_id', userId),
      supabase.from('quiz_questions').delete().eq('user_id', userId),
      supabase.from('notes').delete().eq('user_id', userId),
      supabase.from('topics').delete().eq('user_id', userId),
      supabase.from('ai_usage').delete().eq('user_id', userId),
      supabase.from('profiles').delete().eq('id', userId),
    ]);

    await supabase.auth.signOut();
  },
};

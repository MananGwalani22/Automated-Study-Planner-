import { describe, it, expect, beforeEach } from 'vitest';
import { safeStorage, api } from '../src/lib/api.ts';
import { hasPrototypeData, importPrototypeData, PrototypeData } from '../src/lib/migration.ts';

describe('Phase 9: Hardening, Migration & Data Deletion', () => {
  const user1 = '00000000-0000-0000-0000-000000000001';

  beforeEach(() => {
    safeStorage.clear();
  });

  it('detects existing prototype "mer3" data in storage', () => {
    expect(hasPrototypeData()).toBe(false);

    const prototypeData: PrototypeData = {
      pal: 'paper',
      daily: 5,
      T: [
        { id: 'p-1', n: 'Compiler Design', s: 'CS', e: 120, d: 3, l: 30, m: 4, done: true },
      ],
      notes: [{ id: 'n-1', title: 'Lexical Analysis', text: 'Tokens and lexemes in compiler frontends.' }],
    };

    safeStorage.setItem('mer3', JSON.stringify(prototypeData));
    expect(hasPrototypeData()).toBe(true);

    // If marked imported, it should not prompt again
    safeStorage.setItem('mer3_imported', 'true');
    expect(hasPrototypeData()).toBe(false);
  });

  it('imports prototype data into the active user account', async () => {
    const prototypeData: PrototypeData = {
      T: [
        { id: 'p-1', n: 'Computer Networks', s: 'CS', e: 100, d: 2, l: 40, m: 3, done: true },
        { id: 'p-2', n: 'TCP Congestion Control', s: 'CS', e: 90, d: 3, l: 0, m: null, done: false },
      ],
      notes: [
        { id: 'n-1', title: 'TCP Handshake', text: 'SYN, SYN-ACK, ACK sequence for reliable connection.' },
      ],
    };

    safeStorage.setItem('mer3', JSON.stringify(prototypeData));

    const result = await importPrototypeData(user1);
    expect(result.topicsCount).toBe(2);
    expect(result.notesCount).toBe(1);

    const userTopics = await api.getTopics(user1);
    expect(userTopics).toHaveLength(2);
    expect(userTopics.some((t) => t.name === 'Computer Networks')).toBe(true);

    const userNotes = await api.getNotes(user1);
    expect(userNotes).toHaveLength(1);
    expect(userNotes[0].title).toBe('TCP Handshake');
  });

  it('permanently deletes all user data when "Delete My Data" is triggered', async () => {
    // 1. Create topic and session
    await api.createTopics(user1, [
      {
        name: 'Distributed Systems',
        subject: 'CS',
        est_minutes: 120,
        difficulty: 3,
        mastery: 4,
        done: false,
      },
    ]);

    await api.createNote(user1, {
      title: 'Paxos Consensus',
      body: 'Paxos is a family of protocols for solving consensus in a network of unreliable processors.',
    });

    let topics = await api.getTopics(user1);
    let notes = await api.getNotes(user1);
    expect(topics.length).toBeGreaterThan(0);
    expect(notes.length).toBeGreaterThan(0);

    // 2. Trigger Delete My Data
    await api.deleteUserData(user1);

    // 3. Verify everything is wiped for user1
    topics = await api.getTopics(user1);
    notes = await api.getNotes(user1);
    const sessions = await api.getSessions(user1);
    const cards = await api.getFlashcards(user1);

    expect(topics).toHaveLength(0);
    expect(notes).toHaveLength(0);
    expect(sessions).toHaveLength(0);
    expect(cards).toHaveLength(0);
  });
});

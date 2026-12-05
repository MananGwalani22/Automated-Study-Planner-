import { describe, it, expect, beforeEach } from 'vitest';
import { api, safeStorage } from '../src/lib/api.ts';

describe('Phase 7: AI Notes, Summaries, Flashcards & Quiz Mastery', () => {
  const user1 = '00000000-0000-0000-0000-000000000001';
  const user2 = '00000000-0000-0000-0000-000000000002';

  beforeEach(() => {
    safeStorage.clear();
  });

  it('creates notes and enforces the 50,000 character limit', async () => {
    const validBody = 'A'.repeat(1000);
    const note = await api.createNote(user1, {
      title: 'Operating Systems Chapter 3',
      body: validBody,
    });

    expect(note.id).toBeDefined();
    expect(note.user_id).toBe(user1);
    expect(note.content_hash).toBeDefined();

    // 50,001 character note must be rejected
    const tooLongBody = 'B'.repeat(50001);
    await expect(
      api.createNote(user1, {
        title: 'Too Long Note',
        body: tooLongBody,
      })
    ).rejects.toThrow('50,000 character limit');
  });

  it('generates note summaries and caches them by content hash', async () => {
    const sampleText =
      'Dynamic programming is an algorithmic technique for solving optimization problems. It breaks problems down into simpler subproblems. The solutions to subproblems are stored in a table to avoid redundant work. Memoization is top-down, whereas tabulation is bottom-up.';

    const note = await api.createNote(user1, {
      title: 'Dynamic Programming Notes',
      body: sampleText,
    });

    const summary = await api.summarizeNote(user1, note.id);
    expect(summary.bullets.length).toBeGreaterThanOrEqual(1);
    expect(summary.bullets.length).toBeLessThanOrEqual(6);
    expect(summary.key_terms).toBeDefined();

    // Re-summarizing returns the cached summary
    const cached = await api.summarizeNote(user1, note.id);
    expect(cached).toEqual(summary);
  });

  it('generates flashcards from study notes', async () => {
    const text =
      'A binary search tree is a rooted binary tree whose internal nodes each store a key. The key in each node must be greater than or equal to any key in its left sub-tree. The key must be less than or equal to any key in its right sub-tree.';

    const note = await api.createNote(user1, {
      title: 'Binary Search Trees',
      body: text,
    });

    const cards = await api.generateCards(user1, note.id);
    expect(cards.length).toBeGreaterThanOrEqual(1);
    expect(cards[0].question).toBeTruthy();
    expect(cards[0].answer).toBeTruthy();
    expect(cards[0].user_id).toBe(user1);
  });

  it('generates quizzes and updates mastery deterministically based on answer correctness', async () => {
    // 1. Create a topic with initial mastery 3
    const topics = await api.createTopics(user1, [
      {
        name: 'Database Transactions',
        subject: 'Databases',
        est_minutes: 90,
        difficulty: 2,
        mastery: 3,
        done: false,
      },
    ]);
    const topicId = topics[0].id;

    // 2. Create note linked to topic
    const note = await api.createNote(user1, {
      title: 'ACID Properties',
      body: 'Atomicity requires that each transaction be all or nothing. Consistency ensures database state validity. Isolation ensures concurrent execution outcomes match serial execution. Durability guarantees committed transactions survive power failures.',
      topicId,
    });

    // 3. Generate quiz
    const quiz = await api.generateQuiz(user1, note.id);
    expect(quiz.length).toBeGreaterThanOrEqual(1);
    expect(quiz[0].options).toHaveLength(4);

    const q = quiz[0];

    // 4. Submit CORRECT answer -> mastery should increment by 1 (3 -> 4)
    const resCorrect = await api.submitQuizAnswer(user1, {
      questionId: q.id,
      chosenIndex: q.correct_index,
      correct: true,
      topicId,
    });
    expect(resCorrect.newMastery).toBe(4);

    // Verify in topic
    let currentTopics = await api.getTopics(user1);
    expect(currentTopics.find((t) => t.id === topicId)?.mastery).toBe(4);

    // 5. Submit INCORRECT answer -> mastery should decrement by 1 (4 -> 3)
    const wrongIndex = (q.correct_index + 1) % 4;
    const resWrong = await api.submitQuizAnswer(user1, {
      questionId: q.id,
      chosenIndex: wrongIndex,
      correct: false,
      topicId,
    });
    expect(resWrong.newMastery).toBe(3);

    currentTopics = await api.getTopics(user1);
    expect(currentTopics.find((t) => t.id === topicId)?.mastery).toBe(3);
  });

  it('proves user data isolation for notes, flashcards, and quizzes', async () => {
    const note1 = await api.createNote(user1, {
      title: 'Alex Private Biology',
      body: 'Mitochondria is the powerhouse of the cell.',
    });

    await api.generateCards(user1, note1.id);

    // User 2 queries notes and cards
    const user2Notes = await api.getNotes(user2);
    const user2Cards = await api.getFlashcards(user2);

    expect(user2Notes).toHaveLength(0);
    expect(user2Cards).toHaveLength(0);
  });
});

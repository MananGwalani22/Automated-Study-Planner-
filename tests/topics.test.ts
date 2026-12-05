import { describe, it, expect, beforeEach } from 'vitest';
import { parseSyllabus } from '../src/lib/parser.ts';
import { getSampleTopics } from '../src/lib/sampleData.ts';
import { api, safeStorage } from '../src/lib/api.ts';

describe('Phase 2: Syllabus Parser & Topics', () => {
  it('correctly parses syllabus into topics grouped by subject', () => {
    const syllabus = `
      Physics: Thermodynamics, Heat Transfer
      Algorithms: Sorting Analysis, Dynamic Programming
      Databases: SQL Joins
    `;

    const parsed = parseSyllabus(syllabus);
    expect(parsed).toHaveLength(5);

    const thermo = parsed.find((p) => p.name === 'Thermodynamics');
    expect(thermo).toBeDefined();
    expect(thermo?.subject).toBe('Physics');
    expect(thermo?.difficulty).toBe(3); // 'Thermodynamics' matched hard regex keyword

    const joins = parsed.find((p) => p.name === 'SQL Joins');
    expect(joins).toBeDefined();
    expect(joins?.subject).toBe('Databases');
    expect(joins?.est_minutes).toBeGreaterThan(0);
  });

  it('generates 16 sample topics from prototype sample seed', () => {
    const samples = getSampleTopics('user-1');
    expect(samples).toHaveLength(16);
    expect(samples[0].name).toBe('Thermodynamics');
    expect(samples[0].difficulty).toBe(3);
    expect(samples[2].name).toBe('Binary Trees');
  });
});

describe('Phase 2: Topics CRUD & Business Logic', () => {
  const user1 = '00000000-0000-0000-0000-000000000001';
  const user2 = '00000000-0000-0000-0000-000000000002';

  beforeEach(async () => {
    safeStorage.clear();
  });

  it('creates, reads, updates, and deletes topics per user', async () => {
    await api.createTopics(user1, [
      {
        name: 'Linear Algebra',
        subject: 'Mathematics',
        est_minutes: 120,
        difficulty: 2,
        mastery: null,
        done: false,
      },
    ]);

    let topics = await api.getTopics(user1);
    expect(topics).toHaveLength(1);
    expect(topics[0].name).toBe('Linear Algebra');

    // Update mastery
    await api.updateTopic(user1, topics[0].id, { mastery: 4, done: true });
    topics = await api.getTopics(user1);
    expect(topics[0].mastery).toBe(4);
    expect(topics[0].done).toBe(true);

    // User 2 cannot see User 1 topics
    const user2Topics = await api.getTopics(user2);
    expect(user2Topics).toHaveLength(0);

    // Delete topic
    await api.deleteTopic(user1, topics[0].id);
    topics = await api.getTopics(user1);
    expect(topics).toHaveLength(0);
  });

  it('rebalances carried-over topics under 50% completion', async () => {
    await api.createTopics(user1, [
      {
        name: 'Calculus I',
        subject: 'Math',
        est_minutes: 100,
        difficulty: 2,
        logged_minutes: 20, // 20% < 50%
        mastery: null,
        done: false,
      },
      {
        name: 'Calculus II',
        subject: 'Math',
        est_minutes: 100,
        difficulty: 3,
        logged_minutes: 80, // 80% > 50%
        mastery: 4,
        done: false,
      },
    ]);

    await api.rebalanceTopics(user1);

    const topics = await api.getTopics(user1);
    const calc1 = topics.find((t) => t.name === 'Calculus I');
    const calc2 = topics.find((t) => t.name === 'Calculus II');

    expect(calc1?.logged_minutes).toBe(50); // Lifted to 50%
    expect(calc2?.logged_minutes).toBe(80); // Unchanged
  });

  it('adapts sibling estimates when a topic takes longer than estimated', async () => {
    const created = await api.createTopics(user1, [
      {
        name: 'Topic A',
        subject: 'Physics',
        est_minutes: 100,
        difficulty: 2,
        logged_minutes: 150, // Took 1.5x of estimate
        mastery: 4,
        done: true,
      },
      {
        name: 'Topic B',
        subject: 'Physics',
        est_minutes: 100, // Sibling topic in Physics
        difficulty: 2,
        logged_minutes: 0,
        mastery: null,
        done: false,
      },
      {
        name: 'Topic C',
        subject: 'Databases', // Different subject
        est_minutes: 100,
        difficulty: 2,
        logged_minutes: 0,
        mastery: null,
        done: false,
      },
    ]);

    const topicA = created.find((t) => t.name === 'Topic A')!;
    await api.adaptEstimates(user1, topicA.id);

    const updated = await api.getTopics(user1);
    const topicB = updated.find((t) => t.name === 'Topic B')!;
    const topicC = updated.find((t) => t.name === 'Topic C')!;

    // Topic B scaled by 1.5x (100 -> 150)
    expect(topicB.est_minutes).toBe(150);
    // Topic C in another subject remains untouched
    expect(topicC.est_minutes).toBe(100);
  });
});

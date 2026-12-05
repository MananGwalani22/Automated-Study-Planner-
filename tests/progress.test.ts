import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { api, safeStorage } from '../src/lib/api.ts';

describe('Phase 5: Progress SQL Function & Aggregation', () => {
  const user1 = '00000000-0000-0000-0000-000000000001';
  const user2 = '00000000-0000-0000-0000-000000000002';

  beforeEach(() => {
    safeStorage.clear();
  });

  it('defines get_progress SQL function in migrations', () => {
    const migrationPath = path.resolve(
      __dirname,
      '../supabase/migrations/20261126000001_get_progress.sql'
    );
    const sql = fs.readFileSync(migrationPath, 'utf-8');

    expect(sql).toContain('create or replace function public.get_progress');
    expect(sql).toContain('p_user_id uuid');
    expect(sql).toContain('returns jsonb');
    expect(sql).toContain('v_pace');
    expect(sql).toContain('v_mastery');
    expect(sql).toContain('v_consistency');
    expect(sql).toContain('v_hours');
    expect(sql).toContain('v_slowest_topic');
  });

  it('computes pace, mastery, consistency and readiness score correctly', async () => {
    // Seed sample topics with known values
    await api.seedSampleTopics(user1);

    // Add study session today at 20:00 (8 PM)
    await api.logSession(user1, {
      topicId: 'sample-t-1', // Thermodynamics (est 150m)
      mode: 'stopwatch',
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
      minutes: 70,
    });

    const progress = await api.getProgress(user1);

    expect(progress).toBeDefined();
    expect(progress.mosaic.length).toBe(16);

    // Pace should be defined since topics have been studied
    expect(progress.pace).not.toBeNull();
    expect(progress.pace!).toBeGreaterThan(0);
    expect(progress.pace!).toBeLessThanOrEqual(1.0);

    // Mastery should be defined since sample topics have mastery values
    expect(progress.mastery).not.toBeNull();
    expect(progress.mastery!).toBeGreaterThan(0);
    expect(progress.mastery!).toBeLessThanOrEqual(1.0);

    // Overall readiness score should be within 0-100
    expect(progress.score).toBeGreaterThan(0);
    expect(progress.score).toBeLessThanOrEqual(100);

    // Best hours array should have 24 hours
    expect(progress.hours).toHaveLength(24);
    const currentHour = new Date().getHours();
    expect(progress.hours[currentHour]).toBeGreaterThanOrEqual(70);

    // Slowest topic should be identified
    expect(progress.slowest_topic).toBeDefined();
    expect(progress.slowest_topic?.name).toBeTruthy();
  });

  it('returns empty progress state when user has no study history', async () => {
    const progress = await api.getProgress(user2);

    expect(progress.mosaic).toHaveLength(0);
    expect(progress.pace).toBeNull();
    expect(progress.mastery).toBeNull();
    expect(progress.consistency).toBeNull();
    expect(progress.score).toBe(0);
    expect(progress.slowest_topic).toBeNull();
    expect(progress.hours.every((h) => h === 0)).toBe(true);
  });
});

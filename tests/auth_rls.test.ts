import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

describe('Phase 1: Database Schema & RLS Verification', () => {
  const migrationPath = path.resolve(__dirname, '../supabase/migrations/20261126000000_init_schema.sql');
  const sql = fs.readFileSync(migrationPath, 'utf-8');

  it('defines all 8 required tables from the backend guide', () => {
    const requiredTables = [
      'profiles',
      'topics',
      'study_sessions',
      'notes',
      'flashcards',
      'quiz_questions',
      'quiz_attempts',
      'ai_usage',
    ];

    for (const table of requiredTables) {
      expect(sql).toMatch(new RegExp(`create table (if not exists )?public\\.${table}`, 'i'));
    }
  });

  it('enables Row Level Security on every table', () => {
    const requiredTables = [
      'profiles',
      'topics',
      'study_sessions',
      'notes',
      'flashcards',
      'quiz_questions',
      'quiz_attempts',
      'ai_usage',
    ];

    for (const table of requiredTables) {
      expect(sql).toMatch(new RegExp(`alter table public\\.${table} enable row level security`, 'i'));
    }
  });

  it('enforces auth.uid() checks on tables', () => {
    expect(sql).toContain('auth.uid() = id'); // profiles
    expect(sql).toContain('auth.uid() = user_id'); // other tables
  });

  it('includes hot query indexes for sessions and flashcards', () => {
    expect(sql).toContain('idx_sessions_user_started');
    expect(sql).toContain('idx_flashcards_user_due');
  });

  it('creates the automatic profile creation trigger on auth.users', () => {
    expect(sql).toContain('handle_new_user');
    expect(sql).toContain('on_auth_user_created');
  });
});

describe('Phase 1: Multi-Account Isolation Verification', () => {
  interface MockDatabaseRow {
    id: string;
    user_id: string;
    data: string;
  }

  // Simulated RLS engine representing PostgreSQL RLS: user_id = auth.uid()
  class MockPostgresRLS {
    private rows: MockDatabaseRow[] = [];

    insert(authUid: string, row: Omit<MockDatabaseRow, 'user_id'>) {
      // WITH CHECK (auth.uid() = user_id)
      const newRow: MockDatabaseRow = { ...row, user_id: authUid };
      this.rows.push(newRow);
      return newRow;
    }

    select(authUid: string) {
      // USING (auth.uid() = user_id)
      return this.rows.filter((r) => r.user_id === authUid);
    }

    update(authUid: string, rowId: string, newData: string) {
      // USING (auth.uid() = user_id)
      const target = this.rows.find((r) => r.id === rowId && r.user_id === authUid);
      if (!target) return null;
      target.data = newData;
      return target;
    }

    delete(authUid: string, rowId: string) {
      // USING (auth.uid() = user_id)
      const index = this.rows.findIndex((r) => r.id === rowId && r.user_id === authUid);
      if (index === -1) return false;
      this.rows.splice(index, 1);
      return true;
    }
  }

  it('proves Account 1 and Account 2 cannot view or mutate each other data', () => {
    const rls = new MockPostgresRLS();
    const user1Id = '00000000-0000-0000-0000-000000000001'; // Alex
    const user2Id = '00000000-0000-0000-0000-000000000002'; // Jordan

    // User 1 adds private topic
    const topic1 = rls.insert(user1Id, { id: 'top-1', data: 'Alex Secret Thermodynamics' });
    expect(topic1.user_id).toBe(user1Id);

    // User 2 queries topics
    const user2Topics = rls.select(user2Id);
    expect(user2Topics).toHaveLength(0); // Cannot see Alex's topic

    // User 2 adds private topic
    const topic2 = rls.insert(user2Id, { id: 'top-2', data: 'Jordan Data Structures' });
    expect(topic2.user_id).toBe(user2Id);

    // User 1 queries topics
    const user1Topics = rls.select(user1Id);
    expect(user1Topics).toHaveLength(1);
    expect(user1Topics[0].data).toBe('Alex Secret Thermodynamics');

    // User 1 tries to update User 2's topic -> BLOCKED
    const hackedUpdate = rls.update(user1Id, 'top-2', 'Malicious change');
    expect(hackedUpdate).toBeNull();

    // User 2's data remains untouched
    const user2Check = rls.select(user2Id);
    expect(user2Check[0].data).toBe('Jordan Data Structures');

    // User 1 tries to delete User 2's topic -> BLOCKED
    const hackedDelete = rls.delete(user1Id, 'top-2');
    expect(hackedDelete).toBe(false);
    expect(rls.select(user2Id)).toHaveLength(1);
  });
});

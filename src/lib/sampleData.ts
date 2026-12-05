import { Topic } from './types.ts';

export const RAW_SAMPLE_TOPICS: [string, string, number, 1 | 2 | 3, number, 1 | 2 | 3 | 4 | 5 | null][] = [
  ['Thermodynamics', 'Physics', 150, 3, 70, 4],
  ['Heat Transfer', 'Physics', 120, 2, 0, null],
  ['Binary Trees', 'Data Structures', 120, 2, 95, 5],
  ['Graph Algorithms', 'Data Structures', 150, 3, 110, 3],
  ['Hash Tables', 'Data Structures', 90, 2, 40, 4],
  ['Sorting Analysis', 'Algorithms', 100, 2, 0, null],
  ['Dynamic Programming', 'Algorithms', 160, 3, 170, 2],
  ['Greedy Methods', 'Algorithms', 80, 1, 0, null],
  ['Process Scheduling', 'Operating Systems', 110, 2, 60, 3],
  ['Deadlocks', 'Operating Systems', 90, 2, 0, null],
  ['Virtual Memory', 'Operating Systems', 120, 3, 0, null],
  ['Normalization', 'Databases', 90, 2, 80, 5],
  ['SQL Joins', 'Databases', 70, 1, 65, 4],
  ['Transactions', 'Databases', 100, 2, 0, null],
  ['Indexing', 'Databases', 80, 2, 0, null],
  ['Fourier Series', 'Mathematics', 130, 3, 0, null],
];

export function getSampleTopics(userId: string): Omit<Topic, 'id'>[] {
  return RAW_SAMPLE_TOPICS.map(([name, subject, est_minutes, difficulty, logged_minutes, mastery]) => ({
    user_id: userId,
    name,
    subject,
    est_minutes,
    difficulty,
    mastery,
    logged_minutes,
    done: logged_minutes > 0 && (mastery !== null && mastery >= 3),
  }));
}

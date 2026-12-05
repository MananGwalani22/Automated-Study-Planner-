export interface Profile {
  id: string;
  display_name: string | null;
  timezone: string;
  palette: string;
  daily_hours: number;
  peak_hour: number;
  hard_in_peak: boolean;
  exam_date: string | null;
  created_at: string;
  // User-Defined Routine & Burnout Guard
  work_start?: string | null;
  work_end?: string | null;
  work_days?: number[];
  routine_context?: UserRoutineContext | null;
  burnout_guard_enabled?: boolean;
  // Screen Time & Digital Fatigue
  screen_time_permission?: 'prompt' | 'granted' | 'denied';
  today_screen_time_minutes?: number;
  auto_adjust_workload?: boolean;
}

export interface UserRoutineContext {
  has_commitments: boolean;
  commitment_label?: string; // e.g. "Work", "University", "Job"
  commitment_start?: string; // e.g. "09:00"
  commitment_end?: string;   // e.g. "17:00"
  commitment_days: number[]; // 0=Sun, 1=Mon, ..., 6=Sat
  wake_time: string;         // e.g. "07:00"
  sleep_time: string;        // e.g. "23:00"
  peak_focus_time: string;   // e.g. "Morning", "Afternoon", "Evening", "Night"
  daily_screen_time_hours?: number;
  sustainable_daily_hours?: number;
  fatigue_notes?: string;
  burnout_guard_enabled: boolean;
}

export type UserRoutine = UserRoutineContext;

export interface AIRoutineOptimization {
  analysis: string;
  burnout_risk: 'low' | 'moderate' | 'high' | 'critical';
  recommended_weekday_hours: number;
  recommended_weekend_hours: number;
  study_windows: Array<{
    start: string;
    end: string;
    label: string;
    intensity: 'light' | 'moderate' | 'deep';
  }>;
  tips: string[];
}

export interface ScreenTimeReport {
  permission: 'prompt' | 'granted' | 'denied';
  today_minutes: number;
  category_breakdown: {
    work_tools_minutes: number;
    social_entertainment_minutes: number;
    study_reading_minutes: number;
    other_minutes: number;
  };
  fatigue_level: 'low' | 'moderate' | 'high' | 'severe';
  workload_reduction_pct: number; // e.g. 0, 15, 30, 50
  recommendation: string;
}

export interface Topic {
  id: string;
  user_id: string;
  name: string;
  subject: string;
  est_minutes: number;
  difficulty: 1 | 2 | 3;
  mastery: 1 | 2 | 3 | 4 | 5 | null;
  done: boolean;
  created_at?: string;
  // Computed fields:
  logged_minutes?: number;
}

export interface StudySession {
  id: string;
  user_id: string;
  topic_id: string | null;
  mode: 'stopwatch' | 'pomodoro';
  started_at: string;
  ended_at: string;
  minutes: number;
}

export interface Note {
  id: string;
  user_id: string;
  topic_id: string | null;
  title: string;
  body: string;
  content_hash: string;
  summary: {
    bullets: string[];
    key_terms: string[];
  } | null;
  created_at?: string;
}

export interface Flashcard {
  id: string;
  user_id: string;
  note_id: string | null;
  topic_id: string | null;
  question: string;
  answer: string;
  due_at: string;
  interval_days: number;
  ease: number;
  reps: number;
}

export interface QuizQuestion {
  id: string;
  user_id: string;
  note_id: string | null;
  topic_id: string | null;
  question: string;
  options: string[];
  correct_index: number;
  explanation: string | null;
}

export interface QuizAttempt {
  id: string;
  user_id: string;
  question_id: string;
  chosen_index: number;
  correct: boolean;
  answered_at: string;
}

export interface ProgressData {
  pace: number | null;
  mastery: number | null;
  consistency: number | null;
  score: number;
  hours: number[]; // 24 numbers
  slowest_topic: {
    id: string;
    name: string;
    est_minutes: number;
    logged_minutes: number;
  } | null;
  mosaic: Array<{
    id: string;
    name: string;
    est_minutes: number;
    logged_minutes: number;
    difficulty: 1 | 2 | 3;
    mastery: number | null;
  }>;
}

export type ViewKey = 'plan' | 'inbox' | 'gmail-login' | 'schedule' | 'focus' | 'learn' | 'progress' | 'look' | 'privacy';

export type MessageSourcePermission = 'prompt' | 'granted' | 'denied';

export type CalendarEventCategory = 'meeting' | 'lecture' | 'event' | 'task';

export interface RawInboxMessage {
  id: string;
  source: 'email' | 'message';
  sender: string;
  subject?: string;
  body: string;
  received_at: string;
  processed?: boolean;
}

export interface CalendarEvent {
  id: string;
  user_id: string;
  title: string;
  category: CalendarEventCategory;
  date: string; // YYYY-MM-DD
  time: string | null; // HH:MM (24h) if mentioned, otherwise null
  end_time?: string | null;
  location?: string | null;
  priority: 'high' | 'medium' | 'low';
  source_type: 'email' | 'message' | 'manual';
  source_sender?: string | null;
  summary?: string | null;
  done: boolean;
  created_at: string;
}

export interface InboxNotification {
  id: string;
  user_id: string;
  event_id?: string | null;
  title: string;
  body: string;
  category: CalendarEventCategory | 'system';
  event_date?: string | null;
  event_time?: string | null;
  read: boolean;
  created_at: string;
}

export interface InboxAccessSettings {
  email_permission: MessageSourcePermission;
  messages_permission: MessageSourcePermission;
  last_synced_at: string | null;
}

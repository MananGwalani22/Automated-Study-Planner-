-- ==============================================================================
-- Meridian Study Planner — Initial Database Schema & RLS Policies
-- ==============================================================================

-- 1. Profiles Table (extends auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text,
  timezone text not null default 'Asia/Kolkata',
  palette text not null default 'graphite',
  daily_hours numeric(3,1) not null default 4.0 check (daily_hours between 1 and 8),
  peak_hour int not null default 20 check (peak_hour between 0 and 23),
  hard_in_peak boolean not null default true,
  exam_date date,
  created_at timestamptz default now()
);

-- 2. Topics Table
create table if not exists public.topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  subject text not null default 'General',
  est_minutes int not null check (est_minutes > 0),
  difficulty int not null check (difficulty between 1 and 3),
  mastery int check (mastery between 1 and 5),
  done boolean not null default false,
  created_at timestamptz default now(),
  unique (user_id, name)
);

-- 3. Study Sessions Table
create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  topic_id uuid references public.topics(id) on delete set null,
  mode text not null check (mode in ('stopwatch','pomodoro')),
  started_at timestamptz not null,
  ended_at timestamptz not null,
  minutes int not null check (minutes > 0)
);

-- 4. Notes Table
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  topic_id uuid references public.topics(id) on delete set null,
  title text not null,
  body text not null check (length(body) <= 50000),
  content_hash text not null,
  summary jsonb,
  created_at timestamptz default now()
);

-- 5. Flashcards Table (Spaced Repetition)
create table if not exists public.flashcards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  note_id uuid references public.notes(id) on delete cascade,
  topic_id uuid references public.topics(id) on delete set null,
  question text not null,
  answer text not null,
  due_at timestamptz not null default now(),
  interval_days int not null default 0,
  ease numeric(3,2) not null default 2.5,
  reps int not null default 0
);

-- 6. Quiz Questions Table
create table if not exists public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  note_id uuid references public.notes(id) on delete cascade,
  topic_id uuid references public.topics(id) on delete set null,
  question text not null,
  options jsonb not null,
  correct_index int not null,
  explanation text
);

-- 7. Quiz Attempts Table
create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  question_id uuid references public.quiz_questions(id) on delete cascade,
  chosen_index int not null,
  correct boolean not null,
  answered_at timestamptz default now()
);

-- 8. AI Usage Table
create table if not exists public.ai_usage (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  feature text not null,
  input_tokens int,
  output_tokens int,
  created_at timestamptz default now()
);

-- ==============================================================================
-- Hot Query Indexes (as specified in Backend Guide Section 14)
-- ==============================================================================
create index if not exists idx_sessions_user_started on public.study_sessions(user_id, started_at);
create index if not exists idx_flashcards_user_due on public.flashcards(user_id, due_at);
create index if not exists idx_topics_user on public.topics(user_id);
create index if not exists idx_notes_user on public.notes(user_id);

-- ==============================================================================
-- Enable Row Level Security (RLS) on EVERY Table
-- ==============================================================================
alter table public.profiles enable row level security;
alter table public.topics enable row level security;
alter table public.study_sessions enable row level security;
alter table public.notes enable row level security;
alter table public.flashcards enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.ai_usage enable row level security;

-- Profiles Policies: users can only view and update their own profile
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id);

create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

-- Topics Policies: users can only manage their own topics
create policy "Users can view own topics"
  on public.topics for select
  using (auth.uid() = user_id);

create policy "Users can insert own topics"
  on public.topics for insert
  with check (auth.uid() = user_id);

create policy "Users can update own topics"
  on public.topics for update
  using (auth.uid() = user_id);

create policy "Users can delete own topics"
  on public.topics for delete
  using (auth.uid() = user_id);

-- Study Sessions Policies
create policy "Users can view own study_sessions"
  on public.study_sessions for select
  using (auth.uid() = user_id);

create policy "Users can insert own study_sessions"
  on public.study_sessions for insert
  with check (auth.uid() = user_id);

create policy "Users can update own study_sessions"
  on public.study_sessions for update
  using (auth.uid() = user_id);

create policy "Users can delete own study_sessions"
  on public.study_sessions for delete
  using (auth.uid() = user_id);

-- Notes Policies
create policy "Users can view own notes"
  on public.notes for select
  using (auth.uid() = user_id);

create policy "Users can insert own notes"
  on public.notes for insert
  with check (auth.uid() = user_id);

create policy "Users can update own notes"
  on public.notes for update
  using (auth.uid() = user_id);

create policy "Users can delete own notes"
  on public.notes for delete
  using (auth.uid() = user_id);

-- Flashcards Policies
create policy "Users can view own flashcards"
  on public.flashcards for select
  using (auth.uid() = user_id);

create policy "Users can insert own flashcards"
  on public.flashcards for insert
  with check (auth.uid() = user_id);

create policy "Users can update own flashcards"
  on public.flashcards for update
  using (auth.uid() = user_id);

create policy "Users can delete own flashcards"
  on public.flashcards for delete
  using (auth.uid() = user_id);

-- Quiz Questions Policies
create policy "Users can view own quiz_questions"
  on public.quiz_questions for select
  using (auth.uid() = user_id);

create policy "Users can insert own quiz_questions"
  on public.quiz_questions for insert
  with check (auth.uid() = user_id);

create policy "Users can update own quiz_questions"
  on public.quiz_questions for update
  using (auth.uid() = user_id);

create policy "Users can delete own quiz_questions"
  on public.quiz_questions for delete
  using (auth.uid() = user_id);

-- Quiz Attempts Policies
create policy "Users can view own quiz_attempts"
  on public.quiz_attempts for select
  using (auth.uid() = user_id);

create policy "Users can insert own quiz_attempts"
  on public.quiz_attempts for insert
  with check (auth.uid() = user_id);

create policy "Users can update own quiz_attempts"
  on public.quiz_attempts for update
  using (auth.uid() = user_id);

create policy "Users can delete own quiz_attempts"
  on public.quiz_attempts for delete
  using (auth.uid() = user_id);

-- AI Usage Policies
create policy "Users can view own ai_usage"
  on public.ai_usage for select
  using (auth.uid() = user_id);

create policy "Users can insert own ai_usage"
  on public.ai_usage for insert
  with check (auth.uid() = user_id);

-- ==============================================================================
-- Automatic Profile Creation Trigger on Signup
-- ==============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, palette)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data->>'full_name',
      new.raw_user_meta_data->>'name',
      split_part(new.email, '@', 1)
    ),
    'graphite'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

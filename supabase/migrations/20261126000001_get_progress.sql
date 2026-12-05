-- ==============================================================================
-- Meridian Study Planner — Progress Aggregation SQL Function
-- ==============================================================================

create or replace function public.get_progress(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_timezone text;
  v_total_est numeric := 0;
  v_total_logged numeric := 0;
  v_pace numeric := null;
  v_mastery numeric := null;
  v_consistency numeric := null;
  v_score int := 0;
  v_score_count int := 0;
  v_score_sum numeric := 0;
  v_hours int[] := array_fill(0, array[24]);
  v_slowest_topic jsonb := null;
  v_mosaic jsonb := '[]'::jsonb;
  v_studied_topics_count int := 0;
  v_mastery_count int := 0;
  v_mastery_sum numeric := 0;
  v_distinct_days_count int := 0;
  r record;
begin
  -- Get user timezone
  select timezone into v_timezone from public.profiles where id = p_user_id;
  if v_timezone is null then
    v_timezone := 'Asia/Kolkata';
  end if;

  -- 1. Topic aggregation (mosaic, pace, mastery, slowest topic)
  for r in (
    select
      t.id,
      t.name,
      t.est_minutes,
      t.difficulty,
      t.mastery,
      coalesce(sum(s.minutes), 0)::int as logged_minutes
    from public.topics t
    left join public.study_sessions s on s.topic_id = t.id and s.user_id = p_user_id
    where t.user_id = p_user_id
    group by t.id, t.name, t.est_minutes, t.difficulty, t.mastery, t.created_at
    order by t.created_at asc
  ) loop
    v_mosaic := v_mosaic || jsonb_build_object(
      'id', r.id,
      'name', r.name,
      'est_minutes', r.est_minutes,
      'logged_minutes', r.logged_minutes,
      'difficulty', r.difficulty,
      'mastery', r.mastery
    );

    if r.logged_minutes > 0 then
      v_studied_topics_count := v_studied_topics_count + 1;
      v_total_est := v_total_est + r.est_minutes;
      v_total_logged := v_total_logged + r.logged_minutes;
    end if;

    if r.mastery is not null then
      v_mastery_count := v_mastery_count + 1;
      v_mastery_sum := v_mastery_sum + r.mastery;
    end if;
  end loop;

  -- Compute Pace = min(1, total_est / total_logged)
  if v_studied_topics_count > 0 and v_total_logged > 0 then
    v_pace := least(1.0, v_total_est / v_total_logged);
    v_score_sum := v_score_sum + v_pace;
    v_score_count := v_score_count + 1;
  end if;

  -- Compute Mastery = avg(mastery) / 5
  if v_mastery_count > 0 then
    v_mastery := (v_mastery_sum / v_mastery_count) / 5.0;
    v_score_sum := v_score_sum + v_mastery;
    v_score_count := v_score_count + 1;
  end if;

  -- Compute Consistency = distinct days studied in past 6 days / 6
  select count(distinct ((s.started_at at time zone v_timezone)::date))
  into v_distinct_days_count
  from public.study_sessions s
  where s.user_id = p_user_id
    and s.started_at >= (now() - interval '6 days');

  if v_distinct_days_count > 0 then
    v_consistency := least(1.0, v_distinct_days_count / 6.0);
    v_score_sum := v_score_sum + v_consistency;
    v_score_count := v_score_count + 1;
  end if;

  -- Overall readiness score (0-100)
  if v_score_count > 0 then
    v_score := round((v_score_sum / v_score_count) * 100);
  end if;

  -- 2. Best hours aggregation (24 hours)
  for r in (
    select
      extract(hour from (s.started_at at time zone v_timezone))::int as hr,
      coalesce(sum(s.minutes), 0)::int as total_m
    from public.study_sessions s
    where s.user_id = p_user_id
    group by hr
  ) loop
    if r.hr >= 0 and r.hr <= 23 then
      v_hours[r.hr + 1] := r.total_m;
    end if;
  end loop;

  -- 3. Slowest topic: topic with logged > 0 and highest logged/est ratio
  select jsonb_build_object(
    'id', t.id,
    'name', t.name,
    'est_minutes', t.est_minutes,
    'logged_minutes', coalesce(sum(s.minutes), 0)::int
  ) into v_slowest_topic
  from public.topics t
  join public.study_sessions s on s.topic_id = t.id and s.user_id = p_user_id
  where t.user_id = p_user_id
  group by t.id, t.name, t.est_minutes
  having coalesce(sum(s.minutes), 0) > 0
  order by (coalesce(sum(s.minutes), 0)::numeric / t.est_minutes) desc
  limit 1;

  return jsonb_build_object(
    'pace', v_pace,
    'mastery', v_mastery,
    'consistency', v_consistency,
    'score', v_score,
    'hours', to_jsonb(v_hours),
    'slowest_topic', v_slowest_topic,
    'mosaic', v_mosaic
  );
end;
$$;

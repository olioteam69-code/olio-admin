-- Control room charts: daily, weekly and monthly active students, sign-ups, roads started, steps and AI calls.
-- Read-only. Anyone on the team list (super admin, road adder, viewer) can read it; students can't.
-- A student counts as active on a day (Dhaka time) when they did anything in Olio that day: opened it signed in
-- (a sign-in refresh), started or moved a road, sent a proof, talked to the Wizard or kept an ember day.
-- Guests (no account yet) count as active too. Team accounts are left out of every count.
create or replace function public.control_room_metrics(p_days int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  n int := least(greatest(coalesce(p_days, 30), 7), 180);
  d0 date := (now() at time zone 'Asia/Dhaka')::date;
begin
  if not public.is_staff() then raise exception 'not_allowed' using errcode = '42501'; end if;
  return (
    with team as (select user_id from public.admins),
    act as (
      select user_id, (at at time zone 'Asia/Dhaka')::date d from public.step_events
      union all select user_id, (updated_at at time zone 'Asia/Dhaka')::date from public.user_state
      union all select user_id, (created_at at time zone 'Asia/Dhaka')::date from public.user_roads
      union all select user_id, (updated_at at time zone 'Asia/Dhaka')::date from public.user_roads
      union all select user_id, (created_at at time zone 'Asia/Dhaka')::date from public.ai_calls
      union all select user_id, (created_at at time zone 'Asia/Dhaka')::date from public.ai_road_calls
      union all select user_id, day from public.ember_days
      union all select user_id, (created_at at time zone 'Asia/Dhaka')::date from public.proof_submissions
      union all select user_id, (coalesce(refreshed_at, updated_at at time zone 'UTC', created_at at time zone 'UTC') at time zone 'UTC' at time zone 'Asia/Dhaka')::date from auth.sessions
    ),
    a as (
      select distinct user_id, d from act
      where user_id is not null and d between d0 - (2 * n + 30) and d0 and user_id not in (select user_id from team)
    ),
    students as (
      select id, (created_at at time zone 'Asia/Dhaka')::date d from auth.users
      where not coalesce(is_anonymous, false) and id not in (select user_id from team)
    ),
    days as (select generate_series(d0 - n + 1, d0, interval '1 day')::date d),
    series as (
      select days.d,
        (select count(distinct user_id) from a where a.d = days.d) dau,
        (select count(distinct user_id) from a where a.d between days.d - 6 and days.d) wau,
        (select count(distinct user_id) from a where a.d between days.d - 29 and days.d) mau,
        (select count(*) from students s where s.d = days.d) new_students,
        (select count(*) from students s where s.d <= days.d) students,
        (select count(*) from public.user_roads r where (r.created_at at time zone 'Asia/Dhaka')::date = days.d and r.user_id not in (select user_id from team)) roads_started,
        (select count(*) from public.step_events e where (e.at at time zone 'Asia/Dhaka')::date = days.d and e.event = 'proof_accepted') steps_done,
        (select count(*) from public.ai_grade_calls g where (g.created_at at time zone 'Asia/Dhaka')::date = days.d)
          + (select count(*) from public.ai_road_calls g where (g.created_at at time zone 'Asia/Dhaka')::date = days.d)
          + (select count(*) from public.ai_calls g where (g.created_at at time zone 'Asia/Dhaka')::date = days.d) ai_calls
      from days
    )
    select jsonb_build_object(
      'at', now(),
      'days', n,
      'today', d0,
      'dau', (select count(distinct user_id) from a where d = d0),
      'dau_prev', (select count(distinct user_id) from a where d = d0 - 1),
      'wau', (select count(distinct user_id) from a where d between d0 - 6 and d0),
      'wau_prev', (select count(distinct user_id) from a where d between d0 - 13 and d0 - 7),
      'mau', (select count(distinct user_id) from a where d between d0 - 29 and d0),
      'mau_prev', (select count(distinct user_id) from a where d between d0 - 59 and d0 - 30),
      'students', (select count(*) from students),
      'guests', (select count(*) from auth.users where coalesce(is_anonymous, false) and id not in (select user_id from team)),
      'new_period', (select count(*) from students where d > d0 - n),
      'new_prev', (select count(*) from students where d between d0 - 2 * n + 1 and d0 - n),
      'series', (select jsonb_agg(to_jsonb(series) order by d) from series)
    )
  );
end $$;

revoke all on function public.control_room_metrics(int) from public, anon;
grant execute on function public.control_room_metrics(int) to authenticated;

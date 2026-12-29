-- Control room roles (29 Dec 2026). NOT APPLIED until the founder says yes.
--
-- Before: everyone in public.admins (5 accounts) could change everything and read students' personal data.
-- After:
--   super_admin  the founder (two accounts). Changes everything. is_admin() now means this role only, so every existing
--                write policy, admin RPC and personal-data read (profiles, journeys, seniors' private data,
--                student uploads, proof) becomes the super admin's alone, with no policy rewritten one by one.
--   editor       sees the dashboard and all content, and adds senior roads, partner roads and ready roads.
--                Their roads wait for the super admin's review, unless app_config 'contributors_publish' is true.
--                Finance stays as it is today for editors (submit expenses, read the books; only the CEO approves).
--   viewer       sees the dashboard and all content, changes nothing.
-- Only the super admin adds or removes editors and viewers (set_staff_role). Nobody can make a super admin from
-- the control room; that takes a migration.

-- 1. Roles on the staff list -------------------------------------------------------------------------------
alter table public.admins add column if not exists role text not null default 'viewer';
alter table public.admins add column if not exists added_by uuid references auth.users(id) on delete set null;
do $$ begin
  alter table public.admins add constraint admins_role_check check (role in ('super_admin', 'editor', 'viewer'));
exception when duplicate_object then null; end $$;
comment on table public.admins is 'Control room staff. role: super_admin (changes everything), editor (adds roads), viewer (sees only).';

-- Existing accounts: the founder's two accounts (the CEO account and the Olio team account, the founder's
-- choice on 29 Dec) become super admins; the other team accounts become editors (they keep seeing everything
-- they see today in the control room and can add roads; they lose every other change).
update public.admins a
   set role = case when lower(u.email) in ('nihushrc@gmail.com', 'nihushh@gmail.com', 'olioteam69@gmail.com') then 'super_admin' else 'editor' end
  from auth.users u
 where u.id = a.user_id;

-- 2. Who is who ---------------------------------------------------------------------------------------------
create or replace function public.is_admin() returns boolean
  language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.admins where user_id = auth.uid() and role = 'super_admin') $$;

create or replace function public.is_staff() returns boolean
  language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.admins where user_id = auth.uid()) $$;

create or replace function public.is_team() returns boolean
  language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.admins where user_id = auth.uid() and role in ('super_admin', 'editor')) $$;

create or replace function public.is_road_editor() returns boolean
  language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.admins where user_id = auth.uid() and role in ('super_admin', 'editor')) $$;

-- Whether editors' roads go live at once (true) or wait for the super admin (false, the default).
create or replace function public.contributors_can_publish() returns boolean
  language sql stable security definer set search_path = public as
$$ select coalesce((select value = 'true'::jsonb from public.app_config where key = 'contributors_publish'), false) $$;

create or replace function public.my_staff_role() returns jsonb
  language sql stable security definer set search_path = public as
$$ select jsonb_build_object(
     'role', (select role from public.admins where user_id = auth.uid()),
     'checker', exists (select 1 from public.proof_reviewers where user_id = auth.uid()),
     'contributors_publish', public.contributors_can_publish()) $$;

revoke execute on function public.is_staff(), public.is_team(), public.is_road_editor(), public.contributors_can_publish(), public.my_staff_role() from public, anon;
grant execute on function public.is_staff(), public.is_team(), public.is_road_editor(), public.contributors_can_publish(), public.my_staff_role() to authenticated;

-- Checkers: the super admin and the people added in the Proof tab (editors are not checkers unless added).
-- is_proof_reviewer() reads is_admin(), so it follows the new meaning by itself.

-- 3. The team list: only the super admin changes it ---------------------------------------------------------
create or replace function public.staff_list() returns table (email text, role text, added_at timestamptz, last_sign_in_at timestamptz)
  language plpgsql stable security definer set search_path = public as
$$ begin
  if not public.is_admin() then raise exception 'not_allowed' using errcode = '42501'; end if;
  return query select u.email::text, a.role, a.added_at, u.last_sign_in_at from public.admins a join auth.users u on u.id = a.user_id
    order by case a.role when 'super_admin' then 0 when 'editor' then 1 else 2 end, u.email;
end $$;

-- p_role: 'editor', 'viewer' or 'none' (takes them off the list). A super admin row cannot be changed here.
create or replace function public.set_staff_role(p_email text, p_role text) returns void
  language plpgsql security definer set search_path = public as
$$ declare uid uuid; cur text;
begin
  if not public.is_admin() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_role not in ('editor', 'viewer', 'none') then raise exception 'bad_role'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then raise exception 'no_such_user'; end if;
  select role into cur from public.admins where user_id = uid;
  if cur = 'super_admin' then raise exception 'super_admin_fixed'; end if;
  if p_role = 'none' then delete from public.admins where user_id = uid;
  else insert into public.admins (user_id, role, added_by) values (uid, p_role, auth.uid())
       on conflict (user_id) do update set role = excluded.role, added_by = excluded.added_by; end if;
end $$;

revoke execute on function public.staff_list(), public.set_staff_role(text, text) from public, anon;
grant execute on function public.staff_list(), public.set_staff_role(text, text) to authenticated;

-- 4. View-only reads for all staff (content, settings, aggregate numbers; no student personal data) -----------
drop policy if exists catalog_items_read_signed_in on public.catalog_items;
create policy catalog_items_read_signed_in on public.catalog_items for select to authenticated using (
  ((status = 'published') and (kind <> all (array['notification', 'wizard_note'])) and (starts_on <= ((now() at time zone 'Asia/Dhaka'))::date)
    and ((ends_on is null) or (ends_on >= ((now() at time zone 'Asia/Dhaka'))::date)))
  or (select public.is_staff()));

drop policy if exists catalog_item_versions_admin on public.catalog_item_versions;
create policy catalog_item_versions_admin on public.catalog_item_versions for select to authenticated using ((select public.is_staff()));

drop policy if exists ai_settings_staff_read on public.ai_settings;
create policy ai_settings_staff_read on public.ai_settings for select to authenticated using ((select public.is_staff()));

drop policy if exists ai_settings_history_admin on public.ai_settings_history;
create policy ai_settings_history_admin on public.ai_settings_history for select to authenticated using ((select public.is_staff()));

drop policy if exists app_config_admin_read on public.app_config;
create policy app_config_admin_read on public.app_config for select to authenticated using ((select public.is_staff()));

drop policy if exists brief_source_admin_read on public.brief_source;
create policy brief_source_admin_read on public.brief_source for select to authenticated using ((select public.is_staff()));

drop policy if exists ops_alerts_admin_read on public.ops_alerts;
create policy ops_alerts_admin_read on public.ops_alerts for select to authenticated using ((select public.is_staff()));

drop policy if exists home_posters_read_signed_in on public.home_posters;
create policy home_posters_read_signed_in on public.home_posters for select to authenticated using (published or (select public.is_staff()));

drop policy if exists home_spotlight_read_signed_in on public.home_spotlight;
create policy home_spotlight_read_signed_in on public.home_spotlight for select to authenticated using (
  (active and (starts_on <= ((now() at time zone 'Asia/Dhaka'))::date) and ((ends_on is null) or (ends_on >= ((now() at time zone 'Asia/Dhaka'))::date)))
  or (select public.is_staff()));

drop policy if exists team_members_team_read on public.team_members;
create policy team_members_team_read on public.team_members for select to authenticated using ((select public.is_team()));

-- Finance stays as today for the team (super admin + editors). Viewers never see it. Approvals stay with the CEO.
drop policy if exists fin_exp_select on public.finance_expenses;
create policy fin_exp_select on public.finance_expenses for select to authenticated using ((select public.is_team()));
drop policy if exists fin_exp_insert on public.finance_expenses;
create policy fin_exp_insert on public.finance_expenses for insert to authenticated with check (
  (select public.is_team()) and (status = 'pending') and (submitted_by = (select auth.uid())) and (reviewed_by is null) and (reviewed_at is null));
drop policy if exists fin_funding_select on public.finance_funding;
create policy fin_funding_select on public.finance_funding for select to authenticated using ((select public.is_team()));
drop policy if exists fin_set_select on public.finance_settings;
create policy fin_set_select on public.finance_settings for select to authenticated using ((select public.is_team()));

-- The Health numbers (aggregates only) for all staff.
do $$ declare d text;
begin
  d := pg_get_functiondef('public.olio_health(date)'::regprocedure);
  d := replace(d, 'not coalesce(public.is_admin(), false)', 'not coalesce(public.is_staff(), false)');
  if position('public.is_staff()' in d) = 0 then raise exception 'olio_health: check not found'; end if;
  execute d;
end $$;

-- 5. Overview: the state of the app at a glance, for all staff (counts only) -------------------------------
create or replace function public.control_room_overview() returns jsonb
  language plpgsql stable security definer set search_path = public as
$$ declare t0 timestamptz := date_trunc('day', now() at time zone 'Asia/Dhaka') at time zone 'Asia/Dhaka';
begin
  if not public.is_staff() then raise exception 'not_allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'at', now(),
    'students', (select count(*) from auth.users u where not coalesce(u.is_anonymous, false) and u.id not in (select user_id from public.admins)),
    'guests', (select count(*) from auth.users u where coalesce(u.is_anonymous, false)),
    'new_7d', (select count(*) from auth.users u where u.created_at >= t0 - interval '6 days' and u.id not in (select user_id from public.admins)),
    'active_today', (select count(*) from (select user_id from public.user_state where updated_at >= t0 union select user_id from public.step_events where at >= t0) x
                       where user_id not in (select user_id from public.admins)),
    'active_7d', (select count(*) from (select user_id from public.user_state where updated_at >= t0 - interval '6 days' union select user_id from public.step_events where at >= t0 - interval '6 days') x
                       where user_id not in (select user_id from public.admins)),
    'steps_7d', (select count(*) from public.step_events where event = 'proof_accepted' and at >= t0 - interval '6 days'),
    'roads_finished_7d', (select count(*) from public.step_events where event = 'road_finished' and at >= t0 - interval '6 days'),
    'plus', (select count(*) from public.user_plans where plus),
    'content', (select coalesce(jsonb_object_agg(kind, s), '{}') from (
        select kind, jsonb_object_agg(status, n) s from (select kind, status, count(*) n from public.catalog_items group by 1, 2) a group by kind) b),
    'partner_roads', (select count(*) from public.catalog_items where kind = 'road_template' and source = 'partner' and status = 'published'),
    'ready_roads', (select count(*) from public.catalog_items where kind = 'road_template' and source = 'olio' and status = 'published'),
    'senior_roads', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from public.senior_roads group by 1) s),
    'waiting_review', (select count(*) from public.catalog_items where status = 'in_review')
                    + (select count(*) from public.senior_roads where submitted_at is not null and status = 'draft'),
    'proof_waiting', (select count(*) from public.proof_submissions where status = 'waiting'),
    'alerts_7d', (select count(*) from public.ops_alerts where at >= t0 - interval '6 days'),
    'ai_today', (select count(*) from public.ai_grade_calls where created_at >= t0) + (select count(*) from public.ai_road_calls where created_at >= t0),
    'ai_on', (select coalesce(jsonb_object_agg(job, enabled), '{}') from public.ai_settings)
  );
end $$;
revoke execute on function public.control_room_overview() from public, anon;
grant execute on function public.control_room_overview() to authenticated;

-- 6. Editors add partner roads and ready roads (catalog_items kind road_template) -----------------------------
alter table public.catalog_items drop constraint if exists catalog_items_status_check;
alter table public.catalog_items add constraint catalog_items_status_check check (status in ('draft', 'in_review', 'published', 'archived'));

drop policy if exists catalog_items_editor_insert on public.catalog_items;
create policy catalog_items_editor_insert on public.catalog_items for insert to authenticated with check (
  (select public.is_road_editor()) and kind = 'road_template' and source in ('olio', 'partner') and created_by = (select auth.uid())
  and (status in ('draft', 'in_review') or (status = 'published' and (select public.contributors_can_publish()))));

-- An editor changes only their own road, and only while it is not live (unless contributors may publish).
drop policy if exists catalog_items_editor_update on public.catalog_items;
create policy catalog_items_editor_update on public.catalog_items for update to authenticated
  using ((select public.is_road_editor()) and kind = 'road_template' and created_by = (select auth.uid())
         and (status in ('draft', 'in_review') or (select public.contributors_can_publish())))
  with check ((select public.is_road_editor()) and kind = 'road_template' and source in ('olio', 'partner') and created_by = (select auth.uid())
         and (status in ('draft', 'in_review') or (status = 'published' and (select public.contributors_can_publish()))));

-- created_by can't be changed by anyone but the super admin.
create or replace function public.catalog_items_keep_creator() returns trigger
  language plpgsql set search_path = '' as
$$ begin
  if tg_op = 'UPDATE' and new.created_by is distinct from old.created_by and not public.is_admin() then new.created_by := old.created_by; end if;
  return new;
end $$;
drop trigger if exists catalog_items_keep_creator on public.catalog_items;
create trigger catalog_items_keep_creator before update on public.catalog_items for each row execute function public.catalog_items_keep_creator();

-- 7. Editors add senior roads (senior_roads, through the RPCs) ---------------------------------------------
alter table public.senior_roads add column if not exists submitted_at timestamptz;

-- List: every staff member sees the list. A senior's full name shows only to the super admin and to the
-- editor who wrote the road, unless the road shows the full name anyway.
drop function if exists public.staff_senior_roads_list();
create function public.staff_senior_roads_list() returns table (
  id uuid, headline text, full_name text, name_display text, institution text, year_label text, track text, outcome text,
  story text, steps jsonb, lang text, tags text[], duration text, starting_point text, status text, subject_type text,
  consent boolean, published_at timestamptz, submitted_at timestamptz, updated_at timestamptz, mine boolean,
  program_id text, match_key smallint[], badge_checked text, social_consent boolean)
  language plpgsql stable security definer set search_path = public as
$$ begin
  if not public.is_staff() then raise exception 'not_allowed' using errcode = '42501'; end if;
  return query select r.id, r.headline,
      case when public.is_admin() or r.created_by = auth.uid() or r.name_display = 'full' then r.full_name
           else split_part(r.full_name, ' ', 1) end,
      r.name_display, r.institution, r.year_label, r.track, r.outcome, r.story, r.steps, r.lang, r.tags, r.duration, r.starting_point,
      r.status, r.subject_type, r.consent_at is not null, r.published_at, r.submitted_at, r.updated_at, coalesce(r.created_by = auth.uid(), false),
      r.program_id, r.match_key, r.badge_checked, coalesce(r.social_consent, false)
    from public.senior_roads r where r.status <> 'removed' order by r.updated_at desc;
end $$;
revoke execute on function public.staff_senior_roads_list() from public, anon;
grant execute on function public.staff_senior_roads_list() to authenticated;

-- Save: the super admin as before; an editor creates drafts and changes only their own roads while not live.
-- p->>'submit' = 'true' sends it to the super admin's review; 'false' takes it back.
do $$ declare d text;
begin
  d := pg_get_functiondef('public.admin_senior_road_save(jsonb)'::regprocedure);
  d := replace(d,
    $x$if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;$x$,
    $x$if not public.is_road_editor() then raise exception 'not admin' using errcode = '42501'; end if;
  if not public.is_admin() and nullif(p->>'id','') is not null and not exists (
       select 1 from public.senior_roads where id = (p->>'id')::uuid and created_by = auth.uid()
         and (status = 'draft' or public.contributors_can_publish())) then
    raise exception 'You can change only your own roads, before they go live.' using errcode = '42501'; end if;$x$);
  d := replace(d, 'return v_id;',
    $x$if p ? 'submit' then
    update public.senior_roads set submitted_at = case when (p->>'submit')::boolean then coalesce(submitted_at, now()) end where id = v_id;
  end if;
  return v_id;$x$);
  if position('is_road_editor' in d) = 0 or position('submitted_at' in d) = 0 then raise exception 'admin_senior_road_save: text not found'; end if;
  execute d;
end $$;

-- Publish: the super admin as before; an editor only their own road and only when contributors may publish.
do $$ declare d text;
begin
  d := pg_get_functiondef('public.admin_senior_road_publish(uuid, boolean)'::regprocedure);
  d := replace(d,
    $x$if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;$x$,
    $x$if not (public.is_admin() or (public.contributors_can_publish() and exists (
       select 1 from public.senior_roads where id = p_id and created_by = auth.uid()) and public.is_road_editor())) then
    raise exception 'not admin' using errcode = '42501'; end if;$x$);
  if position('contributors_can_publish' in d) = 0 then raise exception 'admin_senior_road_publish: text not found'; end if;
  execute d;
end $$;
-- Publishing clears the review mark.
create or replace function public.senior_roads_clear_review() returns trigger
  language plpgsql set search_path = '' as
$$ begin if new.status = 'published' then new.submitted_at := null; end if; return new; end $$;
drop trigger if exists senior_roads_clear_review on public.senior_roads;
create trigger senior_roads_clear_review before update on public.senior_roads for each row execute function public.senior_roads_clear_review();

-- admin_senior_road_delete, admin_senior_roads_list, admin_hub_*, admin_set_plus, set_proof_reviewer and every
-- other write keep checking is_admin(), which now means the super admin only.

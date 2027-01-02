-- One exchange per row: two tabs can append to a thread without replacing one another.
create table public.assistant_turns (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null,
  thread_id uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  payload jsonb not null check (
    jsonb_typeof(payload) = 'object'
    and payload ?& array['context', 'answer', 'actions']
    and jsonb_typeof(payload->'context') = 'object'
    and jsonb_typeof(payload->'context'->'input') = 'string'
    and coalesce(char_length(payload->'context'->>'input') between 1 and 600, false)
    and jsonb_typeof(payload->'answer') = 'string'
    and jsonb_typeof(payload->'actions') = 'array'
    and octet_length(payload::text) <= 1048576
  ),
  undone boolean not null default false,
  primary key (user_id, id)
);

create index assistant_turns_thread_idx on public.assistant_turns (user_id, thread_id, created_at, id);
create index assistant_turns_history_idx on public.assistant_turns (user_id, created_at, id);

alter table public.assistant_turns enable row level security;
revoke all on table public.assistant_turns from public, anon, authenticated;
grant select, insert (user_id, id, thread_id, payload), update (undone)
  on table public.assistant_turns to authenticated;

create policy "turns: owner can read" on public.assistant_turns
  for select to authenticated using (user_id = (select auth.uid()));
create policy "turns: owner can append" on public.assistant_turns
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "turns: owner can mark an undo" on public.assistant_turns
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and undone);
-- Invokers cannot lock plans directly: only save_plan and undo_plan can modify them.
create schema assistant_private;
revoke all on schema assistant_private from public, anon, authenticated;
grant usage on schema assistant_private to authenticated;

create function assistant_private.lock_my_plan_version()
returns integer
language plpgsql security definer set search_path = ''
as $body$
declare
  owner_id uuid := auth.uid();
  current_version integer;
begin
  if owner_id is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select version into strict current_version from public.plans where user_id = owner_id for update;
  return current_version;
end
$body$;

revoke all on function assistant_private.lock_my_plan_version() from public, anon, authenticated;
grant execute on function assistant_private.lock_my_plan_version() to authenticated;

-- Serialize the last-visible-turn check with the append. The primary key also
-- arbitrates identical request IDs arriving concurrently on different threads.
create function public.commit_assistant_turn(
  p_id uuid, p_thread uuid, p_payload jsonb, p_entries jsonb, p_plan jsonb default null
) returns text
language plpgsql security invoker set search_path = ''
as $body$
declare
  owner_id uuid := auth.uid();
  entry jsonb;
  stored jsonb;
  previous public.assistant_turns%rowtype;
  latest uuid;
  saved_version integer;
  current_version integer;
begin
  if owner_id is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  current_version := assistant_private.lock_my_plan_version();
  select id into latest from public.assistant_turns
    where user_id = owner_id and thread_id = p_thread
    order by created_at desc, id desc limit 1;

  insert into public.assistant_turns (user_id,id,thread_id,payload)
    values (owner_id,p_id,p_thread,p_payload)
    on conflict (user_id,id) do nothing;
  if not found then
    select * into strict previous from public.assistant_turns
      where user_id = owner_id and id = p_id;
    if previous.thread_id <> p_thread
       or ((previous.payload->'request') - 'version') is distinct from ((p_payload->'request') - 'version')
       or previous.payload#>>'{context,input}' is distinct from p_payload#>>'{context,input}' then
      return 'id_conflict';
    end if;
    return 'already_saved';
  end if;
  if latest is distinct from (p_payload#>>'{request,last}')::uuid
     or (select count(*) from public.assistant_turns where user_id=owner_id and thread_id=p_thread and undone)
        <> coalesce((p_payload#>>'{request,undos}')::integer,0) then
    raise exception 'thread_changed' using errcode = 'PW002';
  end if;

  if p_plan is not null then
    saved_version := public.save_plan(p_plan->'doc', (p_plan->>'expected')::integer,
      'assistant', p_payload#>>'{context,input}', p_plan->'operations', p_plan->'changes');
  end if;
  if nullif(p_payload->'version','null'::jsonb) is distinct from to_jsonb(saved_version) then
    raise exception 'wrong_undo_version' using errcode = 'PW004';
  end if;
  if p_plan is null and jsonb_array_length(p_entries) > 0 and
      current_version is distinct from (p_payload#>>'{request,version}')::integer then
    raise exception 'stale_records' using errcode = 'PW003';
  end if;
  for entry in select jsonb_array_elements(p_entries) loop
    select value into stored from public.entries
      where user_id = owner_id and on_date = (entry->>'isoDate')::date
        and module = entry->>'module' and key = entry->>'key' for update;
    if stored is distinct from entry->'previous' then
      raise exception 'stale_records' using errcode = 'PW003';
    end if;
    if entry->'value' = 'null'::jsonb then
      if stored is not null then
        delete from public.entries where user_id = owner_id
          and on_date = (entry->>'isoDate')::date and module = entry->>'module' and key = entry->>'key';
      end if;
    elsif stored is null then
      insert into public.entries (user_id,on_date,module,key,value)
        values (owner_id,(entry->>'isoDate')::date,entry->>'module',entry->>'key',entry->'value')
        on conflict (user_id,on_date,module,key) do nothing;
      if not found then
        raise exception 'stale_records' using errcode = 'PW003';
      end if;
    else
      update public.entries set value = entry->'value' where user_id = owner_id
        and on_date = (entry->>'isoDate')::date and module = entry->>'module' and key = entry->>'key';
    end if;
  end loop;
  return 'saved';
end
$body$;

create function public.undo_assistant_turn(p_id uuid, p_version integer)
returns integer
language plpgsql security invoker set search_path = ''
as $body$
begin
  perform assistant_private.lock_my_plan_version();
  update public.assistant_turns set undone = true
    where user_id = auth.uid() and id = p_id and not undone
      and payload->>'version' = p_version::text
      and exists (select from public.plan_revisions where user_id=auth.uid() and version=p_version and source='assistant');
  if not found then
    raise exception 'version_conflict' using errcode = '40001';
  end if;
  return public.undo_plan(p_version);
end
$body$;

revoke all on function public.commit_assistant_turn(uuid,uuid,jsonb,jsonb,jsonb),
  public.undo_assistant_turn(uuid,integer) from public, anon, authenticated;
grant execute on function public.commit_assistant_turn(uuid,uuid,jsonb,jsonb,jsonb),
  public.undo_assistant_turn(uuid,integer) to authenticated;

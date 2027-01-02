begin;
create extension if not exists pgtap with schema extensions;
select plan(42);

insert into auth.users (id, raw_user_meta_data)
values ('11111111-1111-4111-8111-111111111111', '{}'), ('22222222-2222-4222-8222-222222222222', '{}');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
insert into public.assistant_turns (user_id, id, thread_id, payload)
values
  (auth.uid(), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{"context":{"input":"A"},"answer":"A","actions":[]}'),
  (auth.uid(), 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{"context":{"input":"B"},"answer":"B","actions":[]}');
select is((select count(*)::int from public.assistant_turns), 2, 'two appends to the same thread survive');
select throws_ok($$insert into public.assistant_turns (user_id,id,thread_id,payload)
  select user_id,id,thread_id,payload from public.assistant_turns limit 1$$,
  '23505', null, 'a retried id cannot overwrite the first turn');
select throws_ok($$insert into public.assistant_turns (user_id,id,thread_id,payload)
  values (auth.uid(),gen_random_uuid(),gen_random_uuid(),'{}')$$,
  '23514', null, 'malformed payload rejected');
select throws_ok($$update public.assistant_turns set payload = '{}'$$,
  '42501', null, 'the exchange is immutable');
select throws_ok($$delete from public.assistant_turns$$,
  '42501', null, 'no broad deletes');
update public.assistant_turns set undone = true where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select is((select count(*)::int from public.assistant_turns where undone), 1, 'undo marks the intended turn');
select throws_ok($$update public.assistant_turns set undone = false$$, '42501', null, 'an undo cannot be reversed');

select is((select version from public.my_plan()), 1, 'initial plan');
select throws_ok($body$select public.commit_assistant_turn(gen_random_uuid(),gen_random_uuid(),
  '{"version":3,"context":{"input":"Wrong version"},"actions":[],"answer":"Test"}','[]',
  jsonb_build_object('doc',public.empty_plan_doc(),'expected',1))$body$,'PW004',null,'wrong undo version rolls back');
select throws_ok($body$select public.commit_assistant_turn(gen_random_uuid(),gen_random_uuid(),
  '{"version":2,"context":{"input":"Record only"},"actions":[],"answer":"Test"}','[]')$body$,
  'PW004',null,'no revision means no undo version');
select is(assistant_private.lock_my_plan_version(),1,'only own plan version exposed');
create function pg_temp.commit_test(p_thread uuid, p_input text, p_entries jsonb)
returns text language sql as $body$
  select public.commit_assistant_turn(
    'cccccccc-cccc-4ccc-8ccc-cccccccccccc', p_thread,
    jsonb_build_object('context', jsonb_build_object('input',p_input), 'actions','[]'::jsonb,
      'answer','Test','version',2), p_entries,
    jsonb_build_object('doc',public.empty_plan_doc(),'expected',1,'changes','[]'::jsonb,'operations','[]'::jsonb)
  )
$body$;
select throws_ok($body$ select pg_temp.commit_test('cccccccc-cccc-4ccc-8ccc-cccccccccccc','Run',
  '[{"isoDate":"2027-01-02","module":"habits","key":"a","value":2},
    {"isoDate":"2010-01-01","module":"habits","key":"b","value":1}]') $body$,
  '23514', null, 'invalid second entry aborts the transaction');
select is((select version from public.my_plan()), 1, 'failed batch rolled back plan');
select is((select count(*)::int from public.entries), 0, 'failed batch rolled back entries');
select is((select count(*)::int from public.assistant_turns), 2, 'failed batch rolled back receipt');
select is(pg_temp.commit_test('cccccccc-cccc-4ccc-8ccc-cccccccccccc','Run',
  '[{"isoDate":"2027-01-02","module":"habits","key":"a","value":2}]'),'saved','retry after rollback');
select is(pg_temp.commit_test('cccccccc-cccc-4ccc-8ccc-cccccccccccc','Run','[]'),'already_saved','lost response retry');
select is(pg_temp.commit_test('cccccccc-cccc-4ccc-8ccc-cccccccccccc','Swim','[]'),'id_conflict','different request');
select is(pg_temp.commit_test(gen_random_uuid(),'Run','[]'),'id_conflict','different thread');
select is((select version from public.my_plan()), 2, 'one plan revision');
select is((select value from public.entries where key='a'),'2'::jsonb,'one preserved record');
select throws_ok($body$ select public.commit_assistant_turn(gen_random_uuid(),
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc','{"context":{"input":"Stale"},"actions":[],"answer":"Test"}','[]') $body$,
  'PW002', null, 'reject stale append at commit');
create function pg_temp.record_test(p_entry jsonb, p_version integer default 2)
returns text language sql as $body$
  select public.commit_assistant_turn(gen_random_uuid(),gen_random_uuid(),
    jsonb_build_object('context', jsonb_build_object('input','Water'),'actions','[]'::jsonb,
      'answer','Test','request',jsonb_build_object('version',p_version)),jsonb_build_array(p_entry))
$body$;
select is(pg_temp.record_test('{"isoDate":"2027-01-02","module":"habits","key":"a","previous":2,"value":3}'),'saved','first increment');
select throws_ok($body$select pg_temp.record_test('{"isoDate":"2027-01-02","module":"habits","key":"a","previous":2,"value":3}')$body$,'PW003',null,'another thread cannot lose an increment');
select throws_ok($body$select pg_temp.record_test('{"isoDate":"2027-01-02","module":"habits","key":"a","previous":2,"value":null}')$body$,'PW003',null,'stale delete rejected');
select throws_ok($body$select pg_temp.record_test('{"isoDate":"2027-01-02","module":"habits","key":"a","value":4}')$body$,'PW003',null,'stale absence rejected');
select is(pg_temp.record_test('{"isoDate":"2027-01-02","module":"habits","key":"a","previous":3,"value":null}'),'saved','matching delete');
select throws_ok($body$select pg_temp.record_test('{"isoDate":"2027-01-02","module":"habits","key":"a","previous":3,"value":4}')$body$,'PW003',null,'concurrent deletion rejected');
select is(public.undo_assistant_turn('cccccccc-cccc-4ccc-8ccc-cccccccccccc',2),3,'undo commits once');
select throws_ok($body$select pg_temp.record_test('{"isoDate":"2027-01-02","module":"habits","key":"a","value":1}')$body$,'PW003',null,'prior plan version rejected');
select throws_ok($body$ select public.commit_assistant_turn(gen_random_uuid(),
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc','{"context":{"input":"Stale"},"actions":[],"answer":"Test","request":{"last":"cccccccc-cccc-4ccc-8ccc-cccccccccccc"}}','[]') $body$,
  'PW002', null, 'undo invalidates earlier context even when latest is unchanged');
select ok((select undone from public.assistant_turns where id='cccccccc-cccc-4ccc-8ccc-cccccccccccc'),'undo persisted');
select throws_ok($body$ select public.undo_assistant_turn('cccccccc-cccc-4ccc-8ccc-cccccccccccc',2) $body$,
  '40001',null,'duplicate undo rejected');

select set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","is_anonymous":true}', true);
select is((select count(*)::int from public.assistant_turns), 0, 'another user cannot read a known thread');
select throws_ok($$insert into public.assistant_turns (user_id,id,thread_id,payload)
  values ('11111111-1111-4111-8111-111111111111',gen_random_uuid(),gen_random_uuid(),'{"context":{"input":"X"},"answer":"X","actions":[]}')$$,
  '42501', null, 'a guest cannot append for another owner');
with changed as (update public.assistant_turns set undone = true returning id)
select is((select count(*)::int from changed), 0, 'another user cannot update a known turn');
insert into public.assistant_turns (user_id,id,thread_id,payload)
values (auth.uid(), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{"context":{"input":"Guest"},"answer":"Guest","actions":[]}');
select is((select count(*)::int from public.assistant_turns), 1, 'the guest has independent ids');
set local role anon;
select throws_ok($body$select assistant_private.lock_my_plan_version()$body$,'42501',null,'anon cannot lock');
select throws_ok($body$select public.commit_assistant_turn(gen_random_uuid(),gen_random_uuid(),'{}','[]')$body$,'42501',null,'anon cannot commit');
select throws_ok($body$select public.undo_assistant_turn(gen_random_uuid(),2)$body$,'42501',null,'anon cannot undo');
select throws_ok($$select * from public.assistant_turns$$, '42501', null, 'unauthenticated requests have no access');
reset role;
delete from auth.users where id = '11111111-1111-4111-8111-111111111111';
select is((select count(*)::int from public.assistant_turns), 1, 'account deletion removes only its turns');
select * from finish();
rollback;

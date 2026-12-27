begin;
create extension if not exists pgtap with schema extensions;
select plan(4);
select ok(public.plan_doc_is_valid('{"schemaVersion":3,"layout":[],"modules":{}}'), 'no overrides required');
select ok(public.plan_doc_is_valid('{"schemaVersion":3,"layout":[],"modules":{},"layouts":{"sat":[{"module":"notes","x":0,"y":0,"w":2,"h":3}],"sun":[]}}'), 'custom and empty panels');
select ok(not public.plan_doc_is_valid('{"schemaVersion":3,"layout":[],"modules":{},"layouts":{"foo":[]}}'), 'unknown weekday');
select ok(not public.plan_doc_is_valid('{"schemaVersion":3,"layout":[],"modules":{},"layouts":{"sat":[{"module":"notes","x":0,"y":0,"w":5,"h":3}]}}'), 'same grid limits');
select * from finish();
rollback;

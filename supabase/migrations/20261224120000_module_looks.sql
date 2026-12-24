-- A module wears the look the person gave it: its name, its colour and its icon (issue #23,
-- docs/adr/0019-a-module-wears-the-look-its-person-gives-it.md). The plan document gets one more
-- part, `looks`, next to `modules`, with only what differs from how each module comes:
--
--   { "schemaVersion": 3,
--     "layout": [ … ],
--     "modules": { … },
--     "looks": { "train": { "name": "Gym" }, "habits": { "tone": "rose", "icon": "sprout" } } }
--
-- It is optional, so the version stays 3 and every stored plan is as valid as it was: nothing
-- stored is rewritten here. An app built before this one does not know the key and cannot read a
-- plan that has it. A tab left open on it is told so (save_plan, at the end) and asks for a
-- reload. For that reason this migration goes in before the app that writes it.
--
-- The JSON Schema bounds a name (1–24 characters) and the shape of a tone's or an icon's name.
-- Which tones and icons exist is the app's to say (apps/web/modules/palette.ts), so that adding
-- one needs no migration; a name an app does not have shows as the module's own.

-- Every schema literal is generated. Version 3 comes from @tukkteam/modules (docJsonSchema) and
-- is checked by apps/web/modules/schema.test.ts; versions 2 and 1 are the frozen schemas of
-- the last migration that defined them. Do not edit them by hand.
create or replace function public.plan_doc_is_valid(doc jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when public.plan_doc_version(doc) = 3 then extensions.jsonb_matches_schema(
      '{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object","properties":{"schemaVersion":{"type":"number","const":3},"layout":{"maxItems":24,"type":"array","items":{"type":"object","properties":{"module":{"type":"string","pattern":"^[a-z][a-z0-9-]{1,31}$"},"x":{"type":"integer","minimum":0,"maximum":3},"y":{"type":"integer","minimum":0,"maximum":191},"w":{"type":"integer","minimum":1,"maximum":4},"h":{"type":"integer","minimum":1,"maximum":8}},"required":["module","x","y","w","h"],"additionalProperties":false}},"modules":{"type":"object","propertyNames":{"type":"string","pattern":"^[a-z][a-z0-9-]{1,31}$"},"additionalProperties":{"type":"object","properties":{"v":{"type":"integer","minimum":1,"maximum":9999},"data":{"type":"object","propertyNames":{"type":"string"},"additionalProperties":{}}},"required":["v","data"],"additionalProperties":false}},"looks":{"type":"object","propertyNames":{"type":"string","pattern":"^[a-z][a-z0-9-]{1,31}$"},"additionalProperties":{"type":"object","properties":{"name":{"type":"string","minLength":1,"maxLength":24},"icon":{"type":"string","pattern":"^[a-z][a-z0-9-]{0,31}$"},"tone":{"type":"string","pattern":"^[a-z][a-z0-9-]{0,31}$"}},"additionalProperties":false}}},"required":["schemaVersion","layout","modules"],"additionalProperties":false}'::json,
      doc
    )
    when public.plan_doc_version(doc) = 2 then extensions.jsonb_matches_schema(
      '{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object","properties":{"schemaVersion":{"type":"number","const":2},"layout":{"maxItems":24,"type":"array","items":{"type":"string","pattern":"^[a-z][a-z0-9-]{1,31}$"}},"modules":{"type":"object","propertyNames":{"type":"string","pattern":"^[a-z][a-z0-9-]{1,31}$"},"additionalProperties":{"type":"object","properties":{"v":{"type":"integer","minimum":1,"maximum":9999},"data":{"type":"object","propertyNames":{"type":"string"},"additionalProperties":{}}},"required":["v","data"],"additionalProperties":false}}},"required":["schemaVersion","layout","modules"],"additionalProperties":false}'::json,
      doc
    )
    else extensions.jsonb_matches_schema(
      '{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object","properties":{"schemaVersion":{"type":"number","const":1},"days":{"type":"object","properties":{"mon":{"$ref":"#/$defs/Day"},"tue":{"$ref":"#/$defs/Day"},"wed":{"$ref":"#/$defs/Day"},"thu":{"$ref":"#/$defs/Day"},"fri":{"$ref":"#/$defs/Day"},"sat":{"$ref":"#/$defs/Day"},"sun":{"$ref":"#/$defs/Day"}},"required":["mon","tue","wed","thu","fri","sat","sun"],"additionalProperties":false},"menu":{"$ref":"#/$defs/WeekMenu"}},"required":["schemaVersion","days"],"additionalProperties":false,"$defs":{"Day":{"type":"object","properties":{"agenda":{"maxItems":40,"type":"array","items":{"$ref":"#/$defs/AgendaItem"}},"workout":{"anyOf":[{"$ref":"#/$defs/Workout"},{"type":"null"}]},"meals":{"maxItems":12,"type":"array","items":{"$ref":"#/$defs/Meal"}},"menu":{"$ref":"#/$defs/DayMenu"},"note":{"type":"string","maxLength":500}},"required":["agenda","workout","meals"],"additionalProperties":false},"AgendaItem":{"type":"object","properties":{"id":{"type":"string","minLength":1,"maxLength":64},"title":{"type":"string","minLength":1,"maxLength":140},"time":{"$ref":"#/$defs/TimeOfDay"},"endTime":{"$ref":"#/$defs/TimeOfDay"},"note":{"type":"string","maxLength":280}},"required":["id","title"],"additionalProperties":false},"TimeOfDay":{"type":"string","pattern":"^([01][0-9]|2[0-3]):[0-5][0-9]$"},"Workout":{"type":"object","properties":{"title":{"type":"string","minLength":1,"maxLength":80},"time":{"$ref":"#/$defs/TimeOfDay"},"exercises":{"maxItems":30,"type":"array","items":{"$ref":"#/$defs/Exercise"}},"note":{"type":"string","maxLength":280}},"required":["title","exercises"],"additionalProperties":false},"Exercise":{"type":"object","properties":{"id":{"type":"string","minLength":1,"maxLength":64},"name":{"type":"string","minLength":1,"maxLength":100},"sets":{"type":"integer","minimum":1,"maximum":99},"reps":{"type":"string","maxLength":20},"load":{"type":"string","maxLength":20},"note":{"type":"string","maxLength":280},"move":{"$ref":"#/$defs/MoveSlug"}},"required":["id","name"],"additionalProperties":false},"MoveSlug":{"type":"string","maxLength":48,"pattern":"^[a-z0-9]+(?:-[a-z0-9]+)*$"},"Meal":{"type":"object","properties":{"id":{"type":"string","minLength":1,"maxLength":64},"slot":{"type":"string","enum":["breakfast","lunch","snack","dinner"]},"title":{"type":"string","minLength":1,"maxLength":140},"note":{"type":"string","maxLength":280}},"required":["id","slot","title"],"additionalProperties":false},"DayMenu":{"type":"object","properties":{"breakfast":{"minItems":1,"maxItems":8,"type":"array","items":{"$ref":"#/$defs/MealOption"}},"lunch":{"minItems":1,"maxItems":8,"type":"array","items":{"$ref":"#/$defs/MealOption"}},"snack":{"minItems":1,"maxItems":8,"type":"array","items":{"$ref":"#/$defs/MealOption"}},"dinner":{"minItems":1,"maxItems":8,"type":"array","items":{"$ref":"#/$defs/MealOption"}}},"additionalProperties":false},"MealOption":{"type":"object","properties":{"id":{"type":"string","minLength":1,"maxLength":64},"title":{"type":"string","minLength":1,"maxLength":140},"note":{"type":"string","maxLength":280}},"required":["id","title"],"additionalProperties":false},"WeekMenu":{"type":"object","properties":{"breakfast":{"$ref":"#/$defs/WeekMenuEntry"},"lunch":{"$ref":"#/$defs/WeekMenuEntry"},"snack":{"$ref":"#/$defs/WeekMenuEntry"},"dinner":{"$ref":"#/$defs/WeekMenuEntry"}},"additionalProperties":false},"WeekMenuEntry":{"type":"object","properties":{"options":{"minItems":1,"maxItems":8,"type":"array","items":{"$ref":"#/$defs/MealOption"}},"days":{"minItems":1,"maxItems":7,"type":"array","items":{"type":"string","enum":["mon","tue","wed","thu","fri","sat","sun"]}}},"required":["options"],"additionalProperties":false}}}'::json,
      doc
    )
  end
$$;

comment on function public.plan_doc_is_valid(jsonb) is 'True when a plan document is a valid version 1 plan, a valid version 2 envelope of modules, or a valid version 3 envelope with the modules placed on a grid and, if any, the looks the person gave them.';

-- An old copy of a plan that has looks by now, sent without any, may come from an app that does
-- not know them. Reading the plan again would not help it, so it gets the answer that asks for a
-- reload. An app that does know them reads the plan again on either answer, and carries on. The
-- rest of the function is as it was.
create or replace function public.save_plan(
  p_doc jsonb,
  p_expected_version integer,
  p_source text,
  p_input text default null,
  p_operations jsonb default null,
  p_changes jsonb default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_stored integer;
  v_looks boolean;
  v_version integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_source not in ('assistant', 'manual') then
    raise exception 'invalid_source' using errcode = '22023';
  end if;

  select public.plan_doc_version(p.doc), p.doc ? 'looks' into v_stored, v_looks
    from public.plans p
   where p.user_id = v_user;
  if public.plan_doc_version(p_doc) < coalesce(v_stored, 1) then
    raise exception 'client_outdated' using errcode = 'PW001';
  end if;

  update public.plans
     set doc = p_doc,
         version = public.plans.version + 1,
         updated_at = now()
   where user_id = v_user
     and public.plans.version = p_expected_version
  returning public.plans.version into v_version;

  if v_version is null then
    if v_looks and not (p_doc ? 'looks') then
      raise exception 'client_outdated' using errcode = 'PW001';
    end if;
    raise exception 'version_conflict' using errcode = '40001';
  end if;

  insert into public.plan_revisions (user_id, version, doc, source, input, operations, changes)
  values (v_user, v_version, p_doc, p_source, left(p_input, 2000), p_operations, p_changes);

  delete from public.plan_revisions
   where user_id = v_user
     and public.plan_revisions.version <= v_version - 200;

  return v_version;
end
$$;

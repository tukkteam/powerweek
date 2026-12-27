-- A card can have a background behind it, one of the app's own (issue #24,
-- docs/adr/0020-card-backgrounds.md). It is one more part of how a person sees a module, next to
-- the name, the colour and the icon they gave it:
--
--   "looks": { "habits": { "tone": "rose", "background": "dots" } }
--
-- Left out, the card is plain, as every module comes, so every stored plan is as valid as it was
-- and nothing stored is rewritten. An app built before this one reads a document strictly and
-- cannot open a plan that has one: a page left open on it asks for a reload. For that reason this
-- migration goes in before the app that writes it.
--
-- Like a tone or an icon, only the shape of the name is checked here. Which backgrounds exist is
-- the app's to say (apps/web/modules/palette.ts), so that adding one needs no migration.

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
      '{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object","properties":{"schemaVersion":{"type":"number","const":3},"layout":{"maxItems":24,"type":"array","items":{"type":"object","properties":{"module":{"type":"string","pattern":"^[a-z][a-z0-9-]{1,31}$"},"x":{"type":"integer","minimum":0,"maximum":3},"y":{"type":"integer","minimum":0,"maximum":191},"w":{"type":"integer","minimum":1,"maximum":4},"h":{"type":"integer","minimum":1,"maximum":8}},"required":["module","x","y","w","h"],"additionalProperties":false}},"modules":{"type":"object","propertyNames":{"type":"string","pattern":"^[a-z][a-z0-9-]{1,31}$"},"additionalProperties":{"type":"object","properties":{"v":{"type":"integer","minimum":1,"maximum":9999},"data":{"type":"object","propertyNames":{"type":"string"},"additionalProperties":{}}},"required":["v","data"],"additionalProperties":false}},"looks":{"type":"object","propertyNames":{"type":"string","pattern":"^[a-z][a-z0-9-]{1,31}$"},"additionalProperties":{"type":"object","properties":{"name":{"type":"string","minLength":1,"maxLength":24},"icon":{"type":"string","pattern":"^[a-z][a-z0-9-]{0,31}$"},"tone":{"type":"string","pattern":"^[a-z][a-z0-9-]{0,31}$"},"background":{"type":"string","pattern":"^[a-z][a-z0-9-]{0,31}$"}},"additionalProperties":false}}},"required":["schemaVersion","layout","modules"],"additionalProperties":false}'::json,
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

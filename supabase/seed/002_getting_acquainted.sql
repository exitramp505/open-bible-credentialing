-- Form 1.0 was verified against Jotform form 90424467685163 on 2026-09-16.
-- The complete portable definition lives in forms/getting_acquainted/v1.json.
insert into public.form_templates(form_key, version, json_schema, sensitive_json_paths, status)
values (
  'getting_acquainted',
  1,
  '{"title":"1.0 Getting Acquainted","source":{"system":"Jotform","formId":"90424467685163"},"schemaFile":"forms/getting_acquainted/v1.json"}'::jsonb,
  '[
    "marital.previousMarriages", "marital.previousMarriageDisposition", "marital.divorceCount",
    "marital.annulmentCount", "marital.circumstances", "marital.circumstancesExplanation",
    "spouse.previousMarriages", "spouse.previousMarriageDisposition", "spouse.divorceCount",
    "spouse.annulmentCount", "spouse.circumstances", "spouse.circumstancesExplanation"
  ]'::jsonb,
  'published'
)
on conflict(form_key, version) do update
set json_schema = excluded.json_schema,
    sensitive_json_paths = excluded.sensitive_json_paths,
    status = excluded.status;

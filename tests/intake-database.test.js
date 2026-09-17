import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { buildGettingAcquaintedAnswers } from '../packages/shared/getting-acquainted.js';
import { validIntake } from './fixtures.js';

let db;
const hash = (s) => createHash('sha256').update(s).digest('hex');
const east = '00000000-0000-4000-8000-000000000011';
const pacific = '00000000-0000-4000-8000-000000000012';
const organization = '00000000-0000-4000-8000-000000000001';
before(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  // Supabase-provided roles/auth stub only; application SQL executes unchanged.
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated, service_role;
    grant execute on function auth.uid() to authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;`);
  for (const file of (await readdir('supabase/migrations')).sort()) {
    await db.exec(await readFile(`supabase/migrations/${file}`, 'utf8'));
  }
  for (const file of (await readdir('supabase/seed')).sort()) await db.exec(await readFile(`supabase/seed/${file}`, 'utf8'));
});
after(async () => { await db?.close(); });
async function rpc({ key = randomUUID(), answers = validIntake, actor = randomUUID(), region = 'east', requestHash } = {}) {
  const normalized = buildGettingAcquaintedAnswers(answers);
  await db.exec('set role service_role');
  try {
    const r = await db.query('select public.submit_getting_acquainted($1,$2,$3,$4::jsonb,$5) as result',
      [hash(key), requestHash || hash(JSON.stringify(normalized)), hash(actor), JSON.stringify(normalized), region]);
    return r.rows[0].result;
  } finally { await db.exec('reset role'); }
}
async function count(table) { return Number((await db.query(`select count(*) as n from public.${table}`)).rows[0].n); }
async function asUser(id, sql) {
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  await db.exec('set role authenticated');
  try { return await db.query(sql); } finally { await db.exec('reset role'); }
}
async function staff(role, region, district = null) {
  const id = randomUUID();
  await db.query('insert into auth.users(id,email) values($1,$2)', [id, `${id}@example.com`]);
  await db.query('insert into public.role_assignments(user_id,role_key,organization_id,region_id,district_id) values($1,$2,$3,$4,$5)', [id, role, organization, region, district]);
  return id;
}
test('transaction persists complete intake, private evidence, and audit without assigning district/type/login', async () => {
  const receipt = await rpc({ answers: { ...validIntake,
    marital: { status: 'married', previousMarriages: true, previousMarriageDisposition: 'divorce',
      divorceCount: 1, circumstances: ['Other'], circumstancesExplanation: 'PRIVATE TEST DETAIL' },
    spouse: { name: 'Alex Example', previousMarriages: true, previousMarriageDisposition: 'annulled',
      annulmentCount: 1, circumstances: ['Other'], circumstancesExplanation: 'SPOUSE PRIVATE DETAIL' }
  } });
  assert.match(receipt.displayId, /^OBE-\d{4}-\d{4,}$/);
  const { rows: [row] } = await db.query('select * from public.credential_applications where display_id=$1', [receipt.displayId]);
  assert.equal(row.workflow_state, 'awaiting_routing');
  assert.equal(row.district_id, null);
  assert.equal(row.credential_type_id, null);
  const { rows: [person] } = await db.query('select * from public.people where id=$1', [row.person_id]);
  assert.equal(person.user_id, null);
  assert.equal(person.region_id, null);
  const { rows: [form] } = await db.query('select * from public.form_submissions where application_id=$1', [row.id]);
  assert.equal(form.status, 'submitted');
  assert.ok(!JSON.stringify(form).includes('PRIVATE TEST DETAIL'));
  assert.ok(!JSON.stringify(form).includes('SPOUSE PRIVATE DETAIL'));
  assert.equal(await count('exception_cases'), 1);
  assert.ok(JSON.stringify((await db.query('select * from public.exception_case_payloads')).rows).includes('PRIVATE TEST DETAIL'));
  assert.ok(JSON.stringify((await db.query('select * from public.exception_case_payloads')).rows).includes('SPOUSE PRIVATE DETAIL'));
  assert.equal(await count('form_submission_versions'), 1);
  assert.ok(!JSON.stringify((await db.query('select * from public.audit_events')).rows).includes('PRIVATE TEST DETAIL'));
  assert.equal(await count('review_assignments'), 0);
});
test('retries replay; changed payload conflicts; same email with a new key creates a new person', async () => {
  const key = randomUUID(); const before = await count('people');
  const a = await rpc({ key });
  const b = await rpc({ key });
  assert.equal(a.displayId, b.displayId); assert.equal(b.replayed, true);
  assert.equal(await count('people'), before + 1);
  await assert.rejects(rpc({ key, answers: { ...validIntake, firstName: 'Changed' } }), /idempotency_conflict/);
  await rpc(); assert.equal(await count('people'), before + 2);
});
test('database limits new submissions per actor and permits retry of a saved receipt', async () => {
  const actor = randomUUID(); const key = randomUUID();
  await rpc({ actor, key });
  for (let i = 0; i < 4; i++) await rpc({ actor });
  const before = await count('people');
  await assert.rejects(rpc({ actor }), /rate_limited/);
  assert.equal(await count('people'), before);
  assert.equal((await rpc({ actor, key })).replayed, true);
});
test('unonboarded/unknown regions cannot silently become East', async () => {
  const before = await count('people');
  for (const region of ['pacific', null, 'forged']) await assert.rejects(rpc({ region }), /region_unavailable/);
  assert.equal(await count('people'), before);
  assert.equal(await count('regions'), 5);
});
test('late database failure rolls back person, sequence, rate event, and form', async () => {
  await db.exec(`create function public.test_reject_audit() returns trigger language plpgsql as $$ begin raise exception 'injected failure'; end $$;
    create trigger test_reject_audit before insert on public.audit_events for each row execute function public.test_reject_audit();`);
  const tables = ['people', 'credential_applications', 'form_submissions', 'form_submission_versions', 'rate_limit_events', 'transition_idempotency'];
  const before = await Promise.all(tables.map(count));
  const sequences = (await db.query('select * from public.application_number_sequences')).rows;
  try { await assert.rejects(rpc(), /injected failure/); }
  finally { await db.exec('drop trigger test_reject_audit on public.audit_events; drop function public.test_reject_audit();'); }
  assert.deepEqual(await Promise.all(tables.map(count)), before);
  assert.deepEqual((await db.query('select * from public.application_number_sequences')).rows, sequences);
});
test('real database roles enforce East/Pacific, national, district and disabled-account boundaries', async () => {
  await db.exec(`update public.regions set is_onboarded=true where code='pacific'`);
  await rpc({ region: 'pacific' });
  await db.exec(`update public.regions set is_onboarded=false where code='pacific'`);
  const eastCM = await staff('credentialing_manager', east);
  const pacificCM = await staff('credentialing_manager', pacific);
  const national = await staff('national_administrator', null);
  const eastRows = (await asUser(eastCM, 'select * from public.credential_applications')).rows;
  assert.ok(eastRows.length); assert.ok(eastRows.every(r => r.region_id === east));
  const pacificRows = (await asUser(pacificCM, 'select * from public.credential_applications')).rows;
  assert.equal(pacificRows.length, 1); assert.equal(pacificRows[0].region_id, pacific);
  assert.equal((await asUser(national, 'select * from public.credential_applications')).rows.length, await count('credential_applications'));
  const district = randomUUID();
  await db.query("insert into public.districts(id, region_id, code, name) values($1,$2,'test','Synthetic district')", [district, east]);
  const dd = await staff('district_director', east, district);
  assert.equal((await asUser(dd, 'select * from public.credential_applications')).rows.length, 0);
  await db.query('update public.credential_applications set district_id=$1 where id=$2', [district, eastRows[0].id]);
  assert.equal((await asUser(dd, 'select * from public.credential_applications')).rows.length, 1);
  assert.equal((await asUser(dd, 'select * from public.form_submissions')).rows.length, 0);
  await db.query("update public.user_accounts set status='disabled' where id=$1", [eastCM]);
  assert.equal((await asUser(eastCM, 'select * from public.credential_applications')).rows.length, 0);
});
test('browser roles cannot invoke intake, modify privileged rows, or read private evidence/status view', async () => {
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`set role ${role}`);
    try {
      for (const sql of [
        "select public.submit_getting_acquainted('x','x','x','{}','east')",
        'select * from public.exception_case_payloads', 'select * from public.form_submission_versions',
        'select * from public.exception_case_status', 'select * from public.transition_idempotency',
        "update public.credential_applications set workflow_state='approved'",
        "update public.role_assignments set role_key='national_administrator'",
        'delete from public.audit_events', 'select * from public.application_number_sequences'
      ]) await assert.rejects(db.query(sql), /permission denied/);
    } finally { await db.exec('reset role'); }
  }
});

test('Netlify gateway and transactional RPC work together with a synthetic submission', async () => {
  const { createHandler } = await import('../netlify/functions/submit-getting-acquainted.js');
  const handler = createHandler({
    env: { INTAKE_ENABLED: 'true', SUPABASE_URL: 'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY: 'synthetic', INTAKE_HASH_SECRET: 'synthetic-secret-with-at-least-32-characters' },
    clientFactory: () => ({ rpc: async (name, p) => {
      assert.equal(name, 'submit_getting_acquainted');
      await db.exec('set role service_role');
      try {
        const result = await db.query('select public.submit_getting_acquainted($1,$2,$3,$4::jsonb,$5) as result',
          [p.p_key, p.p_request_hash, p.p_actor_key, JSON.stringify(p.p_answers), p.p_region_code]);
        return { data: result.rows[0].result };
      } finally { await db.exec('reset role'); }
    } })
  });
  const request = { httpMethod: 'POST', headers: { 'idempotency-key': randomUUID(), 'x-nf-client-connection-ip': '192.0.2.99' }, body: JSON.stringify(validIntake) };
  const first = await handler(request);
  const retry = await handler(request);
  assert.equal(first.statusCode, 201); assert.equal(retry.statusCode, 200);
  assert.equal(JSON.parse(first.body).displayId, JSON.parse(retry.body).displayId);
});

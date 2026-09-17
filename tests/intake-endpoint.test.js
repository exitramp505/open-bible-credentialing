import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createHandler } from '../netlify/functions/submit-getting-acquainted.js';
import { handler as invite } from '../netlify/functions/send-invite.js';
import { submitIntake } from '../apps/web/src/lib/intake.js';
import { validIntake } from './fixtures.js';

const env = { INTAKE_ENABLED: 'true', SUPABASE_URL: 'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY: 'server-secret', INTAKE_HASH_SECRET: 'test-only-secret-at-least-32-characters' };
const event = (body = validIntake) => ({ httpMethod: 'POST', body: JSON.stringify(body), headers: { 'idempotency-key': randomUUID(), 'x-nf-client-connection-ip': '192.0.2.1' } });
function setup(reply = { data: { displayId: 'OBE-2026-0001', workflowState: 'awaiting_routing' } }) {
  const calls = [];
  const handler = createHandler({ env, clientFactory: (...args) => { calls.push(args); return { rpc: async (...rpc) => { calls.push(rpc); return reply; } }; } });
  return { handler, calls };
}
test('intake fails closed when unconfigured, with no demo success', async () => {
  const r = await createHandler({ env: {} })(event());
  assert.equal(r.statusCode, 503);
});
test('invalid input is rejected before creating a privileged client', async () => {
  const { handler, calls } = setup();
  for (const value of [null, [], {}, { ...validIntake, pastor: { ...validIntake.pastor, supportive: 'false' } }, { ...validIntake, marital: { status: 'single', previousMarriages: 'false' } }]) {
    assert.equal((await handler(event(value))).statusCode, 422);
  }
  assert.equal((await handler({ ...event(), body: '{' })).statusCode, 400);
  assert.equal((await handler({ ...event(), body: 'x'.repeat(65537) })).statusCode, 413);
  assert.equal((await handler({ ...event(), headers: {} })).statusCode, 400);
  assert.equal((await handler({ ...event(), httpMethod: 'GET' })).statusCode, 405);
  assert.equal((await handler(event({ ...validIntake, website: 'bot' }))).statusCode, 422);
  assert.equal(calls.length, 0);
});
test('only normalized server-derived parameters reach one transactional RPC', async () => {
  const { handler, calls } = setup();
  const result = await handler(event({ ...validIntake, workflowState: 'approved', regionCode: 'pacific', districtId: 'forged', userId: 'forged' }));
  assert.equal(result.statusCode, 201);
  assert.equal(calls[1][0], 'submit_getting_acquainted');
  const p = calls[1][1];
  assert.equal(p.p_region_code, 'east');
  assert.equal(p.p_answers.pastor.supportive, false);
  assert.equal(p.p_answers.workflowState, undefined);
  assert.match(p.p_actor_key, /^[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify(calls).includes('192.0.2.1'));
  assert.ok(!result.body.includes('jane@example.com'));
});
test('client-controlled forwarded IP is not used', async () => {
  const { handler, calls } = setup();
  const request = event(); delete request.headers['x-nf-client-connection-ip'];
  request.headers['x-forwarded-for'] = '192.0.2.2';
  assert.equal((await handler(request)).statusCode, 503);
  assert.equal(calls.length, 0);
});
test('RPC conflicts and failures return safe errors', async () => {
  for (const [message, status] of [['idempotency_conflict', 409], ['rate_limited', 429], ['region_unavailable', 422], ['secret database detail', 503]]) {
    const { handler } = setup({ error: { message } });
    const r = await handler(event());
    assert.equal(r.statusCode, status);
    assert.ok(!r.body.includes('secret database detail'));
  }
  assert.equal((await setup({ data: { displayId: 'OBE-2026-0001', workflowState: 'awaiting_routing', replayed: true } }).handler(event())).statusCode, 200);
});
test('unprotected prototype mail route cannot send email', async () => {
  assert.equal((await invite(event())).statusCode, 503);
});
test('browser submits with its stable retry key and rejects false success', async () => {
  const key = randomUUID();
  let request;
  const receipt = { displayId: 'OBE-2026-0001', workflowState: 'awaiting_routing' };
  assert.deepEqual(await submitIntake(validIntake, key, async (url, options) => {
    request = { url, ...options }; return { ok: true, json: async () => receipt };
  }), receipt);
  assert.equal(request.url, '/api/submit-getting-acquainted');
  assert.equal(request.headers['Idempotency-Key'], key);
  await assert.rejects(submitIntake(validIntake, key, async () => ({ ok: true, json: async () => ({ ...receipt, demo: true }) })), /No saved receipt/);
  await assert.rejects(submitIntake(validIntake, key, async () => ({ ok: false, json: async () => ({ error: 'Unavailable' }) })), /Unavailable/);
});

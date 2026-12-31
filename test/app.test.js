const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const fs = require('fs');
const { createApp } = require('../src/app');
const { checkAsset, recommend } = require('../src/rules');
const { template } = require('../src/generator');

const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'edmo-')), 'db.json');
const brief = { eventType: 'Webinar', program: 'Online MBA', title: 'Meet the MBA', dateTime: '2027-01-14T18:00', audience: 'Working professionals', goal: 100, budget: 4000 };
let server, base, marketing, advisor;

const call = async (url, body, token = marketing) => {
  const r = await fetch(base + url, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + token }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
const start = () => new Promise(done => { server = createApp(file, template).listen(0, () => { base = `http://127.0.0.1:${server.address().port}/api/`; done(); }); });
const login = async email => (await call('login', { email, password: 'demo123' })).body.token;
const planned = async () => {
  const c = (await call('campaigns', brief)).body;
  return (await call(`campaigns/${c.id}/plan`, { options: [{ channel: 'google', budget: 1100 }] })).body;
};

test.before(async () => { await start(); marketing = await login('marketing@example.edu'); advisor = await login('advisor@example.edu'); });
test.after(() => server.close());

test('copy limits: Google headline 30, description 90', () => {
  const ad = (h, d) => checkAsset({ type: 'ad', channel: 'google', content: { headline: 'a'.repeat(h), description: 'b'.repeat(d) } });
  assert.deepStrictEqual(ad(30, 90), []);
  assert.strictEqual(ad(31, 91).length, 2);
});
test('promises of admission or outcomes are flagged', () => {
  for (const text of ['Guaranteed admission', 'You will get a job', 'Secure your seat', '100% placement'])
    assert.ok(checkAsset({ type: 'landing', content: { headline: text, description: 'x' } }).length, text);
});
test('form without consent is flagged', () => {
  assert.ok(checkAsset({ type: 'form', content: { fields: [{ name: 'email', type: 'email' }] } }).length);
});
test('recommendations: 4-6 options with estimates', () => {
  const list = recommend(brief);
  assert.ok(list.length >= 4 && list.length <= 6);
  assert.strictEqual(list[0].estimated, Math.floor(list[0].budget / list[0].cpr));
});
test('advisor and anonymous users are refused by the API', async () => {
  for (const url of ['campaigns', 'audit']) assert.strictEqual((await call(url, null, advisor)).status, 403);
  assert.strictEqual((await call('campaigns', brief, advisor)).status, 403);
  assert.strictEqual((await call('campaigns', null, 'bad')).status, 401);
});
test('plan over budget is rejected', async () => {
  const c = (await call('campaigns', brief)).body;
  assert.strictEqual((await call(`campaigns/${c.id}/plan`, { options: [{ channel: 'meta', budget: 9000 }] })).status, 422);
});
test('server blocks approval of failing copy', async () => {
  const c = await planned(); const ad = c.assets[0];
  await call(`campaigns/${c.id}/assets/${ad.id}/edit`, { content: { headline: 'x'.repeat(31), description: 'ok' } });
  assert.strictEqual((await call(`campaigns/${c.id}/assets/${ad.id}/approve`, {})).status, 422);
});
test('launch needs every approval and confirmation; edits reset approval; audit persists', async () => {
  const c = await planned(); const url = `campaigns/${c.id}`;
  assert.strictEqual((await call(url + '/launch', { confirm: true })).status, 422);
  for (const a of c.assets) assert.strictEqual((await call(`${url}/assets/${a.id}/approve`, {})).status, 200);
  const edited = await call(`${url}/assets/${c.assets[0].id}/regenerate`, {});
  assert.strictEqual(edited.body.assets[0].approved, false);
  await call(`${url}/assets/${c.assets[0].id}/approve`, {});
  assert.strictEqual((await call(url + '/launch', {})).status, 400);
  assert.strictEqual((await call(url + '/launch', { confirm: true })).body.status, 'launched');
  assert.strictEqual((await call(url + '/launch', { confirm: true })).status, 409);
  const saved = JSON.parse(fs.readFileSync(file));
  assert.ok(saved.audit.some(a => a.action === 'launched campaigns' && a.user === 'marketing@example.edu' && a.time));
});
test('chat reads the example request from the brief', async () => {
  const r = (await call('chat', { message: 'Plan a webinar for the Online MBA on Jan 14 with $4,000' })).body;
  assert.deepStrictEqual(r.missing, []);
  assert.strictEqual(r.brief.program, 'Online MBA');
  assert.strictEqual(r.brief.budget, 4000);
  assert.match(r.brief.dateTime, /-01-14T18:00$/);
});
test('chat asks for missing details', async () => {
  const r = (await call('chat', { message: 'Plan a webinar' })).body;
  assert.strictEqual(r.missing.length, 3);
});
test('advisor cannot use the chat API', async () => {
  assert.strictEqual((await call('chat', { message: 'Plan a webinar' }, advisor)).status, 403);
});

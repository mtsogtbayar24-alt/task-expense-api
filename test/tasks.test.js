// Acceptance tests for /tasks. Uses only Node built-ins (node:test, fetch).
// Runs against TEST_DATABASE_URL, never the dev DATABASE_URL.
require('dotenv').config({ quiet: true });
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const JWT_SECRET = process.env.JWT_SECRET;
if (!TEST_DATABASE_URL) throw new Error('TEST_DATABASE_URL is not set');
if (!JWT_SECRET) throw new Error('JWT_SECRET is not set');

const PORT = 3000 + Math.floor(Math.random() * 1000) + 1000;
const BASE = `http://localhost:${PORT}`;
const pool = new Pool({ connectionString: TEST_DATABASE_URL });
let server;
let alice;
let bob;

async function createUser(name) {
  const email = `${name}-${Date.now()}-${Math.random().toString(36).slice(2)}@test.local`;
  const { rows } = await pool.query(
    `INSERT INTO users (email, password_hash, email_verified) VALUES ($1, 'x', TRUE) RETURNING id, email`,
    [email]
  );
  const user = rows[0];
  user.token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '15m' });
  return user;
}

function api(method, url, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return fetch(`${BASE}${url}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`${BASE}/health`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Server did not start');
}

before(async () => {
  server = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
    env: { ...process.env, PORT: String(PORT), DATABASE_URL: TEST_DATABASE_URL },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  await waitForServer();
  alice = await createUser('alice');
  bob = await createUser('bob');
});

after(async () => {
  if (alice && bob) {
    await pool.query('DELETE FROM expenses WHERE user_id = ANY($1)', [[alice.id, bob.id]]);
    await pool.query('DELETE FROM users WHERE id = ANY($1)', [[alice.id, bob.id]]);
  }
  await pool.end();
  if (server) server.kill();
});

test('1. unauthenticated request returns 401', async () => {
  for (const [method, url] of [['GET', '/tasks'], ['POST', '/tasks'], ['GET', '/tasks/1'],
    ['PATCH', '/tasks/1'], ['DELETE', '/tasks/1']]) {
    const res = await api(method, url);
    assert.equal(res.status, 401, `${method} ${url}`);
  }
  const bad = await api('GET', '/tasks', { token: 'not-a-real-token' });
  assert.equal(bad.status, 401);
});

test('2. created task appears in the owner\'s list', async () => {
  const res = await api('POST', '/tasks', {
    token: alice.token,
    body: { title: 'Buy milk', description: '2 liters', due_date: '2026-12-31', user_id: bob.id },
  });
  assert.equal(res.status, 201);
  const task = await res.json();
  assert.equal(task.title, 'Buy milk');
  assert.equal(task.completed, false);
  assert.equal(task.user_id, alice.id, 'user_id must come from the token, not the body');

  const list = await (await api('GET', '/tasks', { token: alice.token })).json();
  assert.ok(list.some((t) => t.id === task.id));

  const bobList = await (await api('GET', '/tasks', { token: bob.token })).json();
  assert.ok(!bobList.some((t) => t.id === task.id));
});

test('3. another user gets 404 on GET, PATCH and DELETE', async () => {
  const task = await (await api('POST', '/tasks', { token: alice.token, body: { title: 'Private' } })).json();

  assert.equal((await api('GET', `/tasks/${task.id}`, { token: bob.token })).status, 404);
  assert.equal((await api('PATCH', `/tasks/${task.id}`, { token: bob.token, body: { completed: true } })).status, 404);
  assert.equal((await api('DELETE', `/tasks/${task.id}`, { token: bob.token })).status, 404);

  const still = await api('GET', `/tasks/${task.id}`, { token: alice.token });
  assert.equal(still.status, 200);
  const body = await still.json();
  assert.equal(body.completed, false, 'bob\'s PATCH must not have changed the task');
});

test('4. PATCH can set completed to true', async () => {
  const task = await (await api('POST', '/tasks', { token: alice.token, body: { title: 'Finish' } })).json();
  const res = await api('PATCH', `/tasks/${task.id}`, { token: alice.token, body: { completed: true } });
  assert.equal(res.status, 200);
  const updated = await res.json();
  assert.equal(updated.completed, true);

  const done = await (await api('GET', '/tasks?completed=true', { token: alice.token })).json();
  assert.ok(done.some((t) => t.id === task.id));
  const notDone = await (await api('GET', '/tasks?completed=false', { token: alice.token })).json();
  assert.ok(!notDone.some((t) => t.id === task.id));
});

test('5. GET after DELETE returns 404', async () => {
  const task = await (await api('POST', '/tasks', { token: alice.token, body: { title: 'Temp' } })).json();
  const del = await api('DELETE', `/tasks/${task.id}`, { token: alice.token });
  assert.equal(del.status, 204);
  assert.equal((await api('GET', `/tasks/${task.id}`, { token: alice.token })).status, 404);
});

test('6. empty title returns 400', async () => {
  assert.equal((await api('POST', '/tasks', { token: alice.token, body: { title: '' } })).status, 400);
  assert.equal((await api('POST', '/tasks', { token: alice.token, body: { title: '   ' } })).status, 400);
  assert.equal((await api('POST', '/tasks', { token: alice.token, body: {} })).status, 400);

  const task = await (await api('POST', '/tasks', { token: alice.token, body: { title: 'Keep' } })).json();
  assert.equal((await api('PATCH', `/tasks/${task.id}`, { token: alice.token, body: { title: '' } })).status, 400);
});

test('dates round-trip as YYYY-MM-DD (tasks.due_date and expenses.spent_at)', async () => {
  const created = await (await api('POST', '/tasks', {
    token: alice.token, body: { title: 'Dated', due_date: '2026-12-31' },
  })).json();
  assert.equal(created.due_date, '2026-12-31');

  const fetched = await (await api('GET', `/tasks/${created.id}`, { token: alice.token })).json();
  assert.equal(fetched.due_date, '2026-12-31');

  const patched = await (await api('PATCH', `/tasks/${created.id}`, {
    token: alice.token, body: { due_date: '2027-01-01' },
  })).json();
  assert.equal(patched.due_date, '2027-01-01');

  const expense = await (await api('POST', '/expenses', {
    token: alice.token, body: { amount: 5000, category: 'food', spent_at: '2026-12-31' },
  })).json();
  assert.equal(expense.spent_at, '2026-12-31');
  const fetchedExpense = await (await api('GET', `/expenses/${expense.id}`, { token: alice.token })).json();
  assert.equal(fetchedExpense.spent_at, '2026-12-31');
});

test('validation: invalid completed, due_date and non-whitelisted fields return 400', async () => {
  const task = await (await api('POST', '/tasks', { token: alice.token, body: { title: 'Validate' } })).json();
  const patch = (body) => api('PATCH', `/tasks/${task.id}`, { token: alice.token, body });

  assert.equal((await patch({ completed: 'yes' })).status, 400);
  assert.equal((await patch({ due_date: '2026-02-30' })).status, 400);
  assert.equal((await patch({ due_date: 'tomorrow' })).status, 400);
  assert.equal((await patch({ user_id: bob.id })).status, 400);
  assert.equal((await patch({})).status, 400);
  assert.equal((await api('POST', '/tasks', { token: alice.token, body: { title: 'x', due_date: '13/01/2026' } })).status, 400);
  assert.equal((await api('GET', '/tasks?completed=maybe', { token: alice.token })).status, 400);
});

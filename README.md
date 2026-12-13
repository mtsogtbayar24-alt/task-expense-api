# Task Expense API
Tracks user expenses, calculates sums, and filters by category and date. All data stored in Postgres.
## Tech Stack
- Node.js / Express 5
- PostgreSQL (Docker)
- pg, dotenv

## Setup
1. git clone https://github.com/mtsogtbayar24-alt/task-expense-api.git
2. npm install
3. cp .env.example .env (then set DATABASE_URL in .env)
4. docker run -d --name taskpg -e POSTGRES_PASSWORD=tmpass 5432:5432 postgres:16
5. npm run dev  (or  npm start)

## API
| Method | Path            | Description        |
|--------|-----------------|--------------------|
| GET    | /health         | Health check       |
| GET    | /expenses       | List all expenses  |
| POST   | /expenses       | Create an expense  |
| GET    | /expenses/:id   | Get expense by id  |
| POST   | /tasks          | Create a task      |
| GET    | /tasks          | List own tasks (`?completed=true\|false`) |
| GET    | /tasks/:id      | Get own task by id |
| PATCH  | /tasks/:id      | Update own task    |
| DELETE | /tasks/:id      | Delete own task    |

## Tasks
All `/tasks` endpoints require `Authorization: Bearer <token>` (from `POST /auth/login`) and are scoped to the logged-in user.
`user_id` always comes from the token; a `user_id` in the request body is ignored (POST) or rejected (PATCH).
A task owned by another user returns `404`, the same as a task that does not exist.

| Endpoint | Body / query | Success | Errors |
|----------|--------------|---------|--------|
| POST /tasks | `title` (required, non-empty), `description` (optional string), `due_date` (optional, `YYYY-MM-DD`) | 201 + task | 400 invalid input, 401 |
| GET /tasks | optional `?completed=true` or `?completed=false` | 200 + array | 400 invalid filter, 401 |
| GET /tasks/:id | — | 200 + task | 400 bad id, 401, 404 |
| PATCH /tasks/:id | any of `title`, `description`, `due_date`, `completed` (boolean); `description` and `due_date` may be `null` | 200 + task | 400 invalid value, unknown field or empty body, 401, 404 |
| DELETE /tasks/:id | — | 204 | 400 bad id, 401, 404 |

Example:
```
curl -s -X POST http://localhost:3000/tasks \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"Buy milk","description":"2 liters","due_date":"2026-12-31"}'
```
Response `201 Created`:
```json
{"id":13,"user_id":5,"title":"Buy milk","description":"2 liters","completed":false,"due_date":"2026-12-31","created_at":"2026-12-13T02:28:18.550Z","updated_at":"2026-12-13T02:28:18.550Z"}
```
Date columns (`due_date`, `expenses.spent_at`) are returned as `YYYY-MM-DD` strings.

## Database migrations
Run in this order. Each file uses `IF NOT EXISTS`, so re-running is safe.
```
psql "$DATABASE_URL" -f db/schema.sql      # fresh database only
psql "$DATABASE_URL" -f db/migrate-v2.sql  # users + expenses.user_id
psql "$DATABASE_URL" -f db/migrate-v3.sql  # tasks
```
An existing database that already has v2 only needs `migrate-v3.sql`.

## Tests
Tests use Node's built-in test runner (no extra dependencies). They need a **separate** Postgres database, set in `.env` as `TEST_DATABASE_URL`, and refuse to run without it, so your dev data is never touched. `JWT_SECRET` must also be set.
```
createdb taskexpense_test   # or: psql "$DATABASE_URL" -c "CREATE DATABASE taskexpense_test"
psql "$TEST_DATABASE_URL" -f db/schema.sql -f db/migrate-v2.sql -f db/migrate-v3.sql
npm test
```
The tests start the server on a random port, create two test users, and delete them when finished.

## Examples
curl -s http://localhost:3000/health
curl -s -X POST http://localhost:3000/expenses -H "Content-Type: application/json" -d '{"title":"Coffee","amount":5000,"category":"food"}'
curl -s http://localhost:3000/expenses/1

## Live demo

[Open the live demo](https://task-expense-api.onrender.com/)

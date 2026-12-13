const express = require('express');
const pool = require('./db');
const auth = require('./middleware/auth');

const router = express.Router();
router.use(auth);

const PATCH_FIELDS = ['title', 'description', 'due_date', 'completed'];
const MAX_INT = 2147483647;

function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 && id <= MAX_INT ? id : null;
}

function isValidTitle(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function isValidDescription(value) {
  return value === null || typeof value === 'string';
}

// due_date: null or a real calendar date in YYYY-MM-DD format
function isValidDueDate(value) {
  if (value === null) return true;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

router.post('/', async (req, res) => {
  const { title, description = null, due_date = null } = req.body || {};
  if (!isValidTitle(title)) {
    return res.status(400).json({ error: 'title is required' });
  }
  if (!isValidDescription(description)) {
    return res.status(400).json({ error: 'description must be a string' });
  }
  if (!isValidDueDate(due_date)) {
    return res.status(400).json({ error: 'due_date must be a date in YYYY-MM-DD format' });
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO tasks (user_id, title, description, due_date)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [req.user.id, title.trim(), description, due_date]
    );
    return res.status(201).json(rows[0]);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'An error occurred while processing the query.' });
  }
});

router.get('/', async (req, res) => {
  const { completed } = req.query;
  const conditions = ['user_id = $1'];
  const params = [req.user.id];

  if (completed !== undefined) {
    if (completed !== 'true' && completed !== 'false') {
      return res.status(400).json({ error: 'completed must be true or false' });
    }
    conditions.push(`completed = $${params.length + 1}`);
    params.push(completed === 'true');
  }

  try {
    const { rows } = await pool.query(
      `SELECT * FROM tasks WHERE ${conditions.join(' AND ')} ORDER BY id`,
      params
    );
    return res.json(rows);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'An error occurred while processing the query.' });
  }
});

router.get('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (id === null) {
    return res.status(400).json({ error: 'id must be a number greater than 0' });
  }
  try {
    const { rows } = await pool.query(
      'SELECT * FROM tasks WHERE id = $1 AND user_id = $2',
      [id, req.user.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'No task found with the specified id.' });
    }
    return res.json(rows[0]);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'An error occurred while processing the query.' });
  }
});

router.patch('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (id === null) {
    return res.status(400).json({ error: 'id must be a number greater than 0' });
  }
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object' });
  }
  const keys = Object.keys(body);
  const unknown = keys.filter((key) => !PATCH_FIELDS.includes(key));
  if (unknown.length > 0) {
    return res.status(400).json({ error: `Unknown fields: ${unknown.join(', ')}` });
  }
  if (keys.length === 0) {
    return res.status(400).json({ error: `Provide at least one of: ${PATCH_FIELDS.join(', ')}` });
  }
  if ('title' in body && !isValidTitle(body.title)) {
    return res.status(400).json({ error: 'title must be a non-empty string' });
  }
  if ('description' in body && !isValidDescription(body.description)) {
    return res.status(400).json({ error: 'description must be a string or null' });
  }
  if ('due_date' in body && !isValidDueDate(body.due_date)) {
    return res.status(400).json({ error: 'due_date must be a date in YYYY-MM-DD format or null' });
  }
  if ('completed' in body && typeof body.completed !== 'boolean') {
    return res.status(400).json({ error: 'completed must be a boolean' });
  }

  // Column names come only from the PATCH_FIELDS whitelist; values are parameterized.
  const sets = [];
  const params = [];
  for (const field of PATCH_FIELDS) {
    if (field in body) {
      params.push(field === 'title' ? body.title.trim() : body[field]);
      sets.push(`${field} = $${params.length}`);
    }
  }
  sets.push('updated_at = now()');
  params.push(id, req.user.id);

  try {
    const { rows } = await pool.query(
      `UPDATE tasks SET ${sets.join(', ')}
       WHERE id = $${params.length - 1} AND user_id = $${params.length} RETURNING *`,
      params
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'No task found with the specified id.' });
    }
    return res.json(rows[0]);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'An error occurred while processing the query.' });
  }
});

router.delete('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (id === null) {
    return res.status(400).json({ error: 'id must be a number greater than 0' });
  }
  try {
    const { rowCount } = await pool.query(
      'DELETE FROM tasks WHERE id = $1 AND user_id = $2',
      [id, req.user.id]
    );
    if (rowCount === 0) {
      return res.status(404).json({ error: 'No task found with the specified id.' });
    }
    return res.status(204).end();
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'An error occurred while processing the query.' });
  }
});

module.exports = router;

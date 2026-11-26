const express = require('express');
const db = require('../db');

const router = express.Router();

router.get('/', (_req, res) => {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const out = {};
  rows.forEach(r => { out[r.key] = parseValue(r.value); });
  res.json(out);
});

router.put('/', (req, res) => {
  const upsert = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  db.transaction(() => {
    Object.entries(req.body).forEach(([k, v]) => upsert.run(k, JSON.stringify(v)));
  })();
  res.json({ ok: true });
});

function parseValue(value) {
  try { return JSON.parse(value); } catch (_) { return value; }
}

module.exports = router;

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

// 删除单个键：PUT 只能新增/覆盖，删不掉的键会让后台「移除」变成假操作
router.delete('/:key', (req, res) => {
  const info = db.prepare('DELETE FROM settings WHERE key = ?').run(req.params.key);
  res.json({ ok: true, removed: info.changes });
});

function parseValue(value) {
  try { return JSON.parse(value); } catch (_) { return value; }
}

module.exports = router;

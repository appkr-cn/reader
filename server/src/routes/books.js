const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../db');
const { parseBook } = require('../services/parser');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 80 * 1024 * 1024 } });

const uploadsDir = path.join(__dirname, '..', '..', 'data', 'uploads');

function cleanBook(row) {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    categoryId: row.category_id,
    format: row.format,
    fileName: row.file_name,
    sourceType: row.source_type || 'text',
    pageCount: row.page_count || 0,
    summary: row.summary,
    toc: (() => { try { return JSON.parse(row.toc || '[]'); } catch { return []; } })(),
    progressChapter: row.progress_chapter,
    progressOffset: row.progress_offset,
    createdAt: row.created_at,
  };
}

router.get('/', (_req, res) => {
  const rows = db.prepare(`
    SELECT b.*, (SELECT COUNT(*) FROM chapters c WHERE c.book_id = b.id) AS chapter_count
    FROM books b ORDER BY b.created_at DESC
  `).all();
  res.json(rows.map(b => ({ ...cleanBook(b), chapterCount: b.chapter_count })));
});

router.get('/:id', (req, res) => {
  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(req.params.id);
  if (!book) return res.status(404).json({ error: '书籍不存在' });
  const chapters = db.prepare('SELECT chapter_index, title, text, body, notes FROM chapters WHERE book_id = ? ORDER BY chapter_index').all(req.params.id)
    .map(c => ({
      index: c.chapter_index,
      title: c.title,
      text: c.text,
      body: c.body ? c.body.split('\n\n') : [],
      notes: (() => { try { return JSON.parse(c.notes || '[]'); } catch { return []; } })(),
    }));
  res.json({ ...cleanBook(book), chapters });
});

function normalizeFileName(name) {
  // busboy 将 multipart 中的 UTF-8 文件名按 latin1 解码，这里回转
  const hasMojibake = /[À-ÿ]/.test(name);
  return hasMojibake ? Buffer.from(name, 'latin1').toString('utf8') : name;
}

router.post('/import', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: '未上传文件' });
    const originalname = normalizeFileName(req.file.originalname);
    const { buffer } = req.file;
    const { chapters, summary, toc, sourceType = 'text', pageCount = 0 } = await parseBook(buffer, originalname);
    const id = crypto.randomUUID();
    const title = String(req.body.title || '').trim() || path.basename(originalname, path.extname(originalname));
    const categoryId = req.body.categoryId ? Number(req.body.categoryId) : null;
    const format = path.extname(originalname).slice(1).toLowerCase();
    const storedName = `${id}.${format}`;

    fs.mkdirSync(uploadsDir, { recursive: true });
    fs.writeFileSync(path.join(uploadsDir, storedName), buffer);

    const save = db.transaction(() => {
      db.prepare(`INSERT INTO books (id, title, author, category_id, format, file_name, source_type, page_count, summary, toc, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, title, req.body.author || '', categoryId, format, originalname, sourceType, pageCount, summary, JSON.stringify(toc || []), new Date().toISOString());
      const ins = db.prepare('INSERT INTO chapters (book_id, chapter_index, title, text, body, notes) VALUES (?, ?, ?, ?, ?, ?)');
      chapters.forEach((c, i) => ins.run(id, i, c.title, c.text || '', (c.body || []).join('\n\n'), JSON.stringify(c.notes || [])));
    });
    save();

    res.status(201).json({ id, title, chapterCount: chapters.length });
  } catch (err) {
    const status = err.code === 'no-text-layer' || err.code === 'empty' ? 422 : 500;
    res.status(status).json({ error: err.message || '导入失败' });
  }
});

// 原文件流：图片型 PDF 前端按源页渲染需要读取原始文件
router.get('/:id/file', (req, res) => {
  const book = db.prepare('SELECT format, file_name FROM books WHERE id = ?').get(req.params.id);
  if (!book) return res.status(404).json({ error: '书籍不存在' });
  const file = path.join(uploadsDir, `${req.params.id}.${book.format}`);
  if (!fs.existsSync(file)) return res.status(404).json({ error: '原文件不存在' });
  res.setHeader('Content-Type', book.format === 'pdf' ? 'application/pdf' : 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="book.${book.format}"`);
  fs.createReadStream(file).pipe(res);
});

router.put('/:id/progress', (req, res) => {
  const { chapter, offset } = req.body;
  db.prepare('UPDATE books SET progress_chapter = ?, progress_offset = ? WHERE id = ?')
    .run(Number(chapter) || 0, Number(offset) || 0, req.params.id);
  res.json({ ok: true });
});

router.put('/:id', (req, res) => {
  const fields = [];
  const values = [];
  for (const key of ['title', 'author', 'categoryId']) {
    if (req.body[key] !== undefined) {
      const col = key === 'categoryId' ? 'category_id' : key;
      fields.push(`${col} = ?`);
      values.push(key === 'categoryId' ? (req.body[key] ? Number(req.body[key]) : null) : req.body[key]);
    }
  }
  if (fields.length) {
    values.push(req.params.id);
    db.prepare(`UPDATE books SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  }
  res.json({ ok: true });
});

router.delete('/:id', (req, res) => {
  const book = db.prepare('SELECT file_name, format FROM books WHERE id = ?').get(req.params.id);
  db.prepare('DELETE FROM books WHERE id = ?').run(req.params.id);
  if (book) {
    const file = path.join(uploadsDir, `${req.params.id}.${book.format}`);
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }
  res.json({ ok: true });
});

module.exports = router;

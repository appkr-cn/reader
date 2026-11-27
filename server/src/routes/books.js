const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../db');
const { parseBook } = require('../services/parser');
const { extract } = require('../services/parsers/pdf');
const { extractMetadata } = require('../services/metadata');
const { buildSkeleton, parseSkeleton, loadSection } = require('../services/book');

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
    toc: (() => { try { return JSON.parse(row.toc || '[]'); } catch { return []; } })(),
    progressChapter: row.progress_chapter,
    progressOffset: row.progress_offset,
    createdAt: row.created_at,
  };
}

// 旧书没有骨架时，用已缓存章节的元数据即时补建并回填（幂等，不动正文）
function ensureSkeleton(row) {
  let skeleton = parseSkeleton(row.skeleton);
  if (skeleton) return skeleton;
  const secs = db.prepare(
    'SELECT chapter_index, title, length(text) AS tlen, length(body) AS blen FROM chapters WHERE book_id = ? ORDER BY chapter_index'
  ).all(row.id);
  skeleton = {
    version: 1,
    rendition: row.source_type === 'pdf-image' ? 'pre-paginated' : 'reflowable',
    metadata: {
      title: row.title || '',
      author: row.author || '',
      format: row.format || '',
      sourceType: row.source_type || 'text',
      pageCount: row.page_count || 0,
    },
    toc: (() => { try { return JSON.parse(row.toc || '[]'); } catch { return []; } })(),
    sections: secs.map(s => ({
      index: s.chapter_index,
      label: s.title,
      size: Math.max(1, s.tlen || s.blen || 1),
    })),
  };
  db.prepare('UPDATE books SET skeleton = ? WHERE id = ?').run(JSON.stringify(skeleton), row.id);
  return skeleton;
}

router.get('/', (_req, res) => {
  const rows = db.prepare(`
    SELECT b.*, (SELECT COUNT(*) FROM chapters c WHERE c.book_id = b.id) AS chapter_count
    FROM books b ORDER BY b.created_at DESC
  `).all();
  res.json(rows.map(b => ({ ...cleanBook(b), chapterCount: b.chapter_count })));
});

// 按需加载单节正文：列表只传骨架，正文由此接口逐节取（懒加载）
router.get('/:id/sections/:index', (req, res) => {
  const book = db.prepare('SELECT id FROM books WHERE id = ?').get(req.params.id);
  if (!book) return res.status(404).json({ error: '书籍不存在' });
  const idx = Number(req.params.index);
  if (!Number.isInteger(idx) || idx < 0) return res.status(400).json({ error: '章节索引无效' });
  const section = loadSection(req.params.id, idx);
  if (!section) return res.status(404).json({ error: '章节不存在' });
  res.json(section);
});

router.get('/:id', (req, res) => {
  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(req.params.id);
  if (!book) return res.status(404).json({ error: '书籍不存在' });
  const skeleton = ensureSkeleton(book);
  res.json({
    ...cleanBook(book),
    skeleton,
    // 仅章节元数据，正文按 /sections/:index 按需加载
    chapters: skeleton.sections.map(s => ({ index: s.index, title: s.label, size: s.size })),
    sectionCount: skeleton.sections.length,
  });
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
    const {
      chapters, toc, sourceType = 'text', pageCount = 0,
      pdfInfo = null, firstPageText = '',
    } = await parseBook(buffer, originalname);
    const id = crypto.randomUUID();
    const detected = extractMetadata({ fileName: originalname, pdfInfo, firstPageText });
    const manualTitle = String(req.body.title || '').trim();
    const manualAuthor = String(req.body.author || '').trim();
    const title = manualTitle || detected.title || path.basename(originalname, path.extname(originalname));
    const author = manualAuthor || detected.author;
    const titleSource = manualTitle ? 'manual' : detected.titleSource;
    const authorSource = manualAuthor ? 'manual' : detected.authorSource;
    const categoryId = req.body.categoryId ? Number(req.body.categoryId) : null;
    const format = path.extname(originalname).slice(1).toLowerCase();
    const storedName = `${id}.${format}`;
    const skeleton = buildSkeleton({ chapters, toc, sourceType, title, author, format, pageCount });

    fs.mkdirSync(uploadsDir, { recursive: true });
    fs.writeFileSync(path.join(uploadsDir, storedName), buffer);

    const save = db.transaction(() => {
      db.prepare(`INSERT INTO books (id, title, author, category_id, format, file_name, source_type, page_count, toc, skeleton, title_source, author_source, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, title, author, categoryId, format, originalname, sourceType, pageCount,
          JSON.stringify(toc || []), JSON.stringify(skeleton), titleSource, authorSource, new Date().toISOString());
      const ins = db.prepare('INSERT INTO chapters (book_id, chapter_index, title, text, body, notes) VALUES (?, ?, ?, ?, ?, ?)');
      chapters.forEach((c, i) => ins.run(id, i, c.title, c.text || '', (c.body || []).join('\n\n'), JSON.stringify(c.notes || [])));
    });
    save();

    res.status(201).json({ id, title, author, chapterCount: chapters.length, skeleton });
  } catch (err) {
    const status = err.code === 'no-text-layer' || err.code === 'empty' ? 422 : 500;
    res.status(status).json({ error: err.message || '导入失败' });
  }
});

// 重新识别书名 / 作者：默认跳过用户手动改过的书，force=true 才覆盖
router.post('/reidentify', async (req, res) => {
  try {
    const force = !!req.body.force;
    const ids = Array.isArray(req.body.ids) ? req.body.ids.filter(Boolean) : null;
    const rows = ids && ids.length
      ? db.prepare(`SELECT * FROM books WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids)
      : db.prepare('SELECT * FROM books ORDER BY created_at').all();

    const changes = [];
    for (const row of rows) {
      if (!force && row.title_source === 'manual') {
        changes.push({ id: row.id, title: row.title, skipped: 'manual' });
        continue;
      }
      const file = path.join(uploadsDir, `${row.id}.${row.format}`);
      if (!fs.existsSync(file)) {
        changes.push({ id: row.id, title: row.title, skipped: 'missing-file' });
        continue;
      }

      let pdfInfo = null;
      let firstPageText = '';
      if (row.format === 'pdf') {
        try {
          const parsed = await extract(fs.readFileSync(file), { headOnly: true });
          pdfInfo = parsed.info || null;
          firstPageText = parsed.firstPageText || '';
        } catch {
          // 元数据读不出时退回纯文件名识别
        }
      } else {
        firstPageText = fs.readFileSync(file, 'utf8')
          .replace(/\r/g, '').split('\n').map(l => l.trim()).filter(Boolean).slice(0, 14).join('\n');
      }

      const meta = extractMetadata({ fileName: row.file_name, pdfInfo, firstPageText });
      const title = meta.title || row.title;
      const author = meta.author || '';
      if (title === row.title && author === (row.author || '')) {
        changes.push({ id: row.id, title, skipped: 'unchanged' });
        continue;
      }

      const skeleton = parseSkeleton(row.skeleton) || {};
      const nextSkeleton = {
        ...skeleton,
        metadata: { ...(skeleton.metadata || {}), title, author },
      };
      db.prepare('UPDATE books SET title = ?, author = ?, title_source = ?, author_source = ?, skeleton = ? WHERE id = ?')
        .run(title, author, meta.titleSource, meta.authorSource, JSON.stringify(nextSkeleton), row.id);

      changes.push({
        id: row.id,
        before: { title: row.title, author: row.author || '' },
        after: { title, author },
        titleSource: meta.titleSource,
        authorSource: meta.authorSource,
      });
    }

    res.json({
      total: rows.length,
      changed: changes.filter(c => c.after).length,
      skipped: changes.filter(c => c.skipped).length,
      changes,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || '重新识别失败' });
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
  if (req.body.title !== undefined) {
    fields.push('title_source = ?');
    values.push('manual');
  }
  if (req.body.author !== undefined) {
    fields.push('author_source = ?');
    values.push('manual');
  }
  if (req.body.title !== undefined || req.body.author !== undefined) {
    const row = db.prepare('SELECT skeleton FROM books WHERE id = ?').get(req.params.id);
    const skeleton = parseSkeleton(row?.skeleton) || {};
    const metadata = { ...(skeleton.metadata || {}) };
    if (req.body.title !== undefined) metadata.title = String(req.body.title || '');
    if (req.body.author !== undefined) metadata.author = String(req.body.author || '');
    fields.push('skeleton = ?');
    values.push(JSON.stringify({ ...skeleton, metadata }));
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

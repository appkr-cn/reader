const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../db');
const { parseBook } = require('../services/parser');
const { extract } = require('../services/parsers/pdf');
const { decodeText } = require('../services/text-decoder');
const { extractMetadata } = require('../services/metadata');
const { buildSkeleton, parseSkeleton, loadSection, normalizeRendition } = require('../services/book');

const router = express.Router();

// 上传先落临时目录再解析：80MB 内存直存会在 PPTX / 大 PDF 上直接把进程顶爆
const dataDir = process.env.READER_DATA_DIR || path.join(__dirname, '..', '..', 'data');
const uploadsDir = path.join(dataDir, 'uploads');
const tmpDir = path.join(dataDir, 'tmp');
const cacheDir = path.join(dataDir, 'cache');
fs.mkdirSync(tmpDir, { recursive: true });

// 内容指纹只对上传的原始字节计算，判重发生在解析之前：
// 同一本书改名 / 换扩展名 / 换分类都能拦住，且不会因书名识别差异误判。
function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

// 存量回填：老库没有 content_hash，全局判重对它们是「隐形」的。
// 启动时只处理空值行，读 uploads/<id>.<format> 补算，幂等；原文件丢失的历史行留空跳过。
function backfillFingerprints() {
  const rows = db.prepare("SELECT id, format FROM books WHERE content_hash IS NULL OR content_hash = ''").all();
  if (!rows.length) return;
  const upd = db.prepare('UPDATE books SET content_hash = ?, file_size = ? WHERE id = ?');
  let done = 0;
  for (const row of rows) {
    const file = path.join(uploadsDir, `${row.id}.${row.format}`);
    try {
      const buffer = fs.readFileSync(file);
      upd.run(sha256(buffer), buffer.length, row.id);
      done++;
    } catch {
      // 原文件已丢失的历史行不参与判重，保持空值即可
    }
  }
  if (done) console.log(`[dedupe] 已为 ${done} 本存量书回填内容指纹`);
}
backfillFingerprints();

const MAX_UPLOAD = 300 * 1024 * 1024;
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, tmpDir),
  filename: (_req, _file, cb) => cb(null, `${crypto.randomUUID()}.part`),
});
const upload = multer({ storage, limits: { fileSize: MAX_UPLOAD, files: 1 } });

// multer 的错误要转成 JSON，否则前端只会看到一坨 HTML
function uploadSingle(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: `文件超过 ${Math.round(MAX_UPLOAD / 1024 / 1024)}MB 上限` });
    }
    return res.status(400).json({ error: err.message || '上传失败' });
  });
}

const ASSET_MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.bmp': 'image/bmp', '.avif': 'image/avif',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.json': 'application/json',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.webm': 'video/webm',
};

function cleanBook(row) {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    categoryId: row.category_id,
    format: row.format,
    fileName: row.file_name,
    sourceType: row.source_type || 'text',
    rendition: normalizeRendition(row.rendition, row.source_type),
    meta: (() => { try { return JSON.parse(row.meta || '{}'); } catch { return {}; } })(),
    pageCount: row.page_count || 0,
    toc: (() => { try { return JSON.parse(row.toc || '[]'); } catch { return []; } })(),
    progressChapter: row.progress_chapter,
    progressOffset: row.progress_offset,
    recommendation: row.recommendation || '',
    contentHash: row.content_hash || '',
    fileSize: row.file_size || 0,
    createdAt: row.created_at,
  };
}

// 删一本：数据库行 + 原文件 + 解析缓存。单本删除与批量删除共用同一套清理
function removeBook(id) {
  const book = db.prepare('SELECT file_name, format FROM books WHERE id = ?').get(id);
  if (!book) return false;
  db.prepare('DELETE FROM books WHERE id = ?').run(id);
  const file = path.join(uploadsDir, `${id}.${book.format}`);
  if (fs.existsSync(file)) fs.unlinkSync(file);
  // 解析产物（EPUB / DOCX / PPTX 抽出的图片与预渲染页）跟着书一起删
  fs.rmSync(path.join(cacheDir, id), { recursive: true, force: true });
  return true;
}

// 旧书没有骨架时，用已缓存章节的元数据即时补建并回填（幂等，不动正文）
function ensureSkeleton(row) {
  let skeleton = parseSkeleton(row.skeleton);
  if (skeleton) return skeleton;
  const secs = db.prepare(
    'SELECT chapter_index, title, length(text) AS tlen, length(body) AS blen FROM chapters WHERE book_id = ? ORDER BY chapter_index'
  ).all(row.id);
  skeleton = {
    version: 2,
    rendition: normalizeRendition(row.rendition, row.source_type),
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
  // 只取列表要用的列：skeleton 是每本几百 KB 的章节骨架 JSON，列表根本不用，
  // 跟着 b.* 一起读出来再丢掉等于白读一遍磁盘（书多时最明显）。
  const rows = db.prepare(`
    SELECT b.id, b.title, b.author, b.category_id, b.format, b.file_name, b.source_type,
           b.rendition, b.meta, b.page_count, b.toc, b.progress_chapter, b.progress_offset,
           b.recommendation, b.content_hash, b.file_size, b.created_at,
           (SELECT COUNT(*) FROM chapters c WHERE c.book_id = b.id) AS chapter_count
    FROM books b ORDER BY b.created_at DESC
  `).all();
  res.json(rows.map(b => ({ ...cleanBook(b), chapterCount: b.chapter_count })));
});

// 存量重复组：按内容哈希分组，供书架「找出重复」清理入口使用。
// 必须放在 '/:id' 之前，否则 'duplicates' 会被当成书籍 id。
router.get('/duplicates', (_req, res) => {
  const hashes = db.prepare(`
    SELECT content_hash FROM books WHERE content_hash <> ''
    GROUP BY content_hash HAVING COUNT(*) > 1 ORDER BY MIN(created_at)
  `).all();
  const find = db.prepare(
    'SELECT id, title, author, file_name, format, created_at FROM books WHERE content_hash = ? ORDER BY created_at ASC'
  );
  const groups = hashes.map(r => {
    const books = find.all(r.content_hash).map(b => ({
      id: b.id, title: b.title, author: b.author,
      fileName: b.file_name, format: b.format, createdAt: b.created_at,
    }));
    return { contentHash: r.content_hash, count: books.length, books };
  });
  res.json({ groups, redundant: groups.reduce((n, g) => n + g.books.length - 1, 0) });
});

// 整理台预检：前端对每个 File 算 SHA-256 后批量查询，命中即在确认前标出重复。
// 只按哈希精确匹配，文件名 / 大小不参与判定（实测同名不同内容会误杀）。
router.post('/check-duplicates', (req, res) => {
  const hashes = Array.isArray(req.body.hashes)
    ? [...new Set(req.body.hashes.filter(h => typeof h === 'string' && /^[a-f0-9]{64}$/i.test(h)))].slice(0, 200)
    : [];
  const find = db.prepare(
    'SELECT id, title, author, file_name, format, created_at FROM books WHERE content_hash = ? ORDER BY created_at ASC LIMIT 1'
  );
  const matches = {};
  for (const h of hashes) {
    const b = find.get(h);
    if (b) matches[h] = {
      id: b.id, title: b.title, author: b.author,
      fileName: b.file_name, format: b.format, createdAt: b.created_at,
    };
  }
  res.json({ matches });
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

router.post('/import', uploadSingle, async (req, res) => {
  const tmpPath = req.file?.path;
  let createdId = null;
  try {
    if (!req.file) return res.status(400).json({ error: '未上传文件' });
    const originalname = normalizeFileName(req.file.originalname);
    const buffer = fs.readFileSync(tmpPath);
    // 解析前先判重：哈希命中就丢弃临时文件直接返回，不解析、不落盘、不写 cache。
    // force=true 用于「确实想在不同分类留一个副本」的显式放行。
    const contentHash = sha256(buffer);
    const fileSize = buffer.length;
    const force = req.body.force === true || String(req.body.force || '') === 'true';
    if (!force) {
      const dup = db.prepare(
        'SELECT id, title, author, file_name, format FROM books WHERE content_hash = ? ORDER BY created_at ASC LIMIT 1'
      ).get(contentHash);
      if (dup) {
        fs.rmSync(tmpPath, { force: true });
        return res.status(409).json({
          code: 'duplicate',
          error: `《${dup.title}》已在书架中，已跳过`,
          duplicateOf: {
            id: dup.id, title: dup.title, author: dup.author,
            fileName: dup.file_name, format: dup.format,
          },
        });
      }
    }
    // id 先定：DOCX / EPUB 抽出的图片要直接落到 cache/<id>/，blocks 里存最终 asset URL
    const id = crypto.randomUUID();
    createdId = id;
    const bookCache = path.join(cacheDir, id);
    const writeAsset = (rel, data, contentType) => {
      const abs = path.resolve(bookCache, rel);
      if (!abs.startsWith(bookCache + path.sep)) throw new Error('资源路径非法');
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, data);
      return `/api/books/${id}/asset/${String(rel).split(path.sep).join('/')}`;
    };
    const parsed = await parseBook(buffer, originalname, { bookId: id, writeAsset });
    const {
      chapters, toc, sourceType = 'text', pageCount = 0,
      pdfInfo = null, firstPageText = '', rendition, meta = {}, embedded = null,
    } = parsed;
    const detected = extractMetadata({
      fileName: originalname, pdfInfo, firstPageText, embedded,
      preferEmbedded: ['docx', 'epub', 'pptx'].includes(parsed.format),
    });
    const manualTitle = String(req.body.title || '').trim();
    const manualAuthor = String(req.body.author || '').trim();
    const title = manualTitle || detected.title || path.basename(originalname, path.extname(originalname));
    const author = manualAuthor || detected.author;
    const titleSource = manualTitle ? 'manual' : detected.titleSource;
    const authorSource = manualAuthor ? 'manual' : detected.authorSource;
    const categoryId = req.body.categoryId ? Number(req.body.categoryId) : null;
    // 导入整理阶段填写的推荐语（书架模式选中书的信息区展示）
    const recommendation = String(req.body.recommendation || '').trim();
    // 以嗅探出的真实格式落盘（.txt 里装 docx 时不能按扩展名存），但同样走扩展名白名单之外的兜底
    const format = parsed.format || path.extname(originalname).slice(1).toLowerCase();
    const storedName = `${id}.${format}`;
    const skeleton = buildSkeleton({
      chapters, toc, sourceType, title, author, format, pageCount, rendition, meta,
    });

    fs.mkdirSync(uploadsDir, { recursive: true });
    fs.renameSync(tmpPath, path.join(uploadsDir, storedName));

    const save = db.transaction(() => {
      db.prepare(`INSERT INTO books (id, title, author, category_id, format, file_name, source_type, rendition, meta, page_count, toc, skeleton, title_source, author_source, recommendation, content_hash, file_size, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, title, author, categoryId, format, originalname, sourceType,
          skeleton.rendition, JSON.stringify(meta || {}), pageCount,
          JSON.stringify(toc || []), JSON.stringify(skeleton), titleSource, authorSource,
          recommendation, contentHash, fileSize, new Date().toISOString());
      const ins = db.prepare('INSERT INTO chapters (book_id, chapter_index, title, text, body, blocks, notes) VALUES (?, ?, ?, ?, ?, ?, ?)');
      chapters.forEach((c, i) => ins.run(
        id, i, c.title, c.text || '', (c.body || []).join('\n\n'),
        JSON.stringify(c.blocks || []), JSON.stringify(c.notes || []),
      ));
    });
    save();

    res.status(201).json({
      id, title, author, chapterCount: chapters.length, format,
      rendition: skeleton.rendition, encoding: meta?.encoding || null, skeleton,
      categoryId, recommendation, contentHash, fileSize,
    });
  } catch (err) {
    // 未预期的解析异常保留堆栈，方便从服务日志定位具体格式与文件
    console.error('[import]', err);
    if (tmpPath) fs.rmSync(tmpPath, { force: true });
    // 解析中断时已经落盘的图片一并清掉，避免留下无主的 cache/<id>/
    if (createdId) fs.rmSync(path.join(cacheDir, createdId), { recursive: true, force: true });
    const status = err.code === 'unsupported-format' ? 415
      : (err.code === 'no-text-layer' || err.code === 'empty' || err.code === 'drm' || err.code === 'broken') ? 422
        : 500;
    res.status(status).json({ error: err.message || '导入失败', format: err.format || null });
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
        // 文本类原文件可能是 GBK / UTF-16，必须按探测到的编码读，不能硬当 UTF-8
        const { text } = decodeText(fs.readFileSync(file));
        firstPageText = text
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

// 批量管理：删除 / 移动到分类。一次调用处理整批，前端不用循环发单本请求
router.post('/batch', (req, res) => {
  const action = String(req.body.action || '');
  const ids = Array.isArray(req.body.ids)
    ? [...new Set(req.body.ids.filter(Boolean).map(String))]
    : [];
  if (!ids.length) return res.status(400).json({ error: '未选择书籍' });

  try {
    if (action === 'delete') {
      const removed = db.transaction(() => {
        let n = 0;
        for (const id of ids) if (removeBook(id)) n++;
        return n;
      })();
      return res.json({ ok: true, action, removed, total: ids.length });
    }

    if (action === 'move') {
      const raw = req.body.categoryId;
      // 「全部书籍」是视图不是容器，不能当归属分类；空值表示暂未分类
      let categoryId = (raw === null || raw === undefined || raw === '') ? null : Number(raw);
      if (categoryId !== null) {
        const cat = db.prepare('SELECT id, name FROM categories WHERE id = ?').get(categoryId);
        if (!cat) return res.status(400).json({ error: '分类不存在' });
        if (cat.name === '全部书籍') return res.status(400).json({ error: '「全部书籍」不是分类，请选择具体分类' });
      }
      const update = db.prepare('UPDATE books SET category_id = ? WHERE id = ?');
      const moved = db.transaction(() => ids.reduce((n, id) => n + update.run(categoryId, id).changes, 0))();
      return res.json({ ok: true, action, moved, total: ids.length, categoryId });
    }

    return res.status(400).json({ error: '未知的批量操作' });
  } catch (err) {
    res.status(500).json({ error: err.message || '批量操作失败' });
  }
});

// 解析产物只读路由：cache/<bookId>/ 下的图片、字体、幻灯片 HTML。
// 必须先把路径解析成绝对路径再校验前缀，否则 ../ 能读到整台机器。
router.get('/:id/asset/*', (req, res) => {
  const root = path.join(cacheDir, req.params.id);
  let rel = '';
  try {
    rel = decodeURIComponent(req.params[0] || '');
  } catch {
    return res.status(400).json({ error: '资源路径无效' });
  }
  if (!rel || rel.includes('\0')) return res.status(404).json({ error: '资源不存在' });
  const abs = path.resolve(root, rel);
  if (abs !== root && !abs.startsWith(root + path.sep)) {
    return res.status(404).json({ error: '资源不存在' });
  }
  let stat = null;
  try { stat = fs.statSync(abs); } catch { stat = null; }
  if (!stat || !stat.isFile()) return res.status(404).json({ error: '资源不存在' });
  res.setHeader('Content-Type', ASSET_MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  fs.createReadStream(abs).pipe(res);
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
  for (const key of ['title', 'author', 'categoryId', 'recommendation']) {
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
  if (!removeBook(req.params.id)) return res.status(404).json({ error: '书籍不存在' });
  res.json({ ok: true });
});

module.exports = router;

// 对已有书籍重新解析并应用三段式排版（title/body/notes），同时重建骨架。
// 保留书籍 id、标题、分类、进度、创建时间；只更新章节结构与骨架。
const fs = require('fs');
const path = require('path');
const db = require('../src/db');
const { parseBook } = require('../src/services/parser');
const { buildSkeleton } = require('../src/services/book');

const uploadsDir = path.join(__dirname, '..', 'data', 'uploads');
const books = db.prepare('SELECT * FROM books').all();

(async () => {
  for (const b of books) {
    const file = path.join(uploadsDir, `${b.id}.${b.format}`);
    if (!fs.existsSync(file)) { console.log(`[SKIP] 源文件不存在: ${b.title}`); continue; }
    const { chapters, toc, sourceType, pageCount } = await parseBook(fs.readFileSync(file), b.file_name);
    const skeleton = buildSkeleton({ chapters, toc, sourceType, title: b.title, author: b.author, format: b.format, pageCount });

    db.transaction(() => {
      db.prepare('DELETE FROM chapters WHERE book_id = ?').run(b.id);
      const ins = db.prepare('INSERT INTO chapters (book_id, chapter_index, title, text, body, notes) VALUES (?, ?, ?, ?, ?, ?)');
      chapters.forEach((c, i) => ins.run(b.id, i, c.title, c.text || '', (c.body || []).join('\n\n'), JSON.stringify(c.notes || [])));
      db.prepare('UPDATE books SET skeleton = ?, toc = ?, progress_chapter = MIN(progress_chapter, ?) WHERE id = ?')
        .run(JSON.stringify(skeleton), JSON.stringify(toc || []), Math.max(chapters.length - 1, 0), b.id);
    })();

    const noteCount = chapters.reduce((s, c) => s + (c.notes || []).length, 0);
    console.log(`[OK] ${b.title} | ${chapters.length} 章 | 释文 ${noteCount} 条 | 目录 ${toc.length} 项`);
  }
  console.log(`\n完成，共 ${books.length} 本`);
})().catch(e => { console.error(e); process.exit(1); });

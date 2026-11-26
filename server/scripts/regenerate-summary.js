// 用新的正文摘录算法重新生成书库已有书籍的摘要（不动正文/进度/分类）。
const db = require('../src/db');
const { buildSummary } = require('../src/services/summary');

const rows = db.prepare('SELECT id, title FROM books').all();
const getChapters = db.prepare('SELECT title, text FROM chapters WHERE book_id = ? ORDER BY chapter_index');
const update = db.prepare('UPDATE books SET summary = ? WHERE id = ?');

let count = 0;
for (const b of rows) {
  const chapters = getChapters.all(b.id);
  const summary = buildSummary(chapters);
  update.run(summary, b.id);
  const hasLabel = /【|】/.test(summary);
  console.log(`[OK] ${b.title} | 摘要 ${summary.length} 字 | 含目录标签: ${hasLabel}`);
  count++;
}
console.log(`\n重新生成 ${count} 本`);

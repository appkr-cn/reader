// 为已有书籍补生成目录（从 uploads 原文件重新解析），幂等
const fs = require('fs');
const path = require('path');
const db = require('../src/db');
const { parseBook } = require('../src/services/parser');

const uploadsDir = path.join(__dirname, '..', 'data', 'uploads');

(async () => {
  const books = db.prepare('SELECT id, title, format, file_name FROM books').all();
  for (const b of books) {
    const file = path.join(uploadsDir, `${b.id}.${b.format}`);
    if (!fs.existsSync(file)) { console.log('跳过（无原文件）:', b.title); continue; }
    try {
      const { toc } = await parseBook(fs.readFileSync(file), b.file_name);
      db.prepare('UPDATE books SET toc = ? WHERE id = ?').run(JSON.stringify(toc || []), b.id);
      console.log(`✓ ${b.title.slice(0, 24)} | ${toc.length} 项目录`);
    } catch (e) {
      console.log('✗ 失败:', b.title, e.message);
    }
  }
  console.log('完成');
})();

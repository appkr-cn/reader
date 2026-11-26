// 将本地目录中有文字层的 PDF 转译导入书库。
// 复用与 Web 导入完全相同的 parseBook 链路，按文件名去重（重复运行安全）。
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../src/db');
const { parseBook } = require('../src/services/parser');
const { buildSkeleton } = require('../src/services/book');

const DIR = process.env.PDF_DIR || 'D:/下载/抖音收藏';
// 只导入这些已确认有完整中文文字层的文件，排除扫描件/票据
const ALLOW = [
  '《小窗幽记》陈继儒.pdf',
  '【电子教材】倪海厦-天纪-人间道（可打印）.pdf',
  '【电子教材】倪海厦-天纪-地脉道（可打印）.pdf',
  '【电子教材】倪海厦-天纪-天机道（可打印）.pdf',
  '倪海厦人纪系列之针灸教程.pdf',
  '围炉夜话-分段-配释文.pdf',
  '天纪紫微斗数笔记详细有图版.pdf',
];

// 根据书名推断分类
function inferCategory(title) {
  if (/诗词|幽记|夜话|菜根|文学|四训/.test(title)) return '文学小说';
  if (/天纪|针灸|人纪|本草|紫微|奇门|历法/.test(title)) return '哲学历史';
  return '待读清单';
}

const uploadsDir = path.join(__dirname, '..', 'data', 'uploads');

(async () => {
  const catStmt = db.prepare('SELECT id FROM categories WHERE name = ?');
  let imported = 0, skipped = 0;
  for (const name of ALLOW) {
    const src = path.join(DIR, name);
    if (!fs.existsSync(src)) { console.log(`[SKIP] 文件不存在: ${name}`); skipped++; continue; }
    const exists = db.prepare('SELECT id FROM books WHERE file_name = ?').get(name);
    if (exists) { console.log(`[SKIP] 已存在: ${name}`); skipped++; continue; }

    const buffer = fs.readFileSync(src);
    const { chapters, toc, sourceType, pageCount } = await parseBook(buffer, name);
    const id = crypto.randomUUID();
    const title = path.basename(name, path.extname(name));
    const format = 'pdf';
    const categoryName = inferCategory(title);
    const cat = catStmt.get(categoryName);
    const categoryId = cat ? cat.id : null;
    const skeleton = buildSkeleton({ chapters, toc, sourceType, title, author: '', format, pageCount });

    fs.mkdirSync(uploadsDir, { recursive: true });
    fs.writeFileSync(path.join(uploadsDir, `${id}.${format}`), buffer);

    db.transaction(() => {
      db.prepare(`INSERT INTO books (id, title, author, category_id, format, file_name, source_type, page_count, toc, skeleton, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, title, '', categoryId, format, name, sourceType || 'text', pageCount || 0,
          JSON.stringify(toc || []), JSON.stringify(skeleton), new Date().toISOString());
      const ins = db.prepare('INSERT INTO chapters (book_id, chapter_index, title, text) VALUES (?, ?, ?, ?)');
      chapters.forEach((c, i) => ins.run(id, i, c.title, c.text || ''));
    })();
    console.log(`[OK] ${title} | ${chapters.length} 章 | 目录 ${toc.length} 项 | 分类 ${categoryName}`);
    imported++;
  }
  console.log(`\n完成: 新导入 ${imported} 本, 跳过 ${skipped} 本`);
  console.log(`书库现有: ${db.prepare('SELECT COUNT(*) c FROM books').get().c} 本`);
})().catch(e => { console.error('导入失败:', e); process.exit(1); });

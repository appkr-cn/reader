const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const dataDir = path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });

// 测试可通过 READER_DB_PATH 指向独立数据库，避免污染真实书库
const dbPath = process.env.READER_DB_PATH || path.join(dataDir, 'reader.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS books (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    author TEXT DEFAULT '',
    category_id INTEGER,
    format TEXT NOT NULL,
    file_name TEXT NOT NULL,
    source_type TEXT NOT NULL DEFAULT 'text',
    rendition TEXT NOT NULL DEFAULT 'reflowable',
    meta TEXT NOT NULL DEFAULT '{}',
    page_count INTEGER NOT NULL DEFAULT 0,
    summary TEXT DEFAULT '',
    recommendation TEXT NOT NULL DEFAULT '',
    content_hash TEXT NOT NULL DEFAULT '',
    file_size INTEGER NOT NULL DEFAULT 0,
    toc TEXT NOT NULL DEFAULT '[]',
    skeleton TEXT NOT NULL DEFAULT '{}',
    progress_chapter INTEGER NOT NULL DEFAULT 0,
    progress_offset INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS chapters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    book_id TEXT NOT NULL,
    chapter_index INTEGER NOT NULL,
    title TEXT NOT NULL,
    text TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    blocks TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '[]',
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_chapters_book ON chapters(book_id, chapter_index);

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

// 迁移：旧库 chapters 表补 body/notes 列（幂等）
const chapterCols = db.prepare('PRAGMA table_info(chapters)').all().map(c => c.name);
if (!chapterCols.includes('body')) db.exec("ALTER TABLE chapters ADD COLUMN body TEXT NOT NULL DEFAULT ''");
if (!chapterCols.includes('notes')) db.exec("ALTER TABLE chapters ADD COLUMN notes TEXT NOT NULL DEFAULT '[]'");
// 迁移：旧库 books 表补 toc 列（幂等）
const bookCols = db.prepare('PRAGMA table_info(books)').all().map(c => c.name);
if (!bookCols.includes('toc')) db.exec("ALTER TABLE books ADD COLUMN toc TEXT NOT NULL DEFAULT '[]'");
if (!bookCols.includes('source_type')) db.exec("ALTER TABLE books ADD COLUMN source_type TEXT NOT NULL DEFAULT 'text'");
if (!bookCols.includes('page_count')) db.exec("ALTER TABLE books ADD COLUMN page_count INTEGER NOT NULL DEFAULT 0");
// 迁移：书籍骨架（rendition / metadata / toc / sections 元数据），幂等
if (!bookCols.includes('skeleton')) db.exec("ALTER TABLE books ADD COLUMN skeleton TEXT NOT NULL DEFAULT '{}'");
// 迁移：书名/作者来源（manual / metadata / filename / content / fallback），用于跳过手动改名
if (!bookCols.includes('title_source')) db.exec("ALTER TABLE books ADD COLUMN title_source TEXT NOT NULL DEFAULT ''");
if (!bookCols.includes('author_source')) db.exec("ALTER TABLE books ADD COLUMN author_source TEXT NOT NULL DEFAULT ''");
// 迁移：阅读形态（reflowable / fixed / slides）与格式特有元数据
if (!bookCols.includes('rendition')) db.exec("ALTER TABLE books ADD COLUMN rendition TEXT NOT NULL DEFAULT 'reflowable'");
if (!bookCols.includes('meta')) db.exec("ALTER TABLE books ADD COLUMN meta TEXT NOT NULL DEFAULT '{}'");
// 迁移：导入整理时填写的推荐语（书架模式选中书的信息区展示），幂等
if (!bookCols.includes('recommendation')) db.exec("ALTER TABLE books ADD COLUMN recommendation TEXT NOT NULL DEFAULT ''");
// 迁移：全局判重用的原文件内容指纹，幂等。旧行的空值由 routes/books.js 启动时回填。
if (!bookCols.includes('content_hash')) db.exec("ALTER TABLE books ADD COLUMN content_hash TEXT NOT NULL DEFAULT ''");
if (!bookCols.includes('file_size')) db.exec("ALTER TABLE books ADD COLUMN file_size INTEGER NOT NULL DEFAULT 0");
// 只建普通索引：存量库里可能已有重复组，UNIQUE 索引会在建索引时直接失败导致后端起不来。
// 判重的唯一性由 /import 在应用层保证，存量重复交给「找出重复」清理入口处理。
db.exec('CREATE INDEX IF NOT EXISTS idx_books_content_hash ON books(content_hash)');
// 旧值归一：pre-paginated 是早期骨架里的写法，统一成 fixed
db.exec("UPDATE books SET rendition = 'fixed' WHERE rendition = 'pre-paginated'");
db.exec("UPDATE books SET rendition = 'fixed' WHERE source_type = 'pdf-image' AND rendition <> 'fixed'");
// 迁移：章节块模型（结构化正文，前端按块渲染）
const chapterCols2 = db.prepare('PRAGMA table_info(chapters)').all().map(c => c.name);
if (!chapterCols2.includes('blocks')) db.exec("ALTER TABLE chapters ADD COLUMN blocks TEXT NOT NULL DEFAULT ''");

// 迁移：旧版把有文字层的 PDF 抽文本重排，V2 起所有 PDF 都按原页固定版式渲染。
// 用已存的 page_count 重建「一源页一节」骨架与页段目录，幂等（rendition 已是 fixed 就跳过）。
function pageGroupToc(pageCount) {
  const toc = [];
  for (let start = 0; start < pageCount; start += 10) {
    const end = Math.min(start + 10, pageCount);
    toc.push({ label: `第 ${start + 1}–${end} 页`, chapterIndex: start });
  }
  return toc;
}
const legacyPdfs = db.prepare(
  "SELECT id, title, author, page_count, skeleton, meta FROM books WHERE format = 'pdf' AND rendition <> 'fixed'"
).all();
if (legacyPdfs.length) {
  const upd = db.prepare('UPDATE books SET rendition = ?, source_type = ?, skeleton = ?, toc = ?, meta = ? WHERE id = ?');
  const del = db.prepare('DELETE FROM chapters WHERE book_id = ?');
  const ins = db.prepare(
    "INSERT INTO chapters (book_id, chapter_index, title, text, body, blocks, notes) VALUES (?, ?, ?, '', ?, '', '[]')"
  );
  db.transaction(() => {
    for (const row of legacyPdfs) {
      const pageCount = Math.max(1, Number(row.page_count) || 1);
      let old = {};
      let oldMeta = {};
      try { old = JSON.parse(row.skeleton || '{}'); } catch { old = {}; }
      try { oldMeta = JSON.parse(row.meta || '{}'); } catch { oldMeta = {}; }
      const toc = pageGroupToc(pageCount);
      const meta = { ...oldMeta, format: 'pdf', rendition: 'fixed', pageCount, tocSource: 'pages' };
      const skeleton = {
        ...old,
        version: 2,
        rendition: 'fixed',
        metadata: {
          ...(old.metadata || {}),
          title: row.title || '', author: row.author || '',
          format: 'pdf', sourceType: 'pdf', pageCount,
        },
        meta,
        toc,
        sections: Array.from({ length: pageCount }, (_, i) => ({
          index: i, label: `第 ${i + 1} 页`, size: 1,
        })),
      };
      upd.run('fixed', 'pdf', JSON.stringify(skeleton), JSON.stringify(toc), JSON.stringify(meta), row.id);
      del.run(row.id);
      for (let i = 0; i < pageCount; i++) ins.run(row.id, i, `第 ${i + 1} 页`, `第 ${i + 1} 页（原页）`);
    }
  })();
}
// 旧分类名归一：不管以前判成 pdf-text 还是 pdf-image，现在都只是 pdf
db.exec("UPDATE books SET source_type = 'pdf' WHERE format = 'pdf' AND source_type <> 'pdf'");

// 旧分类「待读清单」已废弃：库内无藏书，直接移除该记录；未归类书保持 category_id 为 NULL，
// 留在「全部书籍」，不单独建导航分类。
db.exec("DELETE FROM categories WHERE name IN ('待读清单', '暂未分类')");

const defaultCategories = ['全部书籍', '文学小说', '技术阅读', '哲学历史'];
const insertCat = db.prepare('INSERT INTO categories (name, sort_order) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = ?)');
defaultCategories.forEach((name, i) => insertCat.run(name, i, name));

const defaultSettings = {
  theme: 'eyeCare', fontFamily: 'serif', fontSize: 18, lineHeight: 1.8, sidebarCollapsed: false,
  // 新版正文区排版参数
  measure: 720, padX: 46, paraGap: 14, indent: '2em', align: 'justify',
  flow: 'paginated', doublePage: false, tocOpen: true,
  // 站点标识：侧栏顶部品牌 + 浏览器标题 / 图标。icon 为空时用名称首字
  siteName: '书斋', siteIcon: '',
};
const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
Object.entries(defaultSettings).forEach(([k, v]) => insertSetting.run(k, JSON.stringify(v)));

module.exports = db;

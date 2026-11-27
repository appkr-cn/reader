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
    page_count INTEGER NOT NULL DEFAULT 0,
    summary TEXT DEFAULT '',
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

const defaultCategories = ['全部书籍', '文学小说', '技术阅读', '哲学历史', '待读清单'];
const insertCat = db.prepare('INSERT INTO categories (name, sort_order) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name = ?)');
defaultCategories.forEach((name, i) => insertCat.run(name, i, name));

const defaultSettings = {
  theme: 'eyeCare', fontSize: 18, lineHeight: 1.9, sidebarCollapsed: false,
  // 新版正文区排版参数
  measure: 720, padX: 46, paraGap: 14, indent: '2em', align: 'justify',
  flow: 'paginated', doublePage: false, tocOpen: true,
};
const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
Object.entries(defaultSettings).forEach(([k, v]) => insertSetting.run(k, JSON.stringify(v)));

module.exports = db;

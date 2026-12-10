/**
 * 启动参数（默认全开，避免影响 Docker / PM2 / 桌面版这些直接跑 node 的部署路径）：
 *   --no-static  只提供 /api，不托管 client/dist；开发期用它，避免打开 3104 看到旧构建
 *   --mock       内存数据库 + 示例书，不读写真实 reader.db
 * 也接受同名环境变量：READER_SERVE_STATIC=0 / READER_DATA_SOURCE=mock
 */
const ARGS = process.argv.slice(2);
const MOCK = ARGS.includes('--mock') || process.env.READER_DATA_SOURCE === 'mock';
const SERVE_STATIC = !ARGS.includes('--no-static') && process.env.READER_SERVE_STATIC !== '0';

const os = require('os');
const path = require('path');
const fs = require('fs');

// 必须在 require('./db') 与路由之前落地：两者都会在模块初始化时读 env
if (MOCK) {
  process.env.READER_DB_PATH = ':memory:';
  process.env.READER_DATA_DIR = process.env.READER_DATA_DIR || path.join(os.tmpdir(), 'reader-mock');
}

const express = require('express');
const cors = require('cors');
const db = require('./db');
const { findFreePort, expectedApiPort } = require('./ports');

if (MOCK) {
  const { seed } = require('./mock');
  const { categories, books } = seed(db);
  console.log(`[mock] 内存库就绪：${books} 本书 / ${categories} 个分类（不写真实 reader.db）`);
}

const app = express();
const expectedPort = expectedApiPort();

app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.use('/api/categories', require('./routes/categories'));
app.use('/api/books', require('./routes/books'));
app.use('/api/settings', require('./routes/settings'));

app.get('/api/status', (_req, res) => res.json({ ok: true, mode: MOCK ? 'mock' : 'db' }));

// 后台管理界面：纯静态、无构建，跟着仓库走。两种模式都挂，且必须在 dist 的
// catch-all 之前注册，否则 3104 会被 SPA 的 index.html 抢走 /admin。
const adminDir = path.join(__dirname, '..', 'public', 'admin');
if (fs.existsSync(adminDir)) {
  app.use('/admin', express.static(adminDir, { extensions: ['html'] }));
} else {
  console.warn('[admin] server/public/admin 不存在，后台界面不可用');
}

const dist = path.join(__dirname, '..', '..', 'client', 'dist');
const hasDist = fs.existsSync(dist);

if (!SERVE_STATIC) {
  // 纯 API 模式：根路径给一份索引，省得以为是服务挂了
  app.get('/', (_req, res) => {
    res.json({
      name: '书斋 API',
      mode: MOCK ? 'mock' : 'db',
      static: 'disabled（页面请走前端开发服务器 5104）',
      admin: '/admin/',
      endpoints: [
        'GET    /api/status',
        'GET    /api/books',
        'GET    /api/books/:id',
        'PUT    /api/books/:id',
        'DELETE /api/books/:id',
        'PUT    /api/books/:id/progress',
        'GET    /api/books/:id/sections/:index',
        'GET    /api/books/:id/file',
        'GET    /api/books/:id/asset/*',
        'GET    /api/books/duplicates',
        'POST   /api/books/check-duplicates',
        'POST   /api/books/import',
        'POST   /api/books/reidentify',
        'POST   /api/books/batch',
        'GET    /api/categories',
        'POST   /api/categories',
        'PUT    /api/categories/reorder',
        'PUT    /api/categories/:id',
        'DELETE /api/categories/:id',
        'GET    /api/settings',
        'PUT    /api/settings',
      ],
    });
  });
} else if (hasDist) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  console.warn('[static] client/dist 不存在，先跑 npm run build；当前只提供 /api');
}

async function main() {
  const { port: PORT, shifted } = await findFreePort(expectedPort);
  if (shifted) {
    console.warn(`[port] 后端端口 ${expectedPort} 被占用，已顺延到空闲端口 ${PORT}`);
  }

  // 把实际后端端口写给前端开发服务器（Vite 代理据此拼目标）；退出时清理
  const portFile = path.join(__dirname, '..', 'data', '.dev-port');
  fs.writeFileSync(portFile, String(PORT), 'utf8');
  const cleanupPortFile = () => { try { fs.rmSync(portFile, { force: true }); } catch { /* 忽略 */ } };
  process.on('exit', cleanupPortFile);
  process.on('SIGINT', () => { cleanupPortFile(); process.exit(0); });
  process.on('SIGTERM', () => { cleanupPortFile(); process.exit(0); });

  app.listen(PORT, '0.0.0.0', () => {
    const flags = [];
    if (MOCK) flags.push('mock 数据');
    if (!SERVE_STATIC) flags.push('仅 API');
    if (!hasDist && SERVE_STATIC) flags.push('无 dist');
    const suffix = flags.length ? `（${flags.join(' · ')}）` : '';
    console.log(`reader server running on http://127.0.0.1:${PORT}${suffix}`);
    console.log(`后台管理：http://127.0.0.1:${PORT}/admin/`);
  });
}

main().catch((err) => {
  console.error('[start] 后端启动失败：', err.message);
  process.exit(1);
});

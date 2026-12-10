import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const apiTarget = process.env.READER_API_TARGET || 'http://127.0.0.1:3104';
const webPort = Number(process.env.READER_WEB_PORT) || 5104;
const here = path.dirname(fileURLToPath(import.meta.url));
const pdfjsRoot = path.resolve(here, 'node_modules/pdfjs-dist');
// 版本号单一数据源：根 package.json；阶段名从预发布标识推导（1.1.1 -> STABLE）
const rootPkg = JSON.parse(fs.readFileSync(path.resolve(here, '..', 'package.json'), 'utf8'));
const appVersion = rootPkg.version;
const appStage = (appVersion.split('-')[1] || 'stable').split('.')[0].toUpperCase();
const ASSET_DIRS = ['cmaps', 'standard_fonts'];

/**
 * pdf.js 绘制中文 PDF 需要外部 CMap 与标准字体数据（缺了汉字会整片不绘制）。
 * 这些文件随 pdfjs-dist 一起安装，不入库：
 *   dev   — 中间件直接读 node_modules/pdfjs-dist，路径做前缀校验
 *   build — closeBundle 把两个目录拷进 dist/pdfjs/，随静态站点一起发布
 */
function pdfjsAssets() {
  const serve = {
    name: 'pdfjs-assets-serve',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = String(req.url || '').split('?')[0];
        if (!url.startsWith('/pdfjs/')) return next();
        const rel = url.slice('/pdfjs/'.length);
        const dir = ASSET_DIRS.find(d => rel.startsWith(`${d}/`));
        if (!dir) return next();
        const base = path.resolve(pdfjsRoot, dir);
        const file = path.resolve(base, rel.slice(dir.length + 1));
        if (file !== base && !file.startsWith(base + path.sep)) {
          res.statusCode = 404;
          return res.end();
        }
        fs.readFile(file, (err, buf) => {
          if (err) { res.statusCode = 404; return res.end(); }
          res.setHeader('Content-Type', 'application/octet-stream');
          res.setHeader('Cache-Control', 'public, max-age=86400');
          res.end(buf);
        });
      });
    },
  };
  const build = {
    name: 'pdfjs-assets-build',
    apply: 'build',
    closeBundle() {
      const out = path.resolve(here, 'dist', 'pdfjs');
      for (const dir of ASSET_DIRS) {
        const src = path.join(pdfjsRoot, dir);
        if (fs.existsSync(src)) fs.cpSync(src, path.join(out, dir), { recursive: true });
      }
    },
  };
  return [serve, build];
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __APP_STAGE__: JSON.stringify(appStage),
  },
  plugins: [vue(), pdfjsAssets()],
  server: {
    port: webPort,
    strictPort: false,
    proxy: {
      '/api': apiTarget,
    },
  },
});

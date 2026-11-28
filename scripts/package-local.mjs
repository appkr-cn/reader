#!/usr/bin/env node
/**
 * 打包「本地单机版」：一个能双击启动的独立文件夹，内置 Node 运行时与书库，
 * 不依赖开发目录、不联网、不需要系统装 Node。
 *
 *   node scripts/package-local.mjs                     # 输出到桌面 \书斋-本地版
 *   node scripts/package-local.mjs --out D:/tmp/pkg    # 指定输出目录
 *   node scripts/package-local.mjs --no-data           # 空书库（不带走现有数据）
 *   node scripts/package-local.mjs --port 4200         # 换端口（默认 4100）
 *   node scripts/package-local.mjs --skip-build        # 复用现有 client/dist
 *
 * 输出结构：
 *   runtime/node.exe   内置运行时（取自执行本脚本的 Node，须同为 Windows 版）
 *   app/server         src + package.json + node_modules
 *   app/client/dist    前端产物
 *   data/              reader.db（一致性快照）+ uploads
 *   启动.vbs / 停止.vbs / 启动-备用.cmd / 使用说明.txt / VERSION.txt
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATE = path.join(ROOT, 'scripts', 'local');

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const has = (name) => argv.includes(name);

const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const PORT = arg('--port', '4100');
const OUT = path.resolve(arg('--out', path.join(os.homedir(), 'Desktop', `书斋-本地版`)));
const WITH_DATA = !has('--no-data');

if (process.platform !== 'win32') {
  console.error('这个打包脚本只面向 Windows（用到 node.exe / .vbs / taskkill）。');
  process.exit(1);
}

function step(msg) { console.log(`· ${msg}`); }

// 自写递归复制，而不是 fs.cpSync：
//   1) server/node_modules 里可能有指向项目根的软链（reader -> 项目根），cpSync 会跟进去
//      把整个 .git 也拖一遍，并且在只读的 git objects 上直接 EIO；
//   2) node_modules 里的 .git 没有任何运行价值。
function copyDir(src, dest, opts = {}) {
  fs.mkdirSync(dest, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name);
    const d = path.join(dest, e.name);
    if (e.isSymbolicLink()) {
      // 保留链接形状即可，指到项目外的软链在别处没有意义，直接跳过
      try {
        const target = fs.readlinkSync(s);
        if (!path.isAbsolute(target) && !target.startsWith('..')) fs.symlinkSync(target, d);
      } catch {}
      continue;
    }
    if (e.isDirectory()) {
      if (e.name === '.git' || (opts.skipDirs || []).includes(e.name)) continue;
      copyDir(s, d, opts);
    } else if (e.isFile()) {
      fs.copyFileSync(s, d);
    }
  }
}

// ---------------------------------------------------------------- 1. 前置检查
const serverSrc = path.join(ROOT, 'server', 'src');
const serverMods = path.join(ROOT, 'server', 'node_modules');
const dist = path.join(ROOT, 'client', 'dist');
if (!fs.existsSync(serverSrc)) throw new Error(`找不到服务端源码：${serverSrc}`);
if (!fs.existsSync(serverMods)) throw new Error('缺 server/node_modules，先执行 npm i --prefix server');

if (!has('--skip-build') || !fs.existsSync(path.join(dist, 'index.html'))) {
  // 直接调 vite，比 execFileSync('npm') 稳：Windows 上 npm 是个 .cmd，非交互 shell 里常找不到
  const vite = path.join(ROOT, 'client', 'node_modules', 'vite', 'bin', 'vite.js');
  step('构建前端（vite build）');
  execFileSync(process.execPath, [vite, 'build'], { cwd: path.join(ROOT, 'client'), stdio: 'inherit' });
}
if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('构建后仍没有 client/dist/index.html');

// ---------------------------------------------------------------- 2. 清空输出
if (OUT === ROOT || ROOT.startsWith(OUT + path.sep)) {
  throw new Error(`输出目录不能是项目目录或它的上级：${OUT}`);
}
if (fs.existsSync(OUT)) {
  // 只认两种目录：空的，或上一次打过包（有 VERSION.txt）的，避免误删用户自己的文件夹
  const looksLikeOurs = fs.readdirSync(OUT).length === 0 || fs.existsSync(path.join(OUT, 'VERSION.txt'));
  if (!looksLikeOurs) throw new Error(`目标目录已存在且不像本地版产物，换个 --out 或先手动清空：${OUT}`);
  step(`清理旧产物 ${OUT}`);
  fs.rmSync(OUT, { recursive: true, force: true });
}
fs.mkdirSync(path.join(OUT, 'runtime'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'app', 'server'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'app', 'client'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'data'), { recursive: true });

// ---------------------------------------------------------------- 3. 运行时与应用
step(`内置 Node 运行时 ${process.version}（${process.execPath}）`);
fs.copyFileSync(process.execPath, path.join(OUT, 'runtime', 'node.exe'));

step('复制服务端源码与依赖');
copyDir(serverSrc, path.join(OUT, 'app', 'server', 'src'));
fs.copyFileSync(path.join(ROOT, 'server', 'package.json'), path.join(OUT, 'app', 'server', 'package.json'));
copyDir(serverMods, path.join(OUT, 'app', 'server', 'node_modules'));

step('复制前端产物');
copyDir(dist, path.join(OUT, 'app', 'client', 'dist'));

// ---------------------------------------------------------------- 4. 书库
if (WITH_DATA) {
  const require = createRequire(path.join(ROOT, 'server', 'package.json'));
  const Database = require('better-sqlite3');
  const srcDb = path.join(ROOT, 'server', 'data', 'reader.db');
  const destDb = path.join(OUT, 'data', 'reader.db');
  if (fs.existsSync(srcDb)) {
    step('书库做一致性快照（sqlite backup，避免 WAL 只落一半）');
    const db = new Database(srcDb);
    await db.backup(destDb);
    const books = db.prepare('select count(*) c from books').get().c;
    db.close();
    console.log(`  书库 ${books} 本`);
  } else {
    step('没有现成书库，保持空库（首次启动自动建表与默认分类）');
  }
  const uploads = path.join(ROOT, 'server', 'data', 'uploads');
  if (fs.existsSync(uploads)) {
    step('复制原始书籍文件 uploads（PDF 原页渲染依赖它）');
    copyDir(uploads, path.join(OUT, 'data', 'uploads'));
  }
} else {
  step('--no-data：不带书库，首次启动自建空库');
}

// ---------------------------------------------------------------- 5. 启动器与说明
step('写入启动 / 停止脚本与说明');
const writeText = (name, text) => fs.writeFileSync(path.join(OUT, name), text, 'utf8');
const copyFromTemplate = (from, to) => fs.copyFileSync(path.join(TEMPLATE, from), path.join(OUT, to));
// .vbs / .cmd 必须是 CRLF：VBScript 解析器遇到纯 LF 会报「缺少语句」，
// 而这些模板在仓库里可能被 git 归一成 LF，所以复制时统一转换。
const copyAsCrlf = (from, to) => {
  const text = fs.readFileSync(path.join(TEMPLATE, from), 'utf8').replace(/\r?\n/g, '\r\n');
  fs.writeFileSync(path.join(OUT, to), text, 'utf8');
};

copyFromTemplate('launch.js', 'launch.js');
copyFromTemplate('stop.js', 'stop.js');
copyAsCrlf('start.vbs', '启动.vbs');
copyAsCrlf('stop.vbs', '停止.vbs');
copyAsCrlf('start.cmd', '启动-备用.cmd');

// 说明文件加 UTF-8 BOM：老版记事本按 GBK 打开会乱码
const readme = fs.readFileSync(path.join(TEMPLATE, 'README.txt'), 'utf8')
  .replaceAll('{{VERSION}}', VERSION)
  .replaceAll('{{PORT}}', PORT);
writeText('使用说明.txt', '\uFEFF' + readme.replace(/\n/g, '\r\n'));
writeText('VERSION.txt', `${VERSION}\nport=${PORT}\nbuilt=${new Date().toISOString()}\n`);

// ---------------------------------------------------------------- 6. 收尾
let bytes = 0;
(function size(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) size(p);
    else bytes += fs.statSync(p).size;
  }
})(OUT);
console.log(`\n完成：${OUT}`);
console.log(`版本 ${VERSION} · 端口 ${PORT} · ${(bytes / 1024 / 1024).toFixed(0)} MB`);

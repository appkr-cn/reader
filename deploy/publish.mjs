#!/usr/bin/env node
// 一条命令发布：检测改动 → 升版本 → 构建 → 提交并推 GitHub → 构建产物同步服务器
//   npm run release                      默认：patch 升版本，推 GitHub，同步前端到服务器
//   npm run release -- --server          连后端一起同步并重启服务
//   npm run release -- --no-ship         只推 GitHub，不动服务器
//   npm run release -- --no-bump         不升版本（只提交推送）
//   npm run release -- --minor           升 MINOR 版本位
//   npm run release -- --major           升 MAJOR 版本位
//   npm run release -- --dry-run         只打印将执行的动作
//   npm run release -- --message "改了首页两列"   写进 CHANGELOG 与提交信息

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);

function flag(name) {
  return args.indexOf(`--${name}`) >= 0;
}
function value(name, fallback = '') {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
}

const DRY = flag('dry-run');
const NO_BUMP = flag('no-bump');
const NO_SHIP = flag('no-ship');
const WITH_SERVER = flag('server');
const BUMP = flag('major') ? 'major' : flag('minor') ? 'minor' : 'patch';
const MESSAGE = value('message', '日常更新');
const NOTES = value('notes', MESSAGE);

function die(msg) {
  console.error(`\n✘ ${msg}\n`);
  process.exit(1);
}

function git(argv, opts = {}) {
  const r = spawnSync('git', argv, { cwd: ROOT, encoding: 'utf8', ...opts });
  if (r.error) die(`git 无法执行：${r.error.message}`);
  if (r.status !== 0) die(`git ${argv.join(' ')} 失败\n${r.stderr || r.stdout}`);
  return (r.stdout || '').trim();
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

console.log('==> 检查工作区');
const dirty = git(['status', '--porcelain']);
if (!dirty) {
  console.log('    没有待提交的改动');
}
if (dirty) {
  const lines = dirty.split('\n');
  console.log(`    ${lines.length} 个文件有改动：`);
  for (const l of lines.slice(0, 12)) console.log(`      ${l}`);
  if (lines.length > 12) console.log(`      … 还有 ${lines.length - 12} 个`);
}

let version = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const hadChanges = Boolean(dirty) || NO_BUMP;

function bumpVersion(v, kind) {
  const [maj, min, patch] = v.split('.').map(Number);
  if (kind === 'major') return `${maj + 1}.0.0`;
  if (kind === 'minor') return `${maj}.${min + 1}.0`;
  return `${maj}.${min}.${patch + 1}`;
}

if (!NO_BUMP && !DRY) {
  version = bumpVersion(version, BUMP);
  console.log(`==> 升版本 ${version}（${BUMP}）`);
  for (const p of ['package.json', 'client/package.json', 'server/package.json']) {
    const full = path.join(ROOT, p);
    const txt = fs.readFileSync(full, 'utf8');
    fs.writeFileSync(full, txt.replace(/"version": "[^"]+"/, `"version": "${version}"`));
  }
  const cl = path.join(ROOT, 'CHANGELOG.md');
  const text = fs.readFileSync(cl, 'utf8');
  const entry = `## v${version} — ${today()}\n\n### 调整\n\n- ${NOTES}\n`;
  // 冻结顶部「未发布」段：把新条目插到标题之后、未发布段之前
  const unfilled = /^## \[未发布\][^\n]*\n/m;
  if (unfilled.test(text)) {
    fs.writeFileSync(cl, text.replace(unfilled, `${unfilled.source}\n${entry}`));
  } else {
    fs.writeFileSync(cl, text.replace(/^(# 变更记录\n\n)/, `$1${entry}\n`));
  }
}
if (!NO_BUMP && DRY) {
  version = bumpVersion(version, BUMP);
  console.log(`==> [dry-run] 将升版本到 ${version}（${BUMP}）`);
}

console.log('==> 构建前端');
if (DRY) {
  console.log('    [dry-run] npm run build');
} else {
  const npmCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  const r = fs.existsSync(npmCli)
    ? spawnSync(process.execPath, [npmCli, 'run', 'build'], { cwd: ROOT, stdio: 'inherit' })
    : spawnSync('npm.cmd', ['run', 'build'], { cwd: ROOT, stdio: 'inherit', shell: true });
  if (r.status !== 0) die('构建失败，版本已升但未提交，可手动回退');
}

const tagName = `v${version}`;
if (!NO_BUMP || dirty) {
  console.log('==> 提交并推送 GitHub');
  if (DRY) {
    console.log(`    [dry-run] git add -A && git commit -m "release: ${tagName}" && git tag -a ${tagName} && git push`);
  } else {
    if (dirty) {
      git(['add', '-A']);
      git(['commit', '-m', `release: ${tagName}`, '-m', NOTES]);
    }
    git(['tag', '-a', tagName, '-m', `${tagName} ${MESSAGE}`]);
    git(['push', 'origin', 'HEAD', '--follow-tags']);
    console.log(`    ${git(['log', '--oneline', '-1'])}`);
  }
} else {
  console.log('==> 没有改动，跳过提交与打标签');
}

if (NO_SHIP) {
  console.log('\n✔ 已推 GitHub（未同步服务器）');
  process.exit(0);
}

console.log('==> 同步服务器');
const syncArgs = [path.join(ROOT, 'deploy', 'sync.mjs')];
if (WITH_SERVER) syncArgs.push('--server', '--restart');
if (DRY) syncArgs.push('--dry-run');
const s = spawnSync(process.execPath, syncArgs, { cwd: ROOT, stdio: 'inherit' });
if (s.status !== 0) die('服务器同步失败，GitHub 已推送；看上面的输出定位');

console.log(`\n✔ ${tagName} 已发布（GitHub + 服务器）`);

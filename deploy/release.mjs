#!/usr/bin/env node
// 一条命令发布：门禁 → tag 查重 → 构建 → 升版本 → 提交并推 GitHub → 构建产物同步服务器
//   npm run release                          默认：patch 升版本，推 GitHub，同步前端到服务器
//   npm run release -- --major / --minor     升 major / minor 版本位
//   npm run release -- --server               连后端一起同步并重启服务
//   npm run release -- --no-ship              只推 GitHub，不动服务器
//   npm run release -- --no-bump              不升版本（只提交推送）
//   npm run release -- --dry-run              只打印将执行的动作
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

function bumpVersion(v, kind) {
  const [maj, min, patch] = v.split('.').map(Number);
  if (kind === 'major') return `${maj + 1}.0.0`;
  if (kind === 'minor') return `${maj}.${min + 1}.0`;
  return `${maj}.${min}.${patch + 1}`;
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

const oldVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
let version = NO_BUMP ? oldVersion : bumpVersion(oldVersion, BUMP);
const tagName = `v${version}`;

// tag 查重：版本号已发布过则中止，避免重复打 tag（此时还没写版本号 / CHANGELOG）
if (!NO_BUMP && !DRY) {
  const exists = spawnSync('git', ['rev-parse', '-q', '--verify', `refs/tags/${tagName}`], { cwd: ROOT });
  if (exists.status === 0) die(`tag ${tagName} 已存在，请勿重复发版；需要变更请用更高版本位`);
}

// 同日发版门禁：今天已打过 tag 时，日常小改走 npm run ship（只推产物、不打 tag）
// 目的：避免一天堆多个 patch tag，让 tag 回归“里程碑”语义；确需当天二次发版加 --force
if (!NO_BUMP && !DRY && !flag('force')) {
  const last = spawnSync('git', ['describe', '--tags', '--abbrev=0'], { cwd: ROOT, encoding: 'utf8' });
  if (last.status === 0 && last.stdout.trim()) {
    const lastTag = last.stdout.trim();
    const when = spawnSync('git', ['log', '-1', '--format=%cs', lastTag], { cwd: ROOT, encoding: 'utf8' });
    if (when.status === 0 && when.stdout.trim() === today()) {
      die(`今天已发过 ${lastTag}；日常小改请用 npm run ship（只推产物、不打 tag），确需当天再发版加 --force`);
    }
  }
}

console.log('==> 构建前端');
if (DRY) {
  console.log('    [dry-run] npm run build');
} else {
  const npmCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  const r = fs.existsSync(npmCli)
    ? spawnSync(process.execPath, [npmCli, 'run', 'build'], { cwd: ROOT, stdio: 'inherit' })
    : spawnSync('npm.cmd', ['run', 'build'], { cwd: ROOT, stdio: 'inherit', shell: true });
  // 构建失败直接中止：版本号与 CHANGELOG 尚未落盘，工作区保持干净，不留半脏状态
  if (r.status !== 0) die('构建失败，已中止；未写版本号与 CHANGELOG，工作区保持干净');
}

// 构建通过后才升版本号、写 CHANGELOG
if (!NO_BUMP && !DRY) {
  console.log(`==> 升版本 ${version}（${BUMP}）`);
  for (const p of ['package.json', 'client/package.json', 'server/package.json']) {
    const full = path.join(ROOT, p);
    if (!fs.existsSync(full)) continue;
    const txt = fs.readFileSync(full, 'utf8');
    fs.writeFileSync(full, txt.replace(/"version": "[^"]+"/, `"version": "${version}"`));
  }

  const cl = path.join(ROOT, 'CHANGELOG.md');
  if (fs.existsSync(cl)) {
    const text = fs.readFileSync(cl, 'utf8');
    const entryBody = `### 调整\n- ${NOTES}`;
    // 冻结顶部「未发布」段为新版本节，并在顶部新开空的未发布段
    const headerMatch = text.match(/^([\s\S]*?)(?=## \[未发布\])/);
    if (headerMatch) {
      const header = headerMatch[1];
      const rest = text.slice(header.length);
      const m = rest.match(/## \[未发布\]\n([\s\S]*?)(?=\n## |$)/);
      const body = m ? m[1].trim() : '';
      const entry = `## v${version} — ${today()}\n\n${body || entryBody}\n`;
      const after = m ? rest.slice(m[0].length) : '';
      fs.writeFileSync(cl, `${header}## [未发布]\n\n${entry}${after}`);
    } else {
      const entry = `## v${version} — ${today()}\n\n${entryBody}\n`;
      fs.writeFileSync(cl, text.replace(/^(# 变更记录\n\n)/, `$1${entry}\n`));
    }
  }
}
if (!NO_BUMP && DRY) {
  console.log(`==> [dry-run] 将升版本到 ${version}（${BUMP}）`);
}

if (!NO_BUMP || dirty) {
  console.log('==> 提交并推送 GitHub');
  if (DRY) {
    console.log(`    [dry-run] git add -A && git commit -m "release: ${tagName}" && git tag -a ${tagName} && git push origin HEAD --follow-tags`);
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
const syncArgs = [path.join(ROOT, 'deploy', 'ship.mjs')];
if (WITH_SERVER) syncArgs.push('--server', '--restart');
if (DRY) syncArgs.push('--dry-run');
const s = spawnSync(process.execPath, syncArgs, { cwd: ROOT, stdio: 'inherit' });
if (s.status !== 0) die('服务器同步失败，GitHub 已推送；看上面的输出定位');

console.log(`\n✔ ${tagName} 已发布（GitHub + 服务器）`);

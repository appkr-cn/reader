#!/usr/bin/env node
// 快照交付：构建 → 要点记入 CHANGELOG 未发布段 → 提交并打当前版本 tag 推 GitHub → 产物同步服务器
// 不升版本、不开版本节；条目暂存到「未发布」，由 release 发版时统一冻结
//   npm run push                          构建 + 提交打 tag 推库 + 同步前端到服务器
//   npm run push -- --server               连后端一起同步并重启服务
//   npm run push -- --no-ship              只推 GitHub，不动服务器
//   npm run push -- --dry-run              只打印将执行的动作
//   npm run push -- --message "要点"       写进提交信息与 tag 备注
//   npm run push -- --category 调整        未发布段分类：新增 / 调整 / 修复 / 移除（默认调整）

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);

function flag(name) {
  return args.includes(`--${name}`);
}
function value(name, fallback = '') {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
}

const DRY = flag('dry-run');
const NO_SHIP = flag('no-ship');
const WITH_SERVER = flag('server');
const MESSAGE = value('message', '日常更新');
const NOTES = value('notes', MESSAGE);
const CATS = ['新增', '调整', '修复', '移除'];
const CATEGORY = CATS.includes(value('category')) ? value('category') : '调整';

const CL = path.join(ROOT, 'CHANGELOG.md');

// 把条目追加到 CHANGELOG 顶部「未发布」段对应分类小节；段或小节不存在则创建，重复条目跳过
function appendUnreleased(cat, note) {
  if (!fs.existsSync(CL)) return false;
  const lines = fs.readFileSync(CL, 'utf8').split('\n');
  let urIdx = lines.findIndex((l) => l.trim() === '## 未发布');
  if (urIdx < 0) {
    const head = lines.findIndex((l) => l.startsWith('# 变更记录'));
    lines.splice(head + 1, 0, '', '## 未发布');
    urIdx = head + 2;
  }
  const nextIdx = lines.findIndex((l, i) => i > urIdx && /^## /.test(l));
  const end = nextIdx < 0 ? lines.length : nextIdx;

  if (lines.slice(urIdx, end).join('\n').includes(`- ${note}`)) return false;

  let catIdx = lines.findIndex((l, i) => i > urIdx && i < end && l.trim() === `### ${cat}`);
  if (catIdx < 0) {
    lines.splice(end, 0, `### ${cat}`, '', `- ${note}`, '');
  } else {
    let catEnd = lines.findIndex((l, i) => i > catIdx && i < end && /^### /.test(l));
    if (catEnd < 0) catEnd = end;
    lines.splice(catEnd, 0, `- ${note}`);
  }
  fs.writeFileSync(CL, lines.join('\n'));
  return true;
}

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

console.log('==> 检查工作区');
const dirty = git(['status', '--porcelain']);
if (!dirty) {
  console.log('    没有待提交的改动');
} else {
  const lines = dirty.split('\n');
  console.log(`    ${lines.length} 个文件有改动：`);
  for (const l of lines.slice(0, 12)) console.log(`      ${l}`);
  if (lines.length > 12) console.log(`      … 还有 ${lines.length - 12} 个`);
}

const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const tagName = `v${version}`;

console.log('==> 构建前端');
if (DRY) {
  console.log('    [dry-run] npm run build');
} else {
  const npmCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  const r = fs.existsSync(npmCli)
    ? spawnSync(process.execPath, [npmCli, 'run', 'build'], { cwd: ROOT, stdio: 'inherit' })
    : spawnSync('npm.cmd', ['run', 'build'], { cwd: ROOT, stdio: 'inherit', shell: true });
  if (r.status !== 0) die('构建失败，已中止');
}

if (dirty) {
  console.log('==> 提交并推送 GitHub');
  if (DRY) {
    console.log(`    [dry-run] 记入未发布段（${CATEGORY}）：${NOTES}`);
    console.log(`    [dry-run] git add -A && git commit -m "chore: ${MESSAGE}" && git tag -a ${tagName} && git push origin HEAD --follow-tags`);
  } else {
    if (appendUnreleased(CATEGORY, NOTES)) {
      console.log(`    要点已记入 CHANGELOG 未发布段（${CATEGORY}）`);
    }
    git(['add', '-A']);
    git(['commit', '-m', `chore: ${MESSAGE}`, '-m', NOTES]);
    const exists = spawnSync('git', ['rev-parse', '-q', '--verify', `refs/tags/${tagName}`], { cwd: ROOT });
    if (exists.status === 0) {
      console.log(`    tag ${tagName} 已存在，跳过打标签`);
    } else {
      git(['tag', '-a', tagName, '-m', `${tagName} ${MESSAGE}`]);
    }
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

console.log(`\n✔ ${tagName} 已交付（GitHub + 服务器）`);

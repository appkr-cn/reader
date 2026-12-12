#!/usr/bin/env node
// 一条命令发布：门禁 → tag 查重 → 构建 → 升版本 → 提交并推 GitHub → 产物同步服务器
//   npm run release                          自动判定版本位（patch / minor），推 GitHub，同步前端
//   npm run release -- --major / --minor     显式指定 major / minor（覆盖自动判定）
//   npm run release -- --bump patch|minor|major  显式指定版本位（最高优先）
//   npm run release -- --no-auto              关闭自动判定，默认 patch
//   npm run release -- --server               连后端一起同步并重启服务
//   npm run release -- --no-ship              只推 GitHub，不动服务器
//   npm run release -- --no-bump              不升版本（只提交推送）
//   npm run release -- --dry-run              只打印将执行的动作
//   npm run release -- --message "要点"       写进提交信息与 CHANGELOG 备注
// 说明：自动判定只授予 patch / minor；检测到破坏性变更（BREAKING CHANGE / 前缀 !）会中止，需人工 --major。

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const CATS = ['新增', '调整', '修复', '移除'];

// 把「未发布」段累积的条目冻结进新版本节，并入本次 --notes 后清空暂存段
function freezeChangelog(version, note) {
  const cl = path.join(ROOT, 'CHANGELOG.md');
  if (!fs.existsSync(cl)) return;
  let lines = fs.readFileSync(cl, 'utf8').split('\n');
  const collected = Object.fromEntries(CATS.map((c) => [c, []]));
  const urIdx = lines.findIndex((l) => l.trim() === '## 未发布');
  if (urIdx >= 0) {
    const nextIdx = lines.findIndex((l, i) => i > urIdx && /^## /.test(l));
    const end = nextIdx < 0 ? lines.length : nextIdx;
    let cur = '';
    for (let i = urIdx + 1; i < end; i++) {
      const head = lines[i].trim().match(/^### (.+)$/);
      if (head) {
        cur = CATS.includes(head[1]) ? head[1] : '';
        continue;
      }
      const item = lines[i].trim().match(/^- (.+)$/);
      if (item && cur) collected[cur].push(item[1]);
    }
    lines.splice(urIdx, end - urIdx);
  }
  if (note && !collected['调整'].includes(note)) collected['调整'].push(note);

  const sections = CATS.filter((c) => collected[c].length)
    .map((c) => `### ${c}\n\n${collected[c].map((x) => `- ${x}`).join('\n')}`)
    .join('\n\n');
  const entry = `## v${version} — ${today()}\n\n${sections}\n`;
  const text = lines.join('\n');
  fs.writeFileSync(cl, text.replace(/^(# 变更记录\n\n)/, `$1${entry}\n`));
}

function flag(name) {
  return args.includes(`--${name}`);
}
function value(name, fallback = '') {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
}

const DRY = flag('dry-run');
const NO_BUMP = flag('no-bump');
const NO_SHIP = flag('no-ship');
const WITH_SERVER = flag('server');
const MESSAGE = value('message', '日常更新');
const NOTES = value('notes', MESSAGE);

function die(msg) {
  console.error(`\n✘ ${msg}\n`);
  process.exit(1);
}

// 版本位优先级：--bump > --major/--minor > 自动判定 > 兜底 patch；--no-auto 关闭自动判定
let BUMP = 'patch';
let bumpReasons = [];
if (NO_BUMP) {
  BUMP = 'patch';
} else if (['patch', 'minor', 'major'].includes(value('bump'))) {
  BUMP = value('bump');
} else if (flag('major')) {
  BUMP = 'major';
} else if (flag('minor')) {
  BUMP = 'minor';
} else if (!flag('no-auto')) {
  const inf = inferBump(collectSignals());
  if (inf.breaking.length) {
    die(`检测到破坏性变更信号：\n  - ${inf.breaking.join('\n  - ')}\n自动判定不授予 major；确认破坏性变更后重跑：npm run release -- --major`);
  }
  BUMP = inf.level === 1 ? 'minor' : 'patch';
  bumpReasons = inf.reasons;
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

// 采集自动判定信号：领先远端的提交前缀、未发布段分类、改动路径
function collectSignals() {
  const signals = { commits: [], changelogCats: [], paths: [] };
  const ahead = spawnSync('git', ['log', 'origin/main..HEAD', '--pretty=format:%s'], { cwd: ROOT, encoding: 'utf8' });
  const logSrc = ahead.status === 0 && ahead.stdout.trim()
    ? ahead.stdout
    : (spawnSync('git', ['log', '-10', '--pretty=format:%s'], { cwd: ROOT, encoding: 'utf8' }).stdout || '');
  signals.commits = logSrc.trim().split('\n').filter(Boolean);

  const diff = spawnSync('git', ['diff', '--name-only', 'origin/main..HEAD'], { cwd: ROOT, encoding: 'utf8' });
  const pathSrc = diff.status === 0 ? diff.stdout : '';
  const st = spawnSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' });
  const working = (st.stdout || '').split('\n').map((l) => l.slice(3)).filter(Boolean);
  signals.paths = [...pathSrc.trim().split('\n'), ...working].filter(Boolean);

  const cl = path.join(ROOT, 'CHANGELOG.md');
  if (fs.existsSync(cl)) {
    const lines = fs.readFileSync(cl, 'utf8').split('\n');
    const urIdx = lines.findIndex((l) => l.trim() === '## 未发布');
    if (urIdx >= 0) {
      const nextIdx = lines.findIndex((l, i) => i > urIdx && /^## /.test(l));
      const end = nextIdx < 0 ? lines.length : nextIdx;
      let cur = '';
      for (let i = urIdx + 1; i < end; i++) {
        const head = lines[i].trim().match(/^### (.+)$/);
        if (head) { cur = head[1]; continue; }
        if (lines[i].trim().startsWith('- ') && cur && !signals.changelogCats.includes(cur)) {
          signals.changelogCats.push(cur);
        }
      }
    }
  }
  return signals;
}

// 按信号归位：level 0=patch、1=minor；破坏性信号单独列出，不自动授予 major
function inferBump(signals) {
  let level = 0;
  const reasons = [];
  const breaking = [];
  const PREFIX_LEVEL = { feat: 1, fix: 0, refactor: 0, style: 0, chore: 0, docs: 0, test: 0 };

  for (const msg of signals.commits) {
    const head = msg.match(/^(\w+)(!?)?:/);
    const type = head ? head[1] : '';
    const brief = msg.replace(/^\w+(!)?:\s*/, '');
    if (/BREAKING CHANGE/.test(msg) || (head && head[2] === '!')) breaking.push(msg);
    if (PREFIX_LEVEL[type] !== undefined) {
      if (PREFIX_LEVEL[type] === 1) { level = 1; reasons.push(`feat 新功能：${brief}`); }
      else reasons.push(`${type}：${brief}`);
    }
  }
  for (const cat of signals.changelogCats) {
    if (cat === '新增') { level = 1; reasons.push('未发布段含「新增」'); }
    else if (cat === '移除') { level = 1; reasons.push('未发布段含「移除」'); }
    else if (cat === '修复') reasons.push('未发布段含「修复」');
    else reasons.push('未发布段含「调整」');
  }
  const serverApi = signals.paths.filter((p) => /^server\/src/.test(p));
  if (serverApi.length) reasons.push(`后端接口改动 ${serverApi.length} 个文件`);

  return { level, reasons, breaking };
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

if (!NO_BUMP && bumpReasons.length) {
  console.log('==> 自动判定版本位');
  console.log(`    判定：${BUMP}（${BUMP === 'minor' ? '新功能 / 移除，向后兼容' : '兼容小修'}）`);
  for (const r of bumpReasons) console.log(`      · ${r}`);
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

  freezeChangelog(version, NOTES);
}
if (!NO_BUMP && DRY) {
  console.log(`==> [dry-run] 将升版本到 ${version}（${BUMP}）`);
}

if (!NO_BUMP || dirty) {
  console.log('==> 提交并推送 GitHub');
  if (DRY) {
    console.log(`    [dry-run] git add -A && git commit -m "release: ${tagName}" && git tag -a ${tagName} && git push origin HEAD --follow-tags`);
  } else {
    // 升版本后版本号 / CHANGELOG 已落盘，必须纳入提交；仅 --no-bump 且工作区干净时才跳过
    if (dirty || !NO_BUMP) {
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

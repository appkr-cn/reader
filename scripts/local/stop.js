// 书斋 · 本地版停止器（打包进桌面版）
// 先按 pid 文件杀进程树，再按监听端口兜底；静默执行，失败不抛错。
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const DATA = path.join(ROOT, 'data');
const PID_FILE = path.join(DATA, 'server.pid');
const PORT = Number(process.env.READER_LOCAL_PORT || 4100);

function kill(pid) {
  try {
    execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

let stopped = false;

if (fs.existsSync(PID_FILE)) {
  const pid = Number(fs.readFileSync(PID_FILE, 'utf8').trim());
  if (pid > 0 && kill(pid)) stopped = true;
  try { fs.unlinkSync(PID_FILE); } catch {}
}

// 兜底：pid 失效（重启过机器、或进程被手动关掉）时按端口找
try {
  const out = execFileSync('netstat', ['-ano'], { encoding: 'utf8' });
  const line = out.split(/\r?\n/).find((l) => l.includes(`:${PORT} `) && l.includes('LISTENING'));
  if (line) {
    const pid = Number(line.trim().split(/\s+/).pop());
    if (pid > 0 && kill(pid)) stopped = true;
  }
} catch {}

if (stopped) {
  try { fs.appendFileSync(path.join(DATA, 'server.log'), `[${new Date().toISOString()}] 已停止\n`); } catch {}
}

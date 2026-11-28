// 书斋 · 本地版启动器（打包进桌面版，不参与应用本体）
// 设好数据目录与端口 → 拉起内置 node 跑服务 → 健康检查通过后打开浏览器。
// 只依赖本目录内的 runtime/node.exe，不需要系统装 Node，也不联网。
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const NODE = path.join(ROOT, 'runtime', 'node.exe');
const ENTRY = path.join(ROOT, 'app', 'server', 'src', 'index.js');
const DATA = path.join(ROOT, 'data');
const PORT = Number(process.env.READER_LOCAL_PORT || 4100);
const URL = `http://127.0.0.1:${PORT}/`;
const PID_FILE = path.join(DATA, 'server.pid');
const LOG_FILE = path.join(DATA, 'server.log');

fs.mkdirSync(DATA, { recursive: true });

function log(msg) {
  try { fs.appendFileSync(LOG_FILE, `[${new Date().toISOString()}] ${msg}\n`); } catch {}
}

function ping() {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port: PORT, path: '/api/status', timeout: 1200 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}

function openBrowser() {
  // 交给系统默认浏览器，不锁定具体产品
  spawn('cmd.exe', ['/c', 'start', '', URL], { windowsHide: true, detached: true, stdio: 'ignore' }).unref();
}

(async () => {
  // 已经在跑就不重复起进程，只把页面唤起来
  if (await ping()) {
    log(`已在运行，打开 ${URL}`);
    openBrowser();
    return;
  }

  const out = fs.openSync(LOG_FILE, 'a');
  const child = spawn(NODE, [ENTRY], {
    cwd: path.join(ROOT, 'app', 'server'),
    env: {
      ...process.env,
      PORT: String(PORT),
      // db.js 认 READER_DB_PATH；books.js（上传 / 缓存）认 READER_DATA_DIR —— 两个都要给
      READER_DB_PATH: path.join(DATA, 'reader.db'),
      READER_DATA_DIR: DATA,
      NODE_ENV: 'production',
    },
    stdio: ['ignore', out, out],
    windowsHide: true,
    detached: true,
  });
  child.unref();
  fs.writeFileSync(PID_FILE, String(child.pid));
  log(`启动服务 pid=${child.pid} port=${PORT}`);

  // 最多等 40 秒：首次打开旧库要做一次完整性检查
  for (let i = 0; i < 80; i++) {
    if (await ping()) {
      log('健康检查通过，打开浏览器');
      openBrowser();
      return;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  log('启动超时');
  fs.appendFileSync(path.join(DATA, 'startup-error.txt'),
    `服务在 40 秒内没有响应 ${URL}\n请查看 data/server.log\n`);
})();

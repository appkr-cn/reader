/**
 * 前端端口预检：期望端口被占用时，顺延到下一个空闲端口，
 * 并把最终端口通过环境变量 READER_WEB_PORT 传给后续的 vite 进程。
 * 用法：node scripts/check-web-port.mjs -- <vite 命令>
 */
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
// 预检脚本位于 client/../scripts/，vite 入口在 client/node_modules/vite/bin/vite.js
const viteBin = path.join(here, '..', 'client', 'node_modules', 'vite', 'bin', 'vite.js');
// 后端把实际监听端口写在这里，前端代理据此拼目标
const portFile = path.join(here, '..', 'server', 'data', '.dev-port');
const FALLBACK_WEB_PORT = 5104;
const FALLBACK_API_PORT = 3104;

function probe(port) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok) => { if (!settled) { settled = true; resolve(ok); } };
    const tryHost = (host) => {
      const srv = net.createServer();
      srv.once('error', () => { srv.close(); done(false); });
      srv.once('listening', () => srv.close(() => done(true)));
      srv.listen(port, host);
    };
    tryHost('127.0.0.1');
    setTimeout(() => tryHost('0.0.0.0'), 60);
  });
}

async function findFreePort(expected) {
  for (let port = expected; port < expected + 50; port += 1) {
    if (await probe(port)) return { port, shifted: port !== expected };
  }
  throw new Error(`前端端口 ${expected} 起连续 50 个均被占用`);
}

async function main() {
  const sep = process.argv.indexOf('--');
  if (sep === -1) throw new Error('用法：node scripts/check-web-port.mjs -- <vite 命令>');
  const argv = process.argv.slice(sep + 1);
  if (!argv.length) throw new Error('缺少要启动的 vite 命令');

  const fromEnv = Number(process.env.READER_WEB_PORT);
  const expected = Number.isInteger(fromEnv) && fromEnv > 0 ? fromEnv : FALLBACK_WEB_PORT;
  const { port, shifted } = await findFreePort(expected);
  if (shifted) console.warn(`[port] 前端端口 ${expected} 被占用，已顺延到空闲端口 ${port}`);

  // 首段为 vite 子命令（dev 省略、preview 显式），其余为参数
  const subcmd = argv[0] && !argv[0].startsWith('--') ? argv[0] : null;
  const rest = subcmd ? argv.slice(1) : argv;

  // 去掉命令行里可能写死的 --port，统一由环境变量注入
  const filtered = [];
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--port') { i += 1; continue; }
    if (rest[i].startsWith('--port=')) continue;
    filtered.push(rest[i]);
  }

  const viteArgs = subcmd ? [subcmd, ...filtered] : filtered;

  // 读取后端实际端口（顺延过后的值），拼代理目标；读不到则用缺省后端端口
  let apiPort = FALLBACK_API_PORT;
  try {
    const raw = fs.readFileSync(portFile, 'utf8').trim();
    const n = Number(raw);
    if (Number.isInteger(n) && n > 0) apiPort = n;
  } catch { /* 后端尚未写出，走缺省 */ }
  const apiTarget = process.env.READER_API_TARGET || `http://127.0.0.1:${apiPort}`;
  console.warn(`[port] 前端代理目标 -> ${apiTarget}（前端端口 ${port}）`);

  const child = spawn(process.execPath, [viteBin, ...viteArgs], {
    stdio: 'inherit',
    env: { ...process.env, READER_WEB_PORT: String(port), READER_API_TARGET: apiTarget },
  });
  child.on('exit', (code) => process.exit(code ?? 0));
}

main().catch((err) => {
  console.error('[port] 前端端口分配失败：', err.message);
  process.exit(1);
});

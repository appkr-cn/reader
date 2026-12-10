/**
 * 端口分配：缺省 reader 后端 3104、前端 5104。
 * 启动前先探测目标端口是否可用；被占用则自动顺延到下一个空闲端口。
 * 也接受环境变量显式指定：
 *   PORT / READER_API_PORT   后端端口（缺省 3104）
 *   READER_WEB_PORT          前端端口（缺省 5104）
 */
const net = require('net');

const FALLBACK_API_PORT = 3104;
const FALLBACK_WEB_PORT = 5104;

/** 探测单个端口是否可监听：同时试 127.0.0.1 与 0.0.0.0，任一被占即视为占用。 */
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

/**
 * 从期望端口起顺延找空闲端口；最多向后试探 50 个。
 * @returns {Promise<{port:number, shifted:boolean}>}
 */
async function findFreePort(expected) {
  for (let port = expected; port < expected + 50; port += 1) {
    if (await probe(port)) return { port, shifted: port !== expected };
  }
  throw new Error(`端口 ${expected} 起连续 50 个均被占用，找不到空闲端口`);
}

/** 解析后端端口：优先环境变量，否则用缺省值。 */
function expectedApiPort() {
  const fromEnv = Number(process.env.PORT || process.env.READER_API_PORT);
  return Number.isInteger(fromEnv) && fromEnv > 0 ? fromEnv : FALLBACK_API_PORT;
}

/** 解析前端端口：优先环境变量，否则用缺省值。 */
function expectedWebPort() {
  const fromEnv = Number(process.env.READER_WEB_PORT);
  return Number.isInteger(fromEnv) && fromEnv > 0 ? fromEnv : FALLBACK_WEB_PORT;
}

module.exports = { findFreePort, expectedApiPort, expectedWebPort, FALLBACK_API_PORT, FALLBACK_WEB_PORT };

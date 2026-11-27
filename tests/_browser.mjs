import fs from 'node:fs';
import { chromium } from 'playwright-core';

/**
 * 统一的浏览器启动器（回归脚本共用）。
 *
 * 优先使用环境变量 `READER_BROWSER` 指向的可执行文件，否则按平台探测本机
 * Chrome / Edge，最后回退到 Playwright 的 channel 探测。
 * 项目只依赖 `playwright-core`（不含内置浏览器），所以必须用系统已有的浏览器。
 */
const CANDIDATES = [
  process.env.READER_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/microsoft-edge',
].filter(Boolean);

export function browserPath() {
  for (const p of CANDIDATES) {
    try {
      if (fs.existsSync(p)) return p;
    } catch (_) {
      /* 路径不可读时继续尝试下一个 */
    }
  }
  return null;
}

export async function launch(options = {}) {
  const executablePath = browserPath();
  if (executablePath) return chromium.launch({ headless: true, ...options, executablePath });
  for (const channel of ['msedge', 'chrome']) {
    try {
      return await chromium.launch({ headless: true, channel, ...options });
    } catch (_) {
      /* 换下一个 channel */
    }
  }
  throw new Error(
    '未找到可用的 Chromium 内核浏览器：请安装 Chrome / Edge，'
    + '或设置 READER_BROWSER 指向浏览器可执行文件。',
  );
}

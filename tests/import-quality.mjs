import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BASE = process.env.READER_TEST_BASE || 'http://127.0.0.1:5173';
const API = process.env.READER_TEST_API || 'http://127.0.0.1:3001/api';
const fixtureDir = path.join(process.cwd(), 'tests', 'fixtures');
fs.mkdirSync(fixtureDir, { recursive: true });

const scanPdf = 'D:/下载/抖音收藏/中国历代诗词 330 首.pdf';
const cnTxt = path.join(fixtureDir, '中文书名_质量测试.txt');
fs.writeFileSync(cnTxt, '第一章 中文文件名测试\n这是用于验证文件名编码修复的正文内容，包含足够的中文字符。\n\n第二章 结束\n结束章节正文，确保质量校验通过。\n');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
};

async function main() {
  // 后端状态
  const before = await (await fetch(`${API}/books`)).json();
  for (const b of before) await fetch(`${API}/books/${b.id}`, { method: 'DELETE' });

  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });

  // 1) 扫描版 PDF 应被拒绝，且前端显示具体原因
  let dialogMsg = '';
  page.once('dialog', async d => { dialogMsg = d.message(); await d.accept(); });
  await page.locator('.import-chip input[type=file]').setInputFiles(scanPdf);
  await page.waitForFunction(() => window.__dlgHandled !== false, null, { timeout: 1000 }).catch(() => {});
  await page.waitForTimeout(1500);
  check('扫描版 PDF 被拒绝并给出原因',
    dialogMsg.includes('没有可提取') || dialogMsg.includes('扫描'), dialogMsg);

  const afterReject = await (await fetch(`${API}/books`)).json();
  check('拒绝后未污染书库', afterReject.length === 0, JSON.stringify(afterReject.length));

  // 2) 中文文件名 TXT 正常导入且名称正确
  await page.locator('.import-chip input[type=file]').setInputFiles(cnTxt);
  await page.waitForFunction(() => document.querySelector('.book-chip')?.textContent.includes('中文书名'),
    null, { timeout: 10000 });
  check('中文文件名正确显示', (await page.locator('.book-chip').textContent()).includes('中文书名_质量测试'));

  const books = await (await fetch(`${API}/books`)).json();
  check('后端文件名无乱码', books[0].fileName === '中文书名_质量测试.txt', books[0].fileName);
  check('摘要为正文摘录而非数字',
    books[0].summary.includes('正文') && !/^[\d\s.,·]+$/.test(books[0].summary), books[0].summary.slice(0, 80));
  check('摘要无目录标签', !/【|】/.test(books[0].summary), books[0].summary.slice(0, 80));

  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });

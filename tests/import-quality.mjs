import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
// 本脚本会清空书库，强制要求显式指定隔离测试环境，禁止默认指向生产
if (!process.env.READER_TEST_BASE || !process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_BASE 与 READER_TEST_API 指向隔离测试环境');
}
const BASE = process.env.READER_TEST_BASE;
const API = process.env.READER_TEST_API;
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

  // 1) 扫描版 PDF 归入图片型，原样分页导入（不再拒绝）
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle', timeout: 30000 }),
    page.locator('.home-import input[type=file]').setInputFiles(scanPdf),
  ]);
  await page.waitForFunction(() => document.querySelector('.book-chip')?.textContent.includes('中国历代诗词'),
    null, { timeout: 15000 });
  const scanBooks = await (await fetch(`${API}/books`)).json();
  check('扫描版 PDF 原样导入', scanBooks.length === 1 && scanBooks[0].sourceType === 'pdf-image',
    JSON.stringify(scanBooks.map(b => b.sourceType)));
  check('扫描版 PDF 记录源页数', scanBooks[0].pageCount > 0, String(scanBooks[0].pageCount));
  check('扫描版 PDF 有页段目录', Array.isArray(scanBooks[0].toc) && scanBooks[0].toc.length > 0,
    JSON.stringify(scanBooks[0].toc?.length));

  // 2) 中文文件名 TXT 正常导入且名称正确（有书时走顶部导入键）
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle', timeout: 20000 }),
    page.locator('.import-chip input[type=file]').setInputFiles(cnTxt),
  ]);
  await page.waitForFunction(() => document.querySelector('.book-chip')?.textContent.includes('中文书名'),
    null, { timeout: 10000 });
  const chipTexts = await page.locator('.book-chip').allTextContents();
  check('中文文件名正确显示', chipTexts.some(t => t.includes('中文书名_质量测试')), chipTexts.join(' | '));

  const books = await (await fetch(`${API}/books`)).json();
  const txtBook = books.find(b => b.fileName === '中文书名_质量测试.txt');
  check('后端文件名无乱码', !!txtBook, books.map(b => b.fileName).join(' | '));
  check('摘要为正文摘录而非数字',
    txtBook?.summary.includes('正文') && !/^[\d\s.,·]+$/.test(txtBook.summary), txtBook?.summary.slice(0, 80));
  check('摘要无目录标签', !/【|】/.test(txtBook?.summary || ''), txtBook?.summary.slice(0, 80));

  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });

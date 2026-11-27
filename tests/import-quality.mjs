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
  // 导入完成后原地刷新书库、留在当前页（不再整页 reload）；需要宫格封面断言时显式切过去
  // 批量导入流程：选文件 → 整理台 → 点「确认加入书架」才会解析入库
  const importFile = async (file) => {
    await page.locator('.home-import input[type=file]').setInputFiles(file);
    await page.waitForSelector('.org-panel', { timeout: 10000 });
    const shown = page.waitForSelector('.import-hint', { state: 'visible', timeout: 15000 });
    await page.locator('.org-btn.primary').click();
    await shown;
    await page.waitForSelector('.import-overlay', { state: 'hidden', timeout: 30000 });
  };
  const toShelf = async () => {
    await page.locator('.dock button', { hasText: '宫格' }).click();
    await page.waitForSelector('.cover-card', { timeout: 8000 });
  };

  // 1) 扫描版 PDF 归入图片型，原样分页导入（不再拒绝）
  await importFile(scanPdf);
  check('导入后仍留在发现主页', (await page.locator('.home-chip .chip-cur').textContent()).trim() === '发现');
  await toShelf();
  const scanBooks = await (await fetch(`${API}/books`)).json();
  check('扫描版 PDF 原样导入', scanBooks.length === 1 && scanBooks[0].sourceType === 'pdf',
    JSON.stringify(scanBooks.map(b => b.sourceType)));
  check('扫描版 PDF 按固定版式渲染', scanBooks[0].rendition === 'fixed', String(scanBooks[0].rendition));
  check('扫描版 PDF 记录源页数', scanBooks[0].pageCount > 0, String(scanBooks[0].pageCount));
  check('扫描版 PDF 有页段目录', Array.isArray(scanBooks[0].toc) && scanBooks[0].toc.length > 0,
    JSON.stringify(scanBooks[0].toc?.length));

  // 2) 中文文件名 TXT 正常导入且名称正确（书架页顶部导入键）
  await importFile(cnTxt);
  check('第二次导入后仍留在书架宫格', await page.locator('.cover-card').count() >= 1);
  await page.waitForFunction(() => [...document.querySelectorAll('.cover-card')].some(e => e.textContent.includes('中文书名')),
    null, { timeout: 10000 });
  const coverTexts = await page.locator('.cover-card').allTextContents();
  check('中文文件名正确显示', coverTexts.some(t => t.includes('中文书名_质量测试')), coverTexts.join(' | '));

  const books = await (await fetch(`${API}/books`)).json();
  const txtBook = books.find(b => b.fileName === '中文书名_质量测试.txt');
  check('后端文件名无乱码', !!txtBook, books.map(b => b.fileName).join(' | '));

  // 骨架化：详情只给元数据，正文按需取；摘要字段已移除
  const detail = await (await fetch(`${API}/books/${txtBook.id}`)).json();
  check('详情返回骨架与章节元数据',
    detail.skeleton?.rendition === 'reflowable' && detail.chapters?.length === 2,
    JSON.stringify({ rendition: detail.skeleton?.rendition, chapters: detail.chapters?.length }));
  check('详情不含正文与摘要', !('body' in (detail.chapters?.[0] || {})) && !('summary' in detail));
  const sec = await (await fetch(`${API}/books/${txtBook.id}/sections/0`)).json();
  check('单节按需加载正文',
    Array.isArray(sec.body) && sec.body.length > 0 && sec.title.includes('中文文件名测试'),
    JSON.stringify(sec).slice(0, 100));

  // 打开这本书：正文区无摘要层，目录为文本形态
  await page.locator('.cover-card', { hasText: '中文书名' }).click();
  await page.waitForSelector('.reader', { timeout: 8000 });
  await page.waitForTimeout(600);
  check('阅读界面无摘要层', await page.locator('.summary-head, .summary-body, .summary-pane').count() === 0);
  check('文本型目录为章节形态', (await page.locator('.toc-head').textContent()).includes('章节'));
  check('缩略图目录不出现于文本型', await page.locator('.page-thumb').count() === 0);

  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });

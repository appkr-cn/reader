import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

/**
 * P1 / P2 结构化格式测试：DOCX、EPUB、Markdown
 *
 *   READER_TEST_API=http://127.0.0.1:3102/api node tests/documents.mjs
 */
if (!process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_API 指向隔离测试环境');
}
const API = process.env.READER_TEST_API;
const ORIGIN = new URL(API).origin;
const fixture = (name) => path.join(process.cwd(), 'tests', 'fixtures', name);

// 样本不入库（tests/fixtures 被忽略），缺了就现场生成
if (!fs.existsSync(path.join(process.cwd(), 'tests', 'fixtures', 'sample.docx'))) {
  execFileSync(process.execPath, [path.join(process.cwd(), 'tests', 'make-samples.mjs')], { stdio: 'inherit' });
}

let pass = 0;
let fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
};

async function upload(file) {
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(file)]), path.basename(file));
  const res = await fetch(`${API}/books/import`, { method: 'POST', body: form });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

const blocksOf = (sec) => sec.blocks || [];
const types = (sec) => blocksOf(sec).map(b => b.t);

async function main() {
  const before = await (await fetch(`${API}/books`)).json();
  for (const b of before) await fetch(`${API}/books/${b.id}`, { method: 'DELETE' });

  // ---------- DOCX ----------
  const docx = await upload(fixture('sample.docx'));
  check('DOCX 导入成功', docx.status === 201, JSON.stringify(docx.data));
  check('DOCX 按标题切成 2 章', docx.data.chapterCount === 2, String(docx.data.chapterCount));
  check('DOCX 目录来自标题', JSON.stringify(docx.data.skeleton?.toc?.map(t => t.label))
    === JSON.stringify(['第一章 测试导入', '第二章 结束']), JSON.stringify(docx.data.skeleton?.toc));

  const docxBook = await (await fetch(`${API}/books/${docx.data.id}`)).json();
  check('DOCX 作者取自 docProps', docxBook.author === '测试作者', String(docxBook.author));
  check('DOCX 形态为 reflowable', docxBook.rendition === 'reflowable', String(docxBook.rendition));

  const d1 = await (await fetch(`${API}/books/${docx.data.id}/sections/0`)).json();
  const d1t = types(d1);
  check('DOCX 保留段落', d1t.includes('p'), d1t.join(','));
  check('DOCX 保留二级标题', d1t.includes('h'), d1t.join(','));
  check('DOCX 保留列表', d1t.includes('list'), d1t.join(','));
  check('DOCX 保留表格', d1t.includes('table'), d1t.join(','));
  check('DOCX 保留图片', d1t.includes('img'), d1t.join(','));

  const dImg = blocksOf(d1).find(b => b.t === 'img');
  check('DOCX 图片指向资产路由', !!dImg && dImg.src.startsWith(`/api/books/${docx.data.id}/asset/`), dImg?.src);
  if (dImg) {
    const res = await fetch(`${ORIGIN}${dImg.src}`);
    check('DOCX 图片可访问', res.status === 200, String(res.status));
    check('DOCX 图片 Content-Type 正确', (res.headers.get('content-type') || '').startsWith('image/png'),
      String(res.headers.get('content-type')));
  }
  const dTable = blocksOf(d1).find(b => b.t === 'table');
  check('DOCX 表格内容正确', !!dTable && dTable.html.includes('列 A') && dTable.html.includes('值 2'),
    String(dTable?.html).slice(0, 80));

  // ---------- EPUB ----------
  const epub = await upload(fixture('sample.epub'));
  check('EPUB 导入成功', epub.status === 201, JSON.stringify(epub.data));
  check('EPUB 按 spine 切成 2 章', epub.data.chapterCount === 2, String(epub.data.chapterCount));
  check('EPUB 目录来自 nav', JSON.stringify(epub.data.skeleton?.toc?.map(t => t.label))
    === JSON.stringify(['第一章 电子书开头', '第二章 电子书结尾']), JSON.stringify(epub.data.skeleton?.toc));

  const epubBook = await (await fetch(`${API}/books/${epub.data.id}`)).json();
  check('EPUB 作者取自 OPF', epubBook.author === '测试作者', String(epubBook.author));

  const e1 = await (await fetch(`${API}/books/${epub.data.id}/sections/0`)).json();
  check('EPUB 章名不重复出现在正文', !blocksOf(e1).some(b => b.t === 'h' && b.text === '第一章 电子书开头'),
    JSON.stringify(blocksOf(e1).map(b => b.t + ':' + (b.text || ''))));
  check('EPUB 保留强调标签', blocksOf(e1).some(b => String(b.html || '').includes('<em>')),
    JSON.stringify(blocksOf(e1).map(b => b.html).filter(Boolean)));
  check('EPUB 去掉 script', !JSON.stringify(blocksOf(e1)).includes('alert'), '包含 alert');
  check('EPUB 图片指向资产路由',
    blocksOf(e1).some(b => b.t === 'img' && b.src.startsWith(`/api/books/${epub.data.id}/asset/`)),
    JSON.stringify(blocksOf(e1).filter(b => b.t === 'img')));

  const e2 = await (await fetch(`${API}/books/${epub.data.id}/sections/1`)).json();
  check('EPUB 保留引用块', types(e2).includes('quote'), types(e2).join(','));

  // ---------- Markdown ----------
  const md = await upload(fixture('sample.md'));
  check('Markdown 导入成功', md.status === 201, JSON.stringify(md.data));
  check('Markdown 按一级标题切章', md.data.chapterCount === 2, String(md.data.chapterCount));

  const m1 = await (await fetch(`${API}/books/${md.data.id}/sections/0`)).json();
  const m1t = types(m1);
  check('Markdown 保留代码块', m1t.includes('code'), m1t.join(','));
  check('Markdown 保留列表', m1t.includes('list'), m1t.join(','));
  check('Markdown 保留表格', m1t.includes('table'), m1t.join(','));
  check('Markdown 保留外链图片', m1t.includes('img'), m1t.join(','));
  check('Markdown 代码内容未丢失',
    blocksOf(m1).some(b => b.t === 'code' && b.text.includes('console.log')),
    JSON.stringify(blocksOf(m1).filter(b => b.t === 'code')));

  // ---------- PPTX ----------
  const pptx = await upload(fixture('sample.pptx'));
  check('PPTX 导入成功', pptx.status === 201, JSON.stringify(pptx.data));
  check('PPTX 形态为 slides', pptx.data.rendition === 'slides', String(pptx.data.rendition));
  check('PPTX 页数等于幻灯片数', pptx.data.skeleton?.metadata?.pageCount === 2,
    String(pptx.data.skeleton?.metadata?.pageCount));
  check('PPTX 记录画布尺寸',
    pptx.data.skeleton?.metadata?.layout?.width === 1280 && pptx.data.skeleton?.metadata?.layout?.height === 720,
    JSON.stringify(pptx.data.skeleton?.metadata?.layout));
  check('PPTX 目录按页生成', (pptx.data.skeleton?.toc || []).length === 2,
    JSON.stringify(pptx.data.skeleton?.toc));

  const pptxBook = await (await fetch(`${API}/books/${pptx.data.id}`)).json();
  const slidesUrl = pptxBook.meta?.slides;
  check('PPTX 记录预渲染结果地址', !!slidesUrl && slidesUrl.includes('/asset/'), String(slidesUrl));
  if (slidesUrl) {
    const res = await fetch(`${ORIGIN}${slidesUrl}`);
    check('预渲染结果可访问', res.status === 200, String(res.status));
    const payload = await res.json();
    check('预渲染含 2 页', payload.slides?.length === 2, String(payload.slides?.length));
    check('预渲染带尺寸', payload.width === 1280 && payload.height === 720, `${payload.width}x${payload.height}`);
    check('预渲染含定位样式', String(payload.css || '').includes('.pptxjs'), '缺少 .pptxjs 规则');
    check('页面 HTML 含文字', String(payload.slides?.[0]?.html || '').includes('第一页'),
      String(payload.slides?.[0]?.html).slice(0, 60));
  }

  // ---------- 清库 ----------
  const left = await (await fetch(`${API}/books`)).json();
  for (const b of left) await fetch(`${API}/books/${b.id}`, { method: 'DELETE' });

  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

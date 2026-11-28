// PDF 固定版式专项测试（V2）：所有 PDF 一律按原页渲染，书签大纲可用
import fs from 'node:fs';
import { samplePdf } from './_samples.mjs';
if (!process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_API 指向隔离测试环境');
}
const API = process.env.READER_TEST_API;

// 无书签的扫描/纯图 PDF；有 228 条书签的精排 PDF（样本路径见 tests/_samples.mjs）
const IMAGE_PDF = samplePdf('圍爐夜話-长文无释文.pdf');
const BOOKMARK_PDF = samplePdf('围炉夜话-分段-配释文.pdf');

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
}

async function importPdf(file) {
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(file)], { type: 'application/pdf' }), file.split('/').pop());
  const res = await fetch(`${API}/books/import`, { method: 'POST', body: form });
  const data = await res.json();
  return { res, data };
}
const detail = async (id) => (await (await fetch(`${API}/books/${id}`)).json());

async function main() {
  for (const b of await (await fetch(`${API}/books`)).json()) {
    await fetch(`${API}/books/${b.id}`, { method: 'DELETE' });
  }

  // 1) 无书签 PDF：页段目录 + 每源页一章
  const img = await importPdf(IMAGE_PDF);
  check('无书签 PDF 导入成功', img.res.status === 201, JSON.stringify(img.data));
  const imgDetail = await detail(img.data.id);
  check('统一归类为 pdf', imgDetail.sourceType === 'pdf', String(imgDetail.sourceType));
  check('形态为 fixed（不再重排）', imgDetail.rendition === 'fixed', String(imgDetail.rendition));
  check('骨架 rendition 为 fixed', imgDetail.skeleton?.rendition === 'fixed', String(imgDetail.skeleton?.rendition));
  check('记录源文件页数', imgDetail.pageCount === 30, String(imgDetail.pageCount));
  check('章节按源页生成', imgDetail.chapters.length === 30, String(imgDetail.chapters.length));
  check('章节标题为页码', imgDetail.chapters[0].title === '第 1 页', imgDetail.chapters[0].title);
  check('目录按页段划分', imgDetail.toc.length === 3 && imgDetail.toc[0].label === '第 1–10 页',
    JSON.stringify(imgDetail.toc));
  check('目录指向页段起点', imgDetail.toc[1].chapterIndex === 10, JSON.stringify(imgDetail.toc[1]));
  check('tocSource 标记为 pages', imgDetail.meta?.tocSource === 'pages', String(imgDetail.meta?.tocSource));
  const fileRes = await fetch(`${API}/books/${img.data.id}/file`);
  check('原文件可访问', fileRes.ok && fileRes.headers.get('content-type')?.includes('application/pdf'),
    `${fileRes.status} ${fileRes.headers.get('content-type')}`);
  const bytes = await fileRes.arrayBuffer();
  check('原文件字节数一致', bytes.byteLength === fs.statSync(IMAGE_PDF).size, String(bytes.byteLength));

  // 2) 带书签 PDF：大纲目录，且绝不再抽文本重排
  const bm = await importPdf(BOOKMARK_PDF);
  check('带书签 PDF 导入成功', bm.res.status === 201, JSON.stringify(bm.data));
  const bmDetail = await detail(bm.data.id);
  check('带书签 PDF 也是 fixed', bmDetail.rendition === 'fixed', String(bmDetail.rendition));
  check('保留源文件页数', bmDetail.pageCount === 225, String(bmDetail.pageCount));
  check('章节数等于页数', bmDetail.chapters.length === 225, String(bmDetail.chapters.length));
  check('tocSource 标记为 outline', bmDetail.meta?.tocSource === 'outline', String(bmDetail.meta?.tocSource));
  check('目录来自原书书签而非页段', bmDetail.toc.length > 100 && !bmDetail.toc.some(t => /^第\s*\d+\s*[–-]\s*\d+\s*页$/.test(t.label)),
    JSON.stringify(bmDetail.toc.slice(0, 3)));
  check('目录含真实章节名', bmDetail.toc.some(t => String(t.label).includes('前言')),
    JSON.stringify(bmDetail.toc.slice(0, 5)));
  check('目录带页码并落在有效范围', bmDetail.toc.every(t =>
    Number.isInteger(t.chapterIndex) && t.chapterIndex >= 0 && t.chapterIndex < bmDetail.pageCount
    && t.page === t.chapterIndex + 1), JSON.stringify(bmDetail.toc.slice(0, 2)));
  check('大纲按页码有序', bmDetail.toc.every((t, i, a) => i === 0 || t.chapterIndex >= a[i - 1].chapterIndex));
  const sec = await (await fetch(`${API}/books/${bm.data.id}/sections/14`)).json();
  check('章节索引 14 对应第 15 页', sec.title === '第 15 页', String(sec.title));
  check('详情不回传抽出的全文', !('body' in (bmDetail.chapters[0] || {})), JSON.stringify(bmDetail.chapters[0]));

  for (const b of await (await fetch(`${API}/books`)).json()) {
    await fetch(`${API}/books/${b.id}`, { method: 'DELETE' });
  }
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });

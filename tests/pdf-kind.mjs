// PDF 分类识别专项测试：图片型原样分页 vs 文本型三段式重排
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
if (!process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_API 指向隔离测试环境');
}
const API = process.env.READER_TEST_API;

const IMAGE_PDF = 'D:/下载/抖音收藏/圍爐夜話-长文无释文.pdf';
const TEXT_PDF = 'D:/下载/抖音收藏/围炉夜话-分段-配释文.pdf';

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

async function main() {
  // 图片型
  const img = await importPdf(IMAGE_PDF);
  check('图片型 PDF 导入成功', img.res.status === 201, JSON.stringify(img.data));
  const imgId = img.data.id;
  const imgDetail = await (await fetch(`${API}/books/${imgId}`)).json();
  check('分类为 pdf-image', imgDetail.sourceType === 'pdf-image', imgDetail.sourceType);
  check('记录源文件页数', imgDetail.pageCount === 30, String(imgDetail.pageCount));
  check('章节按源页生成', imgDetail.chapters.length === 30, String(imgDetail.chapters.length));
  check('章节标题为页码', imgDetail.chapters[0].title === '第 1 页', imgDetail.chapters[0].title);
  check('目录按页段划分', imgDetail.toc.length === 3 && imgDetail.toc[0].label === '第 1–10 页',
    JSON.stringify(imgDetail.toc));
  check('目录指向页段起点', imgDetail.toc[1].chapterIndex === 10, JSON.stringify(imgDetail.toc[1]));
  const fileRes = await fetch(`${API}/books/${imgId}/file`);
  check('原文件可访问', fileRes.ok && fileRes.headers.get('content-type')?.includes('application/pdf'),
    `${fileRes.status} ${fileRes.headers.get('content-type')}`);
  const bytes = await fileRes.arrayBuffer();
  check('原文件字节数一致', bytes.byteLength === fs.statSync(IMAGE_PDF).size, `${bytes.byteLength}`);

  // 文本型
  const txt = await importPdf(TEXT_PDF);
  check('文本型 PDF 导入成功', txt.res.status === 201, JSON.stringify(txt.data));
  const txtDetail = await (await fetch(`${API}/books/${txt.data.id}`)).json();
  check('文本型详情可读', Array.isArray(txtDetail.chapters), JSON.stringify(txtDetail).slice(0, 200));
  check('分类为 pdf-text', txtDetail.sourceType === 'pdf-text', txtDetail.sourceType);
  check('文本型保留源文件页数', txtDetail.pageCount === 225, String(txtDetail.pageCount));
  check('文本型有真实章节', txtDetail.chapters.length > 10, String(txtDetail.chapters.length));
  check('文本型详情只给元数据', !('body' in txtDetail.chapters[0]),
    JSON.stringify(txtDetail.chapters[0]));
  check('文本型骨架为 reflowable', txtDetail.skeleton?.rendition === 'reflowable', txtDetail.skeleton?.rendition);
  const txtSec = await (await fetch(`${API}/books/${txt.data.id}/sections/3`)).json();
  check('文本型有正文', Array.isArray(txtSec.body) && txtSec.body.length > 0,
    JSON.stringify(txtSec).slice(0, 100));
  check('文本型有目录', txtDetail.toc.length > 5, String(txtDetail.toc.length));

  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });

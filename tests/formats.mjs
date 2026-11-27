import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const JSZip = require('../server/node_modules/jszip');
const iconv = require('../server/node_modules/iconv-lite');

/**
 * P0 地基测试：格式嗅探 / 编码归一 / rendition / 块模型 / 资源路由 / 删除清理
 *
 * 必须显式指定隔离环境，禁止默认打到生产：
 *   READER_TEST_API=http://127.0.0.1:3101/api node tests/formats.mjs
 */
if (!process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_API 指向隔离测试环境');
}
const API = process.env.READER_TEST_API;
const dataDir = process.env.READER_DATA_DIR || path.join(process.cwd(), 'server', 'data');
const cacheDir = path.join(dataDir, 'cache');

let pass = 0;
let fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
};

async function upload(buffer, name) {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: 'application/octet-stream' }), name);
  const res = await fetch(`${API}/books/import`, { method: 'POST', body: form });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function zipBuffer(entries) {
  const zip = new JSZip();
  for (const [name, content, opts] of entries) zip.file(name, content, opts);
  return zip.generateAsync({ type: 'nodebuffer' });
}

const CN_TEXT = [
  '第一章 编码测试',
  '这是一段中文正文，用来验证编码探测是否准确。中文标点也要正常：，。！？',
  '第二章 结束',
  '最后一段中文内容，包含数字 123 与英文 words。',
].join('\n\n');

async function main() {
  const before = await (await fetch(`${API}/books`)).json();
  for (const b of before) await fetch(`${API}/books/${b.id}`, { method: 'DELETE' });

  // 1) GB18030 中文 TXT：以前会整篇乱码
  const gbk = await upload(iconv.encode(CN_TEXT, 'gbk'), 'gbk-book.txt');
  check('GB18030 文本可导入', gbk.status === 201, JSON.stringify(gbk));
  check('记录探测到的编码', gbk.data.encoding === 'GB18030', String(gbk.data.encoding));
  check('格式归一为 txt', gbk.data.format === 'txt', String(gbk.data.format));

  const book = await (await fetch(`${API}/books/${gbk.data.id}`)).json();
  check('书籍带 rendition', book.rendition === 'reflowable', String(book.rendition));
  check('骨架版本升级到 v2', book.skeleton?.version === 2, String(book.skeleton?.version));

  const sec = await (await fetch(`${API}/books/${gbk.data.id}/sections/0`)).json();
  const secText = [...(sec.body || []), ...(sec.blocks || []).map(b => b.text || '')].join('\n');
  check('GB18030 解码无乱码', !/\uFFFD/.test(secText) && secText.includes('编码探测'), secText.slice(0, 40));
  check('章节带块模型', Array.isArray(sec.blocks) && sec.blocks.length > 0, JSON.stringify(sec.blocks?.length));
  check('块类型为 h / p', (sec.blocks || []).every(b => b.t === 'h' || b.t === 'p'),
    JSON.stringify((sec.blocks || []).map(b => b.t)));
  check('块数量与段落一致', sec.blocks?.length === sec.body?.length,
    `${sec.blocks?.length} / ${sec.body?.length}`);
  check('块文本与旧正文一致', (sec.blocks || []).every((b, i) => b.text === sec.body[i]),
    JSON.stringify(sec.blocks?.slice(0, 2)));

  // 2) UTF-16LE（记事本「Unicode」另存）带 BOM
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), iconv.encode(CN_TEXT, 'utf16-le')]);
  const u16 = await upload(utf16, 'utf16-book.txt');
  check('UTF-16LE 文本可导入', u16.status === 201, JSON.stringify(u16.data));
  check('识别为 UTF-16LE', u16.data.encoding === 'UTF-16LE', String(u16.data.encoding));
  const u16sec = await (await fetch(`${API}/books/${u16.data.id}/sections/0`)).json();
  const u16Text = [...(u16sec.body || []), ...(u16sec.blocks || []).map(b => b.text || '')].join('\n');
  check('UTF-16LE 解码无乱码', !/\uFFFD/.test(u16Text) && u16Text.includes('编码探测'), u16Text.slice(0, 30));

  // 3) 改了扩展名的 DOCX：必须靠魔数认出来，而不是当文本读
  const docx = await zipBuffer([
    ['[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
    ['word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>hi</w:t></w:r></w:p></w:body></w:document>'],
  ]);
  // 魔数优先：文件名说 txt，内容说 docx，就按 docx 解析
  const fakeTxt = await upload(docx, '其实是word.txt');
  check('伪装成 txt 的 docx 按 docx 处理', fakeTxt.status === 201 && fakeTxt.data.format === 'docx',
    JSON.stringify({ status: fakeTxt.status, format: fakeTxt.data.format, error: fakeTxt.data.error }));

  // 4) EPUB
  const epub = await zipBuffer([
    ['mimetype', 'application/epub+zip', { compression: 'STORE' }],
    ['META-INF/container.xml', '<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>'],
    ['OEBPS/content.opf', '<package><metadata><dc:title>x</dc:title></metadata></package>'],
  ]);
  // 结构不完整的 EPUB（没有 spine）：403/422 都不能崩，要给明确说明
  const epubRes = await upload(epub, 'book.epub');
  check('残缺 EPUB 被明确拒绝', epubRes.status === 422, String(epubRes.status));
  check('残缺 EPUB 说明原因', /EPUB|章节/.test(epubRes.data.error || ''), String(epubRes.data.error));

  // 4b) spine 里夹一页纯 SVG 的空白页（convertHtml 产出 0 个块）：
  // 以前会因 firstHeading 为 undefined 报 "Cannot read properties of undefined (reading 'text')"
  const blankEpub = await zipBuffer([
    ['mimetype', 'application/epub+zip', { compression: 'STORE' }],
    ['META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'],
    ['OEBPS/content.opf', `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">blank-0001</dc:identifier><dc:title>空白页电子书</dc:title><dc:language>zh-CN</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/><item id="blank" href="blank.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="c2.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/><itemref idref="blank"/><itemref idref="c2"/></spine></package>`],
    ['OEBPS/nav.xhtml', '<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>目录</title></head><body><nav epub:type="toc"><ol><li><a href="c1.xhtml">第一章 开头</a></li><li><a href="c2.xhtml">第二章 结尾</a></li></ol></nav></body></html>'],
    ['OEBPS/c1.xhtml', '<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>第一章</title></head><body><h1>第一章 开头</h1><p>第一章的正文内容。</p></body></html>'],
    ['OEBPS/blank.xhtml', '<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>空白</title></head><body><div><svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg></div></body></html>'],
    ['OEBPS/c2.xhtml', '<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>第二章</title></head><body><h1>第二章 结尾</h1><p>第二章的正文内容。</p></body></html>'],
  ]);
  const blankRes = await upload(blankEpub, 'blank-page.epub');
  check('含空白 spine 页的 EPUB 可导入', blankRes.status === 201, JSON.stringify(blankRes));
  check('空白页不产生空章节', blankRes.data.chapterCount === 2, String(blankRes.data.chapterCount));
  check('空白页不污染目录', JSON.stringify(blankRes.data.skeleton?.toc?.map(t => t.label))
    === JSON.stringify(['第一章 开头', '第二章 结尾']), JSON.stringify(blankRes.data.skeleton?.toc));
  if (blankRes.data.id) {
    const bs = await (await fetch(`${API}/books/${blankRes.data.id}/sections/1`)).json();
    check('目录第二项指向真实正文', (bs.blocks || []).some(b => b.text?.includes('第二章')), JSON.stringify(bs).slice(0, 120));
  }

  // 5) RTF
  const rtf = await upload(Buffer.from('{\\rtf1\\ansi hello}'), 'book.rtf');
  check('RTF 被拒绝并说明', rtf.status === 415 && /RTF/.test(rtf.data.error || ''), JSON.stringify(rtf.data));

  // 6) 资源路由：穿越与不存在都必须 404
  const id = gbk.data.id;
  const trav1 = await fetch(`${API}/books/${id}/asset/../../reader.db`);
  check('资源路由禁止路径穿越', trav1.status === 404, String(trav1.status));
  const trav2 = await fetch(`${API}/books/${id}/asset/..%2f..%2freader.db`);
  check('资源路由禁止编码后的穿越', trav2.status === 404, String(trav2.status));
  const miss = await fetch(`${API}/books/${id}/asset/nope.png`);
  check('不存在的资源返回 404', miss.status === 404, String(miss.status));

  // 7) 删除书籍时清理解析产物目录
  const cacheOne = path.join(cacheDir, id);
  fs.mkdirSync(cacheOne, { recursive: true });
  fs.writeFileSync(path.join(cacheOne, 'x.png'), 'x');
  await fetch(`${API}/books/${id}`, { method: 'DELETE' });
  check('删除书籍清理缓存目录', !fs.existsSync(cacheOne), cacheOne);

  // 8) 导入失败不留下临时文件
  const tmpDir = path.join(dataDir, 'tmp');
  const stray = fs.existsSync(tmpDir) ? fs.readdirSync(tmpDir) : [];
  check('导入失败不留临时文件', stray.length === 0, stray.join(', '));

  const left = await (await fetch(`${API}/books`)).json();
  for (const b of left) await fetch(`${API}/books/${b.id}`, { method: 'DELETE' });

  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

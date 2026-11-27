const path = require('path');
const JSZip = require('jszip');

/**
 * 格式嗅探
 * ---------------------------------------------------------------------------
 * 原则：**魔数优先于扩展名**。用户把 .docx 改名成 .txt 的情况很常见，
 * 只信扩展名会让解析器拿到一堆二进制当 UTF-8 读，最后要么乱码要么空白。
 *
 * 判定顺序：
 *   %PDF-            → pdf
 *   PK\x03\x04       → 拆 zip 看容器内容（mimetype / [Content_Types].xml）
 *   D0 CF 11 E0      → 旧版 OLE（.doc/.xls/.ppt），V1 不支持
 *   {\rtf            → rtf，V1 不支持
 *   BOM / 其他       → 按扩展名判 txt / md，或 unknown
 */

const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const ZIP_EMPTY = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
const OLE_MAGIC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0]);

const TEXT_EXT = new Set(['.txt', '.md', '.markdown']);

function extOf(name) {
  return path.extname(String(name || '')).toLowerCase();
}

function startsWith(buf, magic) {
  if (!buf || buf.length < magic.length) return false;
  return buf.slice(0, magic.length).equals(magic);
}

function magicOf(buf) {
  if (!buf || !buf.length) return 'empty';
  if (buffer2str(buf, 5) === '%PDF-') return 'pdf';
  if (startsWith(buf, ZIP_MAGIC) || startsWith(buf, ZIP_EMPTY)) return 'zip';
  if (startsWith(buf, OLE_MAGIC)) return 'ole';
  if (buffer2str(buf, 5) === '{\\rtf') return 'rtf';
  if (buf[0] === 0xff && buf[1] === 0xfe) return 'utf16le';
  if (buf[0] === 0xfe && buf[1] === 0xff) return 'utf16be';
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return 'utf8bom';
  return 'text-or-binary';
}

function buffer2str(buf, n) {
  return Buffer.from(buf.slice(0, n)).toString('latin1');
}

// 二进制密度：文本文件里 NUL 与其他控制字符极少，用前 8KB 判断
function looksBinary(buf) {
  const n = Math.min(buf.length, 8192);
  if (!n) return false;
  let ctrl = 0;
  for (let i = 0; i < n; i++) {
    const b = buf[i];
    if (b === 0) return true;
    if (b < 9 || (b > 13 && b < 32)) ctrl++;
  }
  return ctrl / n > 0.05;
}

// 拆 zip 判断是 EPUB / DOCX / PPTX / XLSX / 普通压缩包
async function sniffZip(buf) {
  let zip;
  try {
    zip = await JSZip.loadAsync(buf);
  } catch {
    return 'zip';
  }

  // EPUB 规范要求第一个条目是无压缩的 mimetype
  const mt = zip.file('mimetype');
  if (mt) {
    try {
      const s = String(await mt.async('string')).trim();
      if (s === 'application/epub+zip') return 'epub';
    } catch { /* 损坏的条目，继续看 Content_Types */ }
  }

  const ct = zip.file('[Content_Types].xml');
  if (ct) {
    let s = '';
    try { s = String(await ct.async('string')); } catch { s = ''; }
    // 用 Override PartName 精确判定，避免 content-type 字符串大小写差异
    if (/wordprocessingml|word\/document\.xml/i.test(s)) return 'docx';
    if (/presentationml|ppt\/presentation\.xml/i.test(s)) return 'pptx';
    if (/spreadsheetml|xl\/workbook\.xml/i.test(s)) return 'xlsx';
  }

  // 兜底：看目录结构
  const names = Object.keys(zip.files).slice(0, 400);
  if (names.some(n => /^OEBPS\/|^OPS\/|^META-INF\/container\.xml$/.test(n))) return 'epub';
  if (names.some(n => /^word\//.test(n))) return 'docx';
  if (names.some(n => /^ppt\//.test(n))) return 'pptx';
  return 'zip';
}

/**
 * @returns {Promise<{format:string, magic:string, ext:string, binary:boolean}>}
 * format 取值：pdf | txt | md | epub | docx | pptx | xlsx | doc | ppt | rtf | zip | unknown
 */
async function detectFormat(buffer, fileName) {
  const ext = extOf(fileName);
  const magic = magicOf(buffer);
  const textMagic = magic === 'utf8bom' || magic === 'utf16le' || magic === 'utf16be';
  const binary = textMagic ? false : (magic === 'text-or-binary' ? looksBinary(buffer) : true);
  const base = { magic, ext, binary };

  if (magic === 'pdf') return { ...base, format: 'pdf' };

  if (magic === 'zip') {
    const inner = await sniffZip(buffer);
    return { ...base, format: inner };
  }

  if (magic === 'ole') {
    // 旧版 Office 复合文档：扩展名只能给出提示，内容需要外部转换器
    const legacy = ext === '.doc' ? 'doc' : ext === '.ppt' ? 'ppt' : ext === '.xls' ? 'xlsx' : 'doc';
    return { ...base, format: legacy };
  }

  if (magic === 'rtf') return { ...base, format: 'rtf' };

  // 文本类：扩展名决定 txt / md，内容不是文本则视为未知
  if (ext === '.md' || ext === '.markdown') {
    return { ...base, format: binary ? 'unknown' : 'md' };
  }
  if (ext === '.txt' || magic === 'utf8bom' || magic === 'utf16le' || magic === 'utf16be') {
    return { ...base, format: binary ? 'unknown' : 'txt' };
  }
  return { ...base, format: 'unknown' };
}

// 不支持格式的中文说明：导入失败要能告诉用户「这是什么、该怎么办」
const UNSUPPORTED_MESSAGE = {
  epub: '这是 EPUB 电子书。EPUB 解析将在下一阶段接入，当前版本还不能阅读。',
  docx: '这是 Word 文档（.docx）。Word 解析将在下一阶段接入，当前版本还不能阅读。',
  pptx: '这是 PowerPoint 演示文稿（.pptx）。幻灯片解析将在下一阶段接入，当前版本还不能阅读。',
  xlsx: '这是 Excel 表格，阅读器暂不支持表格文件。',
  doc: '这是旧版 Word 格式（.doc）。请在 Word / WPS 里另存为 .docx 后再导入。',
  ppt: '这是旧版 PowerPoint 格式（.ppt）。请另存为 .pptx 后再导入。',
  rtf: '这是 RTF 文档。请另存为 .docx 或 .txt 后再导入。',
  zip: '这是普通压缩包，不是可阅读的电子书格式。',
  unknown: '无法识别这个文件的格式，请确认它没有损坏，或换用 TXT / Markdown / PDF。',
};

function unsupportedMessage(format) {
  return UNSUPPORTED_MESSAGE[format] || `暂不支持该格式：${format}`;
}

module.exports = { detectFormat, unsupportedMessage, magicOf, TEXT_EXT };

const JSZip = require('jszip');

/**
 * Office 复合文档的内嵌元数据（DOCX / PPTX 共用）
 * docProps/core.xml 里的 dc:title / dc:creator 比文件名可信，
 * 但也可能是「文档1」「Presentation1」这类默认值，交给 metadata.js 的
 * 弱标题判定过滤，这里只负责原样取出来。
 */

function decodeXmlEntities(s) {
  return String(s || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)));
}

async function readCoreMeta(buffer) {
  try {
    const zip = await JSZip.loadAsync(buffer);
    const f = zip.file('docProps/core.xml');
    if (!f) return null;
    const xml = await f.async('string');
    const pick = (tag) => {
      const m = xml.match(new RegExp(`<(?:\\w+:)?${tag}[^>]*>([\\s\\S]*?)</(?:\\w+:)?${tag}>`, 'i'));
      return m ? decodeXmlEntities(m[1]).trim() : '';
    };
    const title = pick('title');
    const author = pick('creator');
    return title || author ? { title, author } : null;
  } catch {
    return null;
  }
}

module.exports = { readCoreMeta };

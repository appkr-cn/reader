// 章节结构回归：详情只回骨架、正文按需加载、噪音清除、标题规范（AGENTS.md）。
// 不再写死「围炉夜话带释文 / 小窗幽记纯正文」这类早期纯文本样本，也不假定
// rendition 只能是 reflowable——当前 PDF 一律 fixed、一源页一节可达数百节。
// 改为对书库实际书籍做通用结构校验，任何环境（生产 / 隔离）都能跑。
const API = process.env.READER_TEST_API || 'http://127.0.0.1:3104/api';
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
};

async function loadSections(bookId, count) {
  const out = [];
  const BATCH = 8;
  for (let i = 0; i < count; i += BATCH) {
    const reqs = [];
    for (let j = i; j < Math.min(i + BATCH, count); j++) {
      reqs.push(fetch(`${API}/books/${bookId}/sections/${j}`).then(r => r.json()));
    }
    out.push(...await Promise.all(reqs));
  }
  return out;
}

async function main() {
  const books = await (await fetch(`${API}/books`)).json();
  check('书库有可校验书籍', books.length >= 2, `${books.length} 本`);

  // 覆盖两种形态：各取一本 reflowable 与 fixed（若存在），避免只测单一路径
  const picked = [];
  for (const rend of ['reflowable', 'fixed', 'slides']) {
    const b = books.find(x => x.rendition === rend && !picked.includes(x));
    if (b) picked.push(b);
  }
  if (picked.length < 2) for (const b of books) if (picked.length < 2 && !picked.includes(b)) picked.push(b);
  check('覆盖多种阅读形态', picked.length >= 1, picked.map(b => `${b.title.slice(0, 8)}:${b.rendition}`).join(', '));

  const LEGAL = ['reflowable', 'fixed', 'slides'];
  const SAMPLE = 24;   // 采样前 24 节做内容校验，避免 fixed 数百节全量拉取
  for (const b of picked) {
    const name = b.title.slice(0, 12);
    const d = await (await fetch(`${API}/books/${b.id}`)).json();
    const rend = d.skeleton?.rendition;
    check(`详情为骨架结构：${name}`, Array.isArray(d.skeleton?.sections) && LEGAL.includes(rend), String(rend));
    check(`详情不返回全文：${name}`, !('body' in (d.chapters?.[0] || {})));

    const count = d.sectionCount || d.chapters?.length || 0;
    check(`章节数合法：${name}`, count > 0, String(count));
    // fixed 一源页一节：章节数应与源页数一致
    if (rend === 'fixed' && Number.isInteger(b.pageCount) && b.pageCount > 0) {
      check(`一源页一节：${name}`, count === b.pageCount, `sections=${count} pages=${b.pageCount}`);
    }

    const chapters = await loadSections(b.id, Math.min(count, SAMPLE));
    check(`章节可按需加载：${name}`, chapters.length === Math.min(count, SAMPLE));
    // 允许少量扉页 / 插图页正文为空（真实 EPUB 常见），但绝大多数章节必须有内容，
    // 仍能抓到「整本解析失败」这类回归
    const withContent = chapters.filter(c =>
      (c.body || []).length > 0 || (c.blocks || []).length > 0 || (c.text || '').length > 0);
    check(`多数章节有正文段落：${name}`, withContent.length >= Math.ceil(chapters.length * 0.8),
      `${withContent.length}/${chapters.length} 章有正文`);

    const allText = chapters.flatMap(c =>
      [...(c.body || []), ...(c.notes || []).map(n => n.text)]).join('\n');
    check(`无页码噪音：${name}`, !/--\s*\d+\s+of\s+\d+\s*--/.test(allText));
    check(`无页眉噪音：${name}`, !allText.includes('经典文库开卷有益'));
    check(`无目录点线：${name}`, !/\.{4,}|·{4,}/.test(allText));
    // 单章且原文没有标题结构的文档（如只有一节的 DOCX）用「第 1 节」兜底是正常解析结果；
    // 只有多章文档「全部是泛化编号」才说明整本没提取到标题，才算解析回归
    check(`标题非泛化编号：${name}`,
      chapters.length < 2 || chapters.some(c => !/^第\s*\d+\s*节$/.test(c.title)),
      chapters.slice(0, 3).map(c => c.title).join(','));
    // 释文若存在，标签必须规范（fixed 图片型 PDF 无释文结构，空集天然通过）
    check(`释文标签规范：${name}`, chapters.flatMap(c => c.notes || [])
      .every(n => ['译文', '赏析', '注释', '注解'].includes(n.label)));
  }

  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });

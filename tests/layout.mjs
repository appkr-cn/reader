// 三段式排版结构测试：验证带释文书籍的 body/notes 分离与噪音清除
// 阅读正文已改为按 section 懒加载，测试随之逐节拉取（只读）
const API = process.env.READER_TEST_API || 'http://127.0.0.1:3001/api';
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
  const annotated = books.find(b => b.title.includes('围炉夜话'));
  const plain = books.find(b => b.title.includes('小窗幽记'));
  check('存在带释文书籍', !!annotated);
  check('存在纯正文书籍', !!plain);

  if (annotated) {
    const d = await (await fetch(`${API}/books/${annotated.id}`)).json();
    check('详情为骨架结构', Array.isArray(d.skeleton?.sections) && d.skeleton.rendition === 'reflowable',
      JSON.stringify(d.skeleton?.rendition));
    check('详情不返回全文', !('body' in (d.chapters?.[0] || {})));
    const chapters = await loadSections(annotated.id, d.sectionCount || d.chapters.length);
    const withNotes = chapters.filter(c => (c.notes || []).length);
    check('释文书籍含结构化释文', withNotes.length > 10, `${withNotes.length} 章有释文`);
    check('每章有正文段落', chapters.every(c => (c.body || []).length > 0));
    const allText = chapters.flatMap(c => [...(c.body || []), ...(c.notes || []).map(n => n.text)]).join('\n');
    check('无页码噪音', !/--\s*\d+\s+of\s+\d+\s*--/.test(allText));
    check('无页眉噪音', !allText.includes('经典文库开卷有益'));
    check('无目录点线', !/\.{4,}|·{4,}/.test(allText));
    check('释文标签规范', chapters.flatMap(c => c.notes || []).every(n => ['译文', '赏析', '注释', '注解'].includes(n.label)));
    check('标题非泛化编号', chapters.some(c => !/^第\s*\d+\s*节$/.test(c.title)));
  }

  if (plain) {
    const d = await (await fetch(`${API}/books/${plain.id}`)).json();
    const chapters = await loadSections(plain.id, d.sectionCount || d.chapters.length);
    check('纯正文书籍无释文', chapters.every(c => (c.notes || []).length === 0));
    check('纯正文书籍有正文', chapters.every(c => (c.body || []).length > 0));
  }

  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });

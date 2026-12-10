// 目录结构回归：文本型用文本章节目录，图片型 PDF 用页面缩略图目录（AGENTS.md）。
// 断言不写死章节数上界——fixed 一源页一节可达数百节，改用书自身的 chapterCount
// 作为真实上界；也不写死「围炉夜话带文句目录」这类早期纯文本样本假设。
// 默认打本机后端 3104 只读诊断；也可用 READER_TEST_API 指向隔离环境。
const API = process.env.READER_TEST_API || 'http://127.0.0.1:3104/api';
let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
}

const books = await (await fetch(`${API}/books`)).json();
const real = books.filter(b => Array.isArray(b.toc) && b.toc.length > 0);
check('多数书籍有目录', real.length >= Math.min(6, books.length), `${real.length}/${books.length}`);

for (const b of real) {
  const name = b.title.slice(0, 14);
  // 目录项：label 非空即可（fixed 页面型目录允许 "1"、"封面" 这类短标签），索引为非负整数
  const okShape = b.toc.every(t => typeof t.label === 'string' && t.label.trim().length >= 1 &&
    Number.isInteger(t.chapterIndex) && t.chapterIndex >= 0);
  check(`目录结构合法：${name}`, okShape);

  // 页码噪音（EPUB "1 / 2"、"-- 1 --"）不得混入 label
  const pageLike = b.toc.filter(t => /^\d+\s*\/\s*\d+$|^\d+\s+of\s+\d+|^--\s*\d+/.test(t.label));
  check(`目录无页码噪音：${name}`, pageLike.length === 0, pageLike.map(t => t.label).join(','));

  // 索引上界改用书自身章节数：既覆盖 fixed 数百节，也比写死 200 更严格
  const bound = Number.isInteger(b.chapterCount) && b.chapterCount > 0
    ? b.chapterCount : b.toc.length + 1;
  const inRange = b.toc.every(t => t.chapterIndex < bound);
  check(`章节索引有效：${name}`, inRange,
    `max=${Math.max(...b.toc.map(t => t.chapterIndex))} bound=${bound}`);

  // 目录项按索引递增，不得乱序或重复
  const ascending = b.toc.every((t, i) => i === 0 || t.chapterIndex > b.toc[i - 1].chapterIndex);
  check(`目录索引递增：${name}`, ascending);

  // fixed 图片型 PDF 的页面目录：页码从 1 起且递增，与 chapterIndex 对应
  if (b.rendition === 'fixed') {
    const withPage = b.toc.filter(t => Number.isInteger(t.page));
    const pageOk = withPage.length === 0 || withPage.every((t, i) =>
      t.page > 0 && (i === 0 || t.page > withPage[i - 1].page));
    check(`页面目录页码对应：${name}`, pageOk);
  }
}

// 文本型（reflowable）书的目录应是章节文句，不能退化成泛化编号
for (const b of books.filter(x => x.rendition === 'reflowable' && Array.isArray(x.toc) && x.toc.length >= 5)) {
  const meaningful = b.toc.filter(t => /[一-龥A-Za-z]/.test(t.label) && t.label.length >= 4);
  check(`文本型目录含章节文句：${b.title.slice(0, 14)}`, meaningful.length >= 1,
    JSON.stringify(b.toc.slice(0, 3)));
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail ? 1 : 0);

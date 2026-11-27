import fs from 'node:fs';
import path from 'node:path';

const API = process.env.READER_TEST_API || 'http://127.0.0.1:3001/api';
let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
}

const books = await (await fetch(`${API}/books`)).json();
const real = books.filter(b => Array.isArray(b.toc) && b.toc.length > 0);
check('多数书籍有目录', real.length >= 6, `${real.length}/${books.length}`);

for (const b of real) {
  const okShape = b.toc.every(t => typeof t.label === 'string' && t.label.length >= 2 &&
    Number.isInteger(t.chapterIndex) && t.chapterIndex >= 0);
  check(`目录结构合法：${b.title.slice(0, 14)}`, okShape);
  const pageLike = b.toc.filter(t => /^\d+\s*\/\s*\d+$|^\d+\s+of\s+\d+|^--\s*\d+/.test(t.label));
  check(`目录无页码：${b.title.slice(0, 14)}`, pageLike.length === 0, pageLike.map(t => t.label).join(','));
  const inRange = b.toc.every(t => t.chapterIndex < 200);
  check(`章节索引有效：${b.title.slice(0, 14)}`, inRange);
}

// 带真实目录页的书，目录项应是文句而非编号
// 书名会被识别清洗（「围炉夜话-分段-配释文」→「围炉夜话」），改按原始文件名定位
const weilu = books.find(b => (b.file || '').includes('围炉夜话-分段'))
  || books.find(b => b.title === '围炉夜话');
if (weilu) {
  check('围炉夜话目录来自原书文句', weilu.toc.length >= 40 &&
    weilu.toc.slice(0, 5).every(t => t.label.length >= 6 && /[一-龥]/.test(t.label)),
    JSON.stringify(weilu.toc.slice(0, 3)));
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail ? 1 : 0);

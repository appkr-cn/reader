// 书名 / 作者识别单测（纯函数，不依赖服务与数据库）
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parseFileName, extractMetadata, isEditionSegment } = require('../server/src/services/metadata.js');

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
}
function eq(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  check(name, a === e, `${a} ≠ ${e}`);
}

console.log('# 真实文件名');
eq('中文书名带数字', parseFileName('中国历代诗词 330 首.pdf'), { title: '中国历代诗词 330 首', author: '' });
eq('繁体 + 版本说明', parseFileName('圍爐夜話-长文无释文.pdf'), { title: '圍爐夜話', author: '' });
eq('尾部有图版说明', parseFileName('天纪紫微斗数笔记详细有图版.pdf'), { title: '天纪紫微斗数笔记', author: '' });
eq('分段配释文', parseFileName('围炉夜话-分段-配释文.pdf'), { title: '围炉夜话', author: '' });
eq('人名 + 系列之书名', parseFileName('倪海厦人纪系列之针灸教程.pdf'), { title: '人纪系列之针灸教程', author: '倪海厦' });
eq('方括号来源 + 括号版本 + 人名前缀', parseFileName('【电子教材】倪海厦-天纪-天机道（可打印）.pdf'),
  { title: '天纪-天机道', author: '倪海厦' });
eq('同系列第三本', parseFileName('【电子教材】倪海厦-天纪-人间道（可打印）.pdf'),
  { title: '天纪-人间道', author: '倪海厦' });
eq('书名号 + 作者', parseFileName('《小窗幽记》陈继儒.pdf'), { title: '小窗幽记', author: '陈继儒' });

console.log('\n# 常见命名格式');
eq('作者 - 书名', parseFileName('金庸 - 射雕英雄传.epub'), { title: '射雕英雄传', author: '金庸' });
eq('书名 - 作者', parseFileName('射雕英雄传 - 金庸.txt'), { title: '射雕英雄传', author: '金庸' });
eq('显式作者标注', parseFileName('围炉夜话 作者：王永彬.pdf'), { title: '围炉夜话', author: '王永彬' });
eq('尾括号作者', parseFileName('围炉夜话(王永彬).pdf'), { title: '围炉夜话', author: '王永彬' });
eq('朝代标注不当作作者', parseFileName('《小窗幽记》（明）陈继儒.pdf'), { title: '小窗幽记', author: '陈继儒' });
eq('拉丁人名在前', parseFileName('R. K. Narayan - The Guide.pdf'), { title: 'The Guide', author: 'R. K. Narayan' });
eq('拉丁人名在括号', parseFileName('Sapiens (Yuval Noah Harari).pdf'), { title: 'Sapiens', author: 'Yuval Noah Harari' });
eq('数字区间不拆', parseFileName('2023-2024 年度报告.pdf'), { title: '2023-2024 年度报告', author: '' });

console.log('\n# 保守策略（没有证据不猜）');
eq('两段都短时不拆人名', parseFileName('诗经-国风.pdf'), { title: '诗经-国风', author: '' });
eq('英文书名不当人名', parseFileName('The Guide - A Novel.pdf'), { title: 'The Guide - A Novel', author: '' });
eq('英文连字符原样保留', parseFileName('e2e-book.txt'), { title: 'e2e-book', author: '' });
eq('卷标保留在书名里', parseFileName('天纪（上卷）.pdf'), { title: '天纪（上卷）', author: '' });
eq('无人名线索时作者留空', parseFileName('天纪紫微斗数笔记.pdf'), { title: '天纪紫微斗数笔记', author: '' });

console.log('\n# 版本词判定');
check('分段是版本词', isEditionSegment('分段'));
check('长文无释文是版本词', isEditionSegment('长文无释文'));
check('详细有图版是版本词', isEditionSegment('详细有图版'));
check('可打印是版本词', isEditionSegment('可打印'));
check('上卷不是版本词', !isEditionSegment('上卷'));
check('笔记不是版本词', !isEditionSegment('笔记'));

console.log('\n# PDF 内嵌元数据可信度');
const garbageInfo = { Title: 'E:\\xj\\03-11\\北京泛舟横渡书刊发?', Author: 'Administrator' };
eq('拒绝本地路径标题与系统用户名', extractMetadata({ fileName: '围炉夜话-分段-配释文.pdf', pdfInfo: garbageInfo }),
  { title: '围炉夜话', author: '', titleSource: 'filename', authorSource: '' });
eq('拒绝 untitled 与小写用户名', extractMetadata({
  fileName: '《小窗幽记》陈继儒.pdf',
  pdfInfo: { Title: 'untitled', Author: 'xuan' },
  firstPageText: '小窗幽记\n作者：陈继儒',
}), { title: '小窗幽记', author: '陈继儒', titleSource: 'filename', authorSource: 'content' });
eq('可用的内嵌标题优先', extractMetadata({ fileName: '围炉夜话-分段-配释文.pdf', pdfInfo: { Title: '围炉夜话.PDF', Author: '' } }),
  { title: '围炉夜话', author: '', titleSource: 'metadata', authorSource: '' });
eq('乱码标题被拒绝', extractMetadata({
  fileName: '天纪紫微斗数笔记详细有图版.pdf',
  pdfInfo: { Title: '涔剧埐澶? 浞€', Author: 'xuan' },
}), { title: '天纪紫微斗数笔记', author: '', titleSource: 'filename', authorSource: '' });
eq('内嵌标题是垃圾短码时保留文件名', extractMetadata({
  fileName: '倪海厦人纪系列之针灸教程.pdf',
  pdfInfo: { Title: 'P3', Author: 'xuan' },
}), { title: '人纪系列之针灸教程', author: '倪海厦', titleSource: 'filename', authorSource: 'filename' });
eq('内嵌标题与文件名不是同一本书时保留文件名', extractMetadata({
  fileName: '天纪紫微斗数笔记详细有图版.pdf',
  pdfInfo: { Title: '倪海厦《天纪》—人间道01听课笔记' },
}), { title: '天纪紫微斗数笔记', author: '', titleSource: 'filename', authorSource: '' });
eq('文件名是纯编号时采用内嵌标题', extractMetadata({
  fileName: '9787111213826.pdf',
  pdfInfo: { Title: '深入理解计算机系统', Author: 'Randal E. Bryant' },
}), { title: '深入理解计算机系统', author: 'Randal E. Bryant', titleSource: 'metadata', authorSource: 'metadata' });
eq('可信作者优先于文件名猜测', extractMetadata({
  fileName: '金庸 - 射雕英雄传.pdf',
  pdfInfo: { Title: '射雕英雄传', Author: '金庸' },
}), { title: '射雕英雄传', author: '金庸', titleSource: 'metadata', authorSource: 'metadata' });

console.log('\n# 首页文本只采纳明确标注');
eq('作者：X', extractMetadata({ fileName: 'a.pdf', firstPageText: '书名\n作者：吴承恩\n第一回' }),
  { title: 'a', author: '吴承恩', titleSource: 'filename', authorSource: 'content' });
eq('X 著', extractMetadata({ fileName: 'b.pdf', firstPageText: '红楼梦\n曹雪芹 著' }),
  { title: 'b', author: '曹雪芹', titleSource: 'filename', authorSource: 'content' });
eq('竖排单字不猜作者', extractMetadata({ fileName: '倪海厦人纪系列之针灸教程.pdf', firstPageText: '人\n纪\n系\n列\n针\n灸\n篇' }),
  { title: '人纪系列之针灸教程', author: '倪海厦', titleSource: 'filename', authorSource: 'filename' });

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail ? 1 : 0);

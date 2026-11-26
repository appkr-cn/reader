// 批量检测 PDF 文字层质量：只读，不写库
const fs = require('fs');
const path = require('path');
const PDFParse = require('pdf-parse').PDFParse;

const DIR = 'D:/下载/抖音收藏';
const files = fs.readdirSync(DIR).filter(f => f.toLowerCase().endsWith('.pdf'));

function quality(text) {
  const chinese = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  const digits = (text.match(/\d/g) || []).length;
  const readable = chinese + latin;
  const total = text.length || 1;
  const ratio = readable / total;
  const chineseRatio = chinese / total;
  let verdict = 'NO_TEXT';
  if (chinese > 500 && chineseRatio > 0.15) verdict = 'GOOD';
  else if (chinese > 200 && ratio > 0.15) verdict = 'PARTIAL';
  else if (chinese > 30) verdict = 'WEAK';
  return { len: text.length, chinese, latin, digits, ratio: +ratio.toFixed(3), chineseRatio: +chineseRatio.toFixed(3), verdict };
}

(async () => {
  const results = [];
  for (const f of files) {
    const p = path.join(DIR, f);
    const sizeMB = (fs.statSync(p).size / 1024 / 1024).toFixed(1);
    try {
      const buf = fs.readFileSync(p);
      const parser = new PDFParse({ data: buf });
      await parser.load();
      const info = await parser.getInfo();
      const r = await parser.getText();
      await parser.destroy();
      const q = quality(r.text);
      results.push({ file: f, sizeMB, pages: info.pages, ...q });
      console.log(`[${q.verdict}] ${f} | ${sizeMB}MB | ${info.pages}页 | 中文${q.chinese} | 占比${q.chineseRatio}`);
    } catch (e) {
      console.log(`[ERROR] ${f} | ${sizeMB}MB | ${e.message.slice(0, 80)}`);
      results.push({ file: f, sizeMB, verdict: 'ERROR', error: e.message });
    }
  }
  fs.writeFileSync(path.join(__dirname, '..', '..', 'tests', 'fixtures', 'pdf-scan.json'), JSON.stringify(results, null, 2));
  console.log('\n=== 汇总 ===');
  console.log(JSON.stringify(results.map(r => ({ file: r.file, verdict: r.verdict, chinese: r.chinese, pages: r.pages })), null, 2));
})();

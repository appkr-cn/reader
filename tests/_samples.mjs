// 真实 PDF 样本不进仓库：用 READER_SAMPLE_DIR 指向本机存放目录。
// 缺样本时整脚本标记 SKIP 后退出 0，避免新克隆的仓库一跑回归就出现「伪失败」。
import fs from 'node:fs';
import path from 'node:path';

export const SAMPLE_DIR = process.env.READER_SAMPLE_DIR || '';

export function samplePdf(name) {
  if (!SAMPLE_DIR) {
    console.log(`SKIP  未设置 READER_SAMPLE_DIR，跳过依赖真实 PDF 的检查：${name}`);
    process.exit(0);
  }
  const file = path.join(SAMPLE_DIR, name);
  if (!fs.existsSync(file)) {
    console.log(`SKIP  样本不存在：${file}`);
    process.exit(0);
  }
  return file;
}

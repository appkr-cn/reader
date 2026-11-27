const chardet = require('chardet');
const iconv = require('iconv-lite');

/**
 * 文本编码归一
 * ---------------------------------------------------------------------------
 * 中文 TXT 的现实：GB18030（绝大多数）、Big5（港台）、UTF-16LE（记事本另存）、
 * UTF-8（新文件）。只用 `buffer.toString('utf8')` 会让前三种全变乱码。
 *
 * 策略：
 *   1. BOM 优先（UTF-8 / UTF-16LE / UTF-16BE 一望即知）；
 *   2. 无 BOM 时取前 256KB 样本做 chardet 探测；
 *   3. 把「探测结果 + 常见中文编码」都试一遍，用打分挑最好的那个
 *      （U+FFFD 替换符重罚、控制字符罚、CJK 加分）；
 *   4. 只用胜出的编码解码全文一次，避免大文件多次全量解码。
 */

const SAMPLE_SIZE = 256 * 1024;
const FALLBACKS = ['UTF-8', 'GB18030', 'Big5', 'UTF-16LE'];

function decodeWith(buffer, encoding) {
  try {
    if (!encoding || !iconv.encodingExists(encoding)) return null;
    return iconv.decode(buffer, encoding);
  } catch {
    return null;
  }
}

function score(text) {
  if (text == null) return -Infinity;
  const bad = (text.match(/\uFFFD/g) || []).length;
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const ctrl = (text.match(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g) || []).length;
  const ext = (text.match(/[\u3400-\u4dbf\uf900-\ufaff]/g) || []).length; // 生僻扩展区，通常是错码
  return cjk - bad * 50 - ctrl * 5 - ext * 2;
}

function isAscii(buffer, n = 8192) {
  const len = Math.min(buffer.length, n);
  for (let i = 0; i < len; i++) if (buffer[i] > 0x7f) return false;
  return true;
}

// UTF-16 的字节序列里 NUL 占比很高（ASCII 字符每两个字节一个 0x00）
function looksUtf16(buffer) {
  const n = Math.min(buffer.length, 4096);
  if (n < 4) return false;
  let zero = 0;
  for (let i = 0; i < n; i++) if (buffer[i] === 0) zero++;
  return zero / n > 0.2;
}

function decodeText(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) return { text: '', encoding: 'UTF-8' };

  if (buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return { text: iconv.decode(buffer.slice(3), 'utf8'), encoding: 'UTF-8(BOM)' };
  }
  if (buffer[0] === 0xff && buffer[1] === 0xfe) {
    return { text: iconv.decode(buffer.slice(2), 'utf16le'), encoding: 'UTF-16LE' };
  }
  if (buffer[0] === 0xfe && buffer[1] === 0xff) {
    return { text: iconv.decode(buffer.slice(2), 'utf16be'), encoding: 'UTF-16BE' };
  }

  if (isAscii(buffer)) return { text: iconv.decode(buffer, 'utf8'), encoding: 'ASCII' };

  // 样本尾部可能截断一个多字节字符，去掉最后 8 字节避免误判成乱码
  const sample = buffer.length > SAMPLE_SIZE
    ? buffer.slice(0, SAMPLE_SIZE - 8)
    : buffer;

  let detected = null;
  try {
    detected = chardet.detect(sample);
  } catch {
    detected = null;
  }

  const candidates = [];
  if (detected) candidates.push(detected);
  for (const f of FALLBACKS) {
    if (!candidates.some(c => String(c).toLowerCase() === f.toLowerCase())) candidates.push(f);
  }

  // UTF-16 无 BOM 时字节里必有大量 0x00。没有这个特征就不许按 UTF-16 解，
  // 否则一段普通 UTF-8 中文会被解成形似的生僻字（每个字都“有效”，打分反而更高）。
  const utf16Plausible = looksUtf16(sample);
  const filtered = candidates.filter(c => {
    const name = String(c).toLowerCase();
    const isUtf16 = name.includes('utf-16') || name.includes('utf16');
    return !isUtf16 || utf16Plausible;
  });

  let best = null;
  for (const enc of filtered) {
    const text = decodeWith(sample, enc);
    if (text == null) continue;
    const s = score(text);
    // 严格大于：同分时保留先出现的（即 chardet 探测结果优先）
    if (!best || s > best.score) best = { encoding: enc, score: s };
  }

  const encoding = best ? best.encoding : 'UTF-8';
  const full = decodeWith(buffer, encoding);
  if (full == null) return { text: iconv.decode(buffer, 'utf8'), encoding: 'UTF-8' };

  // 全文里仍有大量替换符，说明样本判断失败，退回「替换符最少」的兜底编码
  if ((full.match(/\uFFFD/g) || []).length > 0) {
    let rescue = null;
    for (const enc of FALLBACKS) {
      const t = decodeWith(buffer, enc);
      if (t == null) continue;
      const bad = (t.match(/\uFFFD/g) || []).length;
      if (!rescue || bad < rescue.bad) rescue = { text: t, encoding: enc, bad };
      if (bad === 0) break;
    }
    if (rescue && rescue.bad === 0) return { text: rescue.text, encoding: rescue.encoding };
  }

  return { text: full, encoding };
}

module.exports = { decodeText };

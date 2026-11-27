const path = require('path');

/**
 * 书名 / 作者识别
 * ---------------------------------------------------------------------------
 * 参考实现：
 *  - Calibre-Web `cps/uploader.py#pdf_meta`：XMP 优先 → DocumentInfo 兜底 → 文件名兜底
 *  - calibre `ebook-meta`：格式内嵌元数据优先，缺失才看文件名
 *  - linp1314/reader `docs/architecture.md`：元数据优先级链
 *    「手动修改 > 内嵌 > provider > 文件名」，且文件名切分必须「有证据才切」
 *
 * 本项目实测：中文 PDF 的 Info 字典大量是 `E:\xj\...`、`untitled`、
 * 作者写成 `Administrator`，甚至有 GBK 乱码。因此内嵌元数据必须过可信度过滤，
 * 主要依赖文件名规则，并用首页的「作者：X」做高置信补正。
 *
 * 核心原则（宁漏勿错）：没有明确证据时整串保留为书名、作者留空。
 * 猜错作者会让书归到别人名下，比留空更难发现。
 */

// 常见单姓（含少量复姓首字），用于「这一侧是不是人名」的判断
const SURNAMES =
  '赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨朱秦尤许何吕施张孔曹严华金魏陶姜戚谢邹喻柏水窦章云苏潘葛奚范彭郎鲁韦昌马苗凤花方俞任袁柳酆鲍史唐费廉岑薛雷贺倪汤滕殷罗毕郝邬安常乐于时傅皮卞齐康伍余元卜顾孟平黄和穆萧尹姚邵湛汪祁毛禹狄米贝明臧计伏成戴谈宋茅庞熊纪舒屈项祝董梁杜阮蓝闵席季麻强贾路娄危江童颜郭梅盛林刁钟徐邱骆高夏蔡田樊胡凌霍虞万支柯昝管卢莫经房裘缪干解应宗丁宣贲邓郁单杭洪包诸左石崔吉钮龚程嵇邢滑裴陆荣翁荀羊於惠甄曲家封芮羿储靳汲邴糜松井段富巫乌焦巴弓牧隗山谷车侯宓蓬全郗班仰秋仲伊宫宁仇栾暴甘钭历戎祖武符刘景詹束龙叶幸司韶郜黎蓟薄印宿白怀蒲邰从鄂索咸籍赖卓蔺屠蒙池乔阴郁胥能苍双闻莘党翟谭贡劳逄姬申扶堵冉宰郦雍却璩桑桂濮牛寿通边扈燕冀郏浦尚农温别庄晏柴瞿阎充慕连茹习宦艾鱼容向古易慎戈廖庾终暨居衡步都耿满弘匡国文寇广禄阙东欧殳沃利蔚越夔隆师巩厍聂晁勾敖融冷訾辛阚那简饶空曾毋沙乜养鞠须丰巢关蒯相查后荆红游竺权逯盖益桓公';

const COMPOUND_SURNAMES = [
  '欧阳', '司马', '上官', '诸葛', '慕容', '东方', '皇甫', '尉迟', '公孙', '长孙',
  '宇文', '司徒', '夏侯', '令狐', '独孤', '南宫', '西门', '轩辕', '端木', '百里',
  '呼延', '赫连', '澹台', '公冶', '宗政', '濮阳', '淳于', '单于', '太叔', '申屠',
];

// 版本 / 制作说明：出现在括号里或分隔符后时整段丢弃，不进入书名
const EDITION_WORDS = [
  '电子教材', '电子书', '教材版', '打印版', '可打印', '打印', '高清版', '高清', '超清版', '超清',
  '清晰版', '扫描版', '扫描件', '影印版', '图片版', 'ocr版', 'ocr', '精校版', '精校', '校对版', '校对',
  '修订版', '修订', '增订版', '增订', '完整版', '插图版', '插画版', '有图版', '无图版', '图文版',
  '彩图版', '彩插版', '配图版', '详细有图版', '详细版', '长文版', '长文', '短文', '无释文',
  '有释文', '配释文', '释文版', '释文', '分段版', '分段', '注音版', '白话版', '白话', '全译版',
  '全译', '简体版', '繁体版', '简体', '繁体', '横排', '竖排', '珍藏版', '典藏版', '合集版',
];

// 只用于剥尾部（没有分隔符时），按长度降序匹配
const EDITION_SUFFIXES = [
  '详细有图版', '详细版', '插图版', '插画版', '彩图版', '彩插版', '配图版', '图文版', '有图版',
  '无图版', '高清版', '超清版', '扫描版', '影印版', '图片版', '可打印', '打印版', '精校版',
  '修订版', '增订版', '完整版', '注音版', '白话版', '全译版', '简体版', '繁体版', '珍藏版',
  '典藏版',
].sort((a, b) => b.length - a.length);

// 系列 / 出版方标记：【电子教材】【图灵】……整组丢弃
const SERIES_WORDS = ['电子教材', '电子书', '教材', '丛书', '系列', '套装', '合集', '全集', '精校', '校对', '扫描', '影印', '高清'];

// 朝代标注：（明）（清）……丢弃
const DYNASTIES = ['明', '清', '宋', '唐', '元', '汉', '魏', '晋', '隋', '秦', '周', '民国', '当代', '现代', '战国', '春秋'];

const EDITION_SORTED = [...EDITION_WORDS].sort((a, b) => b.length - a.length);
const EDITION_SET = new Set(EDITION_WORDS);

// ---------------------------------------------------------------- 基础判断

function looksLikeChineseName(input) {
  const s = String(input || '').replace(/\s/g, '');
  if (!/^[\u4e00-\u9fa5]{2,5}$/.test(s)) return false;
  const head2 = s.slice(0, 2);
  if (COMPOUND_SURNAMES.includes(head2)) return s.length >= 3 && s.length <= 4;
  if (s.length < 2 || s.length > 4) return false;
  if (!SURNAMES.includes(s[0])) return false;
  // 名字里出现结构字，基本是书名而不是人名（陈继儒 不含，围炉夜话 首字就不在姓表）
  if (/[记传集篇卷部册版著编译注疏钞稿本史志谱表考略说论序跋例则法诀录阁楼亭台园]/.test(s.slice(1))) {
    return false;
  }
  return true;
}

const LATIN_STOPWORDS = new Set(['the', 'a', 'an', 'of', 'and', 'in', 'on', 'to', 'for', 'with', 'at', 'by']);

function looksLikeLatinName(input) {
  const s = String(input || '').trim();
  if (!s || s.length > 40) return false;
  if (!/^[A-Z][A-Za-z'’.-]*(?:\s+[A-Z][A-Za-z'’.-]*){1,3}$/.test(s)) return false;
  // "The Guide" / "A Brief History" 是书名，不是人名
  if (LATIN_STOPWORDS.has(s.split(/\s+/)[0].toLowerCase())) return false;
  return true;
}

function looksLikePersonName(s) {
  return looksLikeChineseName(s) || looksLikeLatinName(s);
}

// 版本说明段：整段能由版本词拼完，例如「分段」「长文无释文」「详细有图版」
function isEditionSegment(seg) {
  const s = String(seg || '').replace(/[\s\-—_·,，.。:：]/g, '');
  if (!s) return false;
  if (EDITION_SET.has(s)) return true;
  let rest = s;
  let guard = 0;
  while (rest && guard++ < 8) {
    const hit = EDITION_SORTED.find(w => rest.startsWith(w));
    if (!hit) return false;
    rest = rest.slice(hit.length);
  }
  return rest === '';
}

function isGarbled(s) {
  const t = String(s || '');
  if (!t) return true;
  if (/\uFFFD/.test(t)) return true;
  // 乱码里常见问号占位与货币符号（UTF-8 被 GBK 解读的典型产物）
  if (/[?？€]/.test(t)) return true;
  return false;
}

// ---------------------------------------------------------------- 文件名清洗

function stripBracketGroups(name) {
  return name.replace(/[（(【\[〔〈]\s*([^）)】\]〕〉]{1,24})\s*[）)】\]〕〉]/g, (whole, inner) => {
    const t = inner.trim();
    if (!t) return '';
    if (isEditionSegment(t)) return '';
    if (SERIES_WORDS.includes(t)) return '';
    if (DYNASTIES.includes(t)) return '';
    return whole;
  });
}

function stripEditionSuffix(name) {
  let out = name;
  for (let i = 0; i < 4; i++) {
    const hit = EDITION_SUFFIXES.find(w => out.endsWith(w) && out.length - w.length >= 2);
    if (!hit) break;
    out = out.slice(0, -hit.length);
  }
  return out;
}

function normalizeSeparators(name) {
  // 数字区间 2023-2024 不能被拆开
  const masked = name.replace(/(\d)\s*[-—–]\s*(\d)/g, '$1\u0000$2');
  const split = masked.replace(/\s*[—–_|｜]\s*/g, ' - ').replace(/\s*-\s*/g, ' - ');
  return split.replace(/\u0000/g, '-');
}

function tidyTitle(s) {
  return String(s || '')
    .replace(/^[\s\-—_·,，.。:：|]+/, '')
    .replace(/[\s\-—_·,，、:：|]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// ---------------------------------------------------------------- 切分

// 拆成「段 + 段前分隔符」：重建时保留原始分隔符，
// 避免把 `e2e-book` 改写成 `e2e·book`（保真优先，美观其次）
function tokenize(name) {
  const raw = String(name).split(/(\s*[-—–_|｜]\s*)/);
  const out = [];
  for (let i = 0; i < raw.length; i += 2) {
    const text = (raw[i] || '').trim();
    const sep = i === 0 ? '' : raw[i - 1];
    if (text) out.push({ text, sep });
  }
  return out;
}

function rebuild(tokens, texts, dropped) {
  const kept = [];
  tokens.forEach((t, i) => {
    if (!dropped.has(i)) kept.push({ text: texts[i], sep: t.sep });
  });
  return kept.map((t, i) => (i === 0 ? t.text : t.sep + t.text)).join('');
}

/**
 * 「书名 (作者)」：仅在括号里确实是人名时采纳
 */
function extractParenAuthor(name) {
  const m = String(name).match(/^(.*?)\s*[（(]([^）)]{2,40})[）)]\s*$/);
  if (!m) return null;
  const title = m[1].trim();
  const inner = m[2].trim();
  if (!title || !looksLikePersonName(inner)) return null;
  return { title, author: inner };
}

/**
 * 从文件名解析书名与作者。
 * 有证据才切：书名号 / 作者：X / X著 / 尾括号人名 / 一侧像人名且另一侧足够长。
 * 没有证据时整串保留，分隔符也原样保留。
 */
function parseFileName(fileName) {
  const raw = path.basename(String(fileName || ''), path.extname(String(fileName || '')));
  if (!raw) return { title: '', author: '' };

  let name = raw.replace(/\.(pdf|docx?|txt|md|markdown)$/i, '').trim();

  const paren = extractParenAuthor(name);
  if (paren) {
    return { title: tidyTitle(stripBracketGroups(paren.title)), author: paren.author };
  }

  name = stripBracketGroups(name);

  // 显式作者标注优先抽出
  let explicitAuthor = '';
  name = name.replace(/作\s*者\s*[:：]\s*([^\s\-—_|]{2,20})/g, (_m, a) => {
    explicitAuthor = a.trim();
    return ' ';
  });
  name = name.replace(/\s{2,}/g, ' ').trim();

  // 《书名》形态
  const bookMark = name.match(/《([^》]{1,60})》\s*(.*)$/);
  if (bookMark) {
    const title = tidyTitle(bookMark[1]);
    let tail = bookMark[2].trim().replace(/^[\s\-—_·,，、]+/, '');
    let author = explicitAuthor;
    if (!author && tail) {
      const second = tail.match(/^([\u4e00-\u9fa5·]{2,6})\s*(?:著|编著|主编|撰|口述|译)?$/);
      if (second && looksLikePersonName(second[1])) author = second[1];
      else if (looksLikeLatinName(tail)) author = tail;
    }
    return { title, author };
  }

  const tokens = tokenize(name);
  if (!tokens.length) return { title: tidyTitle(raw), author: explicitAuthor };

  // 单段：先剥尾部版本词，再尝试「人名 + X系列之 + 书名」
  if (tokens.length === 1) {
    let title = stripEditionSuffix(tokens[0].text);
    let author = explicitAuthor;
    if (!author) {
      const series = title.match(/^([\u4e00-\u9fa5]{2,3})([\u4e00-\u9fa5]{2,4}系列之?)(.+)$/);
      if (series && looksLikeChineseName(series[1]) && series[3].length >= 4) {
        author = series[1];
        title = `${series[2]}${series[3]}`;
      }
    }
    return { title: tidyTitle(title) || tidyTitle(raw), author };
  }

  // 多段：先标记版本说明段，再找唯一的人名段
  const texts = tokens.map(t => stripEditionSuffix(t.text));
  const dropped = new Set();
  texts.forEach((t, i) => { if (isEditionSegment(t)) dropped.add(i); });
  if (dropped.size && dropped.size === texts.length) dropped.clear();

  let author = explicitAuthor;
  if (!author) {
    const candidates = [];
    texts.forEach((t, i) => { if (!dropped.has(i) && looksLikePersonName(t)) candidates.push(i); });
    if (candidates.length === 1) {
      const idx = candidates[0];
      const restLen = texts.reduce((n, t, i) => (i !== idx && !dropped.has(i) ? n + t.length : n), 0);
      // 两边都太短时不做切分，避免「诗经-国风」被误判成人名
      if (restLen >= 4) {
        author = texts[idx];
        dropped.add(idx);
      }
    }
  }

  const title = tidyTitle(rebuild(tokens, texts, dropped)) || tidyTitle(raw);
  return { title, author };
}

// ---------------------------------------------------------------- 内嵌元数据

const BAD_AUTHORS = /^(administrator|admin|user|owner|unknown|anonymous|author|microsoft|windows|default|pc|root|lenovo|dell|hp)$/i;

// 字符集合 Jaccard 相似度：判断内嵌标题与文件名标题是不是同一本书
function similarity(a, b) {
  const toSet = (v) => new Set(String(v || '').replace(/[\s\p{P}]/gu, '').split(''));
  const A = toSet(a);
  const B = toSet(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  A.forEach((c) => { if (B.has(c)) inter++; });
  return inter / (A.size + B.size - inter);
}

// 文件名标题信息量太低（纯编号 / 通用词）时，才允许内嵌标题接管
function isWeakTitle(t) {
  const s = String(t || '').trim();
  if (s.length < 2) return true;
  if (/^[\d\s._-]+$/.test(s)) return true;
  if (/^(book|document|untitled|scan|img|image|pdf|新建|未命名|扫描件?)\d*$/i.test(s)) return true;
  return false;
}

function usableTitle(s) {
  const t = String(s || '').trim();
  if (t.length < 2 || t.length > 80) return false;
  // 过短的纯英文/编号（P3、v1）基本是排版工具写入的垃圾
  if (t.length < 4 && !/[\u4e00-\u9fa5]/.test(t)) return false;
  if (/[\\/:*?"<>|]/.test(t)) return false;            // 本地路径
  if (/^(untitled|无标题|未命名|新建文档|microsoft word.*|doc\d*)$/i.test(t)) return false;
  if (isGarbled(t)) return false;
  if (BAD_AUTHORS.test(t)) return false;
  return true;
}

function usableAuthor(s) {
  const t = String(s || '').trim();
  if (!t || t.length > 30) return false;
  if (BAD_AUTHORS.test(t)) return false;
  if (isGarbled(t)) return false;
  return looksLikePersonName(t);
}

function fromPdfInfo(info) {
  const rawTitle = String(info?.Title || '').trim().replace(/\.(pdf|docx?|txt|md)$/i, '');
  const rawAuthor = String(info?.Author || '').trim();
  return {
    title: usableTitle(rawTitle) ? tidyTitle(rawTitle) : '',
    author: usableAuthor(rawAuthor) ? rawAuthor : '',
  };
}

// ---------------------------------------------------------------- 首页文本

// 只采纳明确的作者标注，不去猜「第一行是不是标题」——竖排书首页常是单字
function fromContent(text) {
  const lines = String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    .slice(0, 12);

  for (const line of lines) {
    const m1 = line.match(/^作\s*者\s*[:：]\s*([\u4e00-\u9fa5·A-Za-z.\s]{2,20})$/);
    if (m1) return { author: m1[1].trim() };
    const m2 = line.match(/^([\u4e00-\u9fa5·]{2,6})\s*(著|编著|主编|撰|口述)$/);
    if (m2 && looksLikePersonName(m2[1])) return { author: m2[1] };
  }
  return { author: '' };
}

// ---------------------------------------------------------------- 主入口

function extractMetadata({ fileName = '', pdfInfo = null, firstPageText = '', embedded = null, preferEmbedded = false } = {}) {
  const fromName = parseFileName(fileName);
  // embedded：EPUB 的 dc:title / DOCX 的 docProps，和 PDF 的 Info 字典走同一套可信度规则
  const fromInfo = embedded
    ? { title: embedded.title || '', author: embedded.author || '' }
    : pdfInfo ? fromPdfInfo(pdfInfo) : { title: '', author: '' };
  const fromText = fromContent(firstPageText);

  const fallbackTitle = path.basename(fileName, path.extname(fileName)) || '';
  const nameTitle = tidyTitle(fromName.title);
  const infoTitle = tidyTitle(fromInfo.title);

  // 书名：文件名解析结果优先；只有文件名标题是弱信息（纯编号/通用词），
  // 或两者高度相似（同一本书的不同写法）时，才让内嵌标题接管。
  // 中文 PDF 的 Info.Title 常是 `P3`、章节名、别处笔记名，不能无条件相信。
  let title = nameTitle || infoTitle || fallbackTitle;
  let titleSource = nameTitle ? 'filename' : infoTitle ? 'metadata' : 'fallback';
  // EPUB 的 dc:title / DOCX 的 docProps 是书自己的名字，比文件名更权威；
  // PDF 的 Info 字典则常常是垃圾（P3、untitled），仍按文件名优先。
  if (preferEmbedded && infoTitle && !isWeakTitle(infoTitle)) {
    title = infoTitle;
    titleSource = 'metadata';
  } else if (infoTitle && (!nameTitle || isWeakTitle(nameTitle) || similarity(infoTitle, nameTitle) >= 0.5)) {
    title = infoTitle;
    titleSource = 'metadata';
  }
  title = tidyTitle(title);

  // 作者优先级：首页明确标注 > 可信内嵌元数据 > 文件名证据（与 Calibre-Web 的内嵌优先一致）
  const author = (fromText.author || fromInfo.author || fromName.author || '').trim();
  const authorSource = fromText.author ? 'content' : fromInfo.author ? 'metadata' : fromName.author ? 'filename' : '';

  return { title, author, titleSource, authorSource };
}

module.exports = {
  extractMetadata,
  parseFileName,
  fromPdfInfo,
  fromContent,
  looksLikeChineseName,
  looksLikeLatinName,
  isEditionSegment,
  stripBracketGroups,
  stripEditionSuffix,
};

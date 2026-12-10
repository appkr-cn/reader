# 多格式阅读支持设计方案（V1）

目标：在现有「书架 → 阅读页」上支持 **电子书（EPUB 系）/ PDF / 文本（TXT·MD）/ PPT（PPTX）/ Word（DOCX）** 五类源文件，
并针对每类格式采用不同的内容处理方式，而不是把所有文件都硬塞进同一条「抽文本 → 段落」的流水线。

---

## 0 结论先行

| 格式 | 处理方式 | 阅读渲染 | 保真度 | 主要依赖 |
| --- | --- | --- | --- | --- |
| TXT / MD | 编码归一 → 章节切分 / Markdown 转块 | 统一重排引擎 | 文本 + 基本结构 | chardet、iconv-lite、markdown-it |
| EPUB 2/3 | 解包 → OPF/NAV → 每节 XHTML 消毒 → 块模型 | 统一重排引擎 | 文 + 图 + 结构（丢原版式） | @likecoin/epub-ts、jszip、cheerio |
| PDF | 读书签/页数/元数据 → 一律原页渲染（V2 修订） | 固定页 | 原样 | pdfjs-dist、pdf-parse（现有） |
| DOCX | mammoth 转语义 HTML → 块模型 | 统一重排引擎 | 文 + 图 + 表（丢浮动版式） | mammoth、sanitize-html |
| PPTX | 导入时预渲染成 HTML/SVG 幻灯片 | 幻灯片舞台（定宽等比缩放） | 高（形状/图表/图片） | @meshesha/pptxjs |
| CBZ（漫画） | 解包 → 图片序列 | 固定页 | 原样 | jszip |

核心思路：**导入时归一化（服务端一次性做完重活），阅读端只认三种 rendition**：

```
reflowable  重排正文：TXT / MD / EPUB / DOCX
fixed       固定页：所有 PDF / CBZ / 固定版式 EPUB
slides      幻灯片：PPTX
```

> **V2 修订（2026-11-27）**：PDF 不再按「有无文字层」二分重排。
> 原因与完整方案见 `docs/pdf-rendering.md`：带书签的精排 PDF 被重排会丢原版式，
> 而 pdf.js 缺 cMap/标准字体资源时中文汉字整片不绘制。两者都已修复。

这样能复用现有已经打磨好的东西：分页引擎、四套主题、字号/栏宽/页边距、目录侧栏、页眉页脚、进度恢复、
「沉浸只淡出不改尺寸」的规矩。**不为每种格式各写一套阅读器**，只为每类内容设计正确的入口。

---

## 1 支持矩阵（V1 / 后续）

| 类别 | 扩展名 | V1 | 说明 |
| --- | --- | --- | --- |
| 文本 | `.txt` `.md` `.markdown` | ✅ | 补编码探测（GB18030 / Big5 / UTF-16）；MD 保留标题/列表/代码/图片 |
| 电子书 | `.epub` | ✅ | EPUB 2（NCX）与 EPUB 3（nav.xhtml）都走同一套目录解析 |
| 电子书 | `.mobi` `.azw3` | ⏳ P4 | 需要 calibre `ebook-convert` 先转 EPUB；DRM 文件明确拒绝 |
| 电子书 | `.fb2` `.cbz` | ⏳ P4 | FB2 可转块；CBZ 走 fixed（图片序列），实现成本低 |
| PDF | `.pdf` | ✅ | 现有双路径（文字层重排 / 扫描件原页）保留 |
| Word | `.docx` | ✅ | 语义重排；**不还原页眉页脚、文本框、浮动图片** |
| Word | `.doc` | ⏳ P4 | 纯 JS 无可靠解析，需 LibreOffice 转 PDF/DOCX |
| PPT | `.pptx` | ✅ | 预渲染为幻灯片 HTML/SVG |
| PPT | `.ppt` | ⏳ P4 | 同上，需 LibreOffice |
| 其他 | `.xlsx` `.wps` 等 | ❌ | 不在本期范围 |

---

## 2 库选型（GitHub 调研）

### 2.1 结论表

| 用途 | 选型 | 版本 | 许可 | 维护状态 | 结论 |
| --- | --- | --- | --- | --- | --- |
| PDF 渲染 | [pdf.js](https://github.com/mozilla/pdf.js)（pdfjs-dist） | 4.10.38 | Apache-2.0 | 事实标准 | 保留 |
| PDF 文本抽取 | pdf-parse（基于 pdf.js） | v2 | MIT | 可用 | 保留 |
| EPUB 解析（仅服务端） | [@likecoin/epub-ts](https://github.com/likecoin/epub.ts) | 0.7.4 | BSD-2 | 活跃，970+ 测试，Node 端需 linkedom | **采用** |
| DOCX → 语义 HTML | [mammoth](https://github.com/mwilliamson/mammoth.js) | 1.13.0 | BSD-2 | 6.3k★，2026-09 仍在更新 | **采用** |
| PPTX → HTML/SVG | [@meshesha/pptxjs](https://github.com/meshesha/PPTXjs) | 2.0.0 | MIT | v2 TypeScript 重写，Node `renderToHtml` | **采用（导入时预渲染）** |
| ZIP 解包 | [jszip](https://github.com/Stuk/jszip) | 3.10.2 | MIT / GPL-3 双许可 | 稳定 | 采用（取 MIT） |
| XML 解析 | [fast-xml-parser](https://github.com/NaturalIntelligence/fast-xml-parser) | 5.12.1 | MIT | 稳定 | 采用（容器/OPF/核心属性） |
| HTML 解析 | [cheerio](https://github.com/cheeriojs/cheerio) | 1.x | MIT | 稳定 | 采用（XHTML/HTML → 块） |
| Markdown | [markdown-it](https://github.com/markdown-it/markdown-it) | 14.x | MIT | 稳定 | 采用（替换现在的「剥标记」） |
| HTML 消毒 | [sanitize-html](https://github.com/apostrophecms/sanitize-html) | 2.x | MIT | 稳定 | 采用 |
| 编码探测 | [node-chardet](https://github.com/runk/node-chardet) + [iconv-lite](https://github.com/ashtuchkin/iconv-lite) | 2.2.0 / 0.7.3 | MIT | 稳定 | 采用 |

### 2.2 备选与不采用的理由

| 库 | 情况 | 为什么不选 / 何时用 |
| --- | --- | --- |
| [foliate-js](https://github.com/johnfactotum/foliate-js) | 1.15k★，MIT；支持 EPUB/MOBI/KF8/FB2/CBZ/PDF；API 明确自称不稳定，6 个月无提交，无连续滚动 | V1 不引入。它是**纯 JS 读 MOBI/AZW3 的唯一成熟路径**，将来要「不装 calibre 也能读 Kindle 文件」时再评估，作为独立解析器而非主渲染器 |
| [epub.js](https://github.com/futurepress/epub.js) | 7k★，BSD-2，更新节奏慢 | 被同 API 的 epub-ts 取代；只在需要「原生 iframe 排版」时才考虑，而 V1 走拍平 |
| [docx-preview](https://github.com/VolodymyrBaydalka/docxjs) | 2.1k★，Apache-2.0，2026-09 仍在更新；浏览器 DOM 渲染，保真高 | V1 不选：它把 Word 当**固定版式**渲染，和我们的主题/字号/分栏体系冲突。留作 P4「原样模式」开关 |
| [officeparser](https://github.com/harshankur/officeParser) | 8.9.0，MIT；docx/pptx/pdf/odt 抽纯文本 | 只作为解析失败时的兜底抽文本，不作为主路径（会丢结构） |
| PPTXjs v1（jQuery） | 依赖 jQuery / 老式插件 | 不用；v2 已是纯 TS + ESM + Vue 适配 |
| LibreOffice headless | MPL-2.0，外部二进制 | **可选**：`.doc/.ppt` 与 PPTX 渲染兜底。检测不到就给出明确提示，不阻塞主流程 |
| calibre `ebook-convert` | GPL-3，外部二进制（独立进程调用，不链接） | **可选**：MOBI/AZW3/FB2 转换。没装就提示「先转 EPUB」 |

### 2.3 关于 EPUB 库的取舍

`@likecoin/epub-ts` 是 epub.js 0.3.93 的 TypeScript 重写，API 完全兼容，1 个运行时依赖（jszip），
并且提供 `@likecoin/epub-ts/node`（配 linkedom）在服务端解析 metadata / 目录 / 每节 HTML。
我们**只用它的解析能力**，不用它的 iframe 渲染：

- 目录：EPUB3 `nav.xhtml` 与 EPUB2 `NCX` 都由它统一成 `{ label, href }`；
- 章节：`spine` 顺序 + `section.render()` 拿 XHTML 字符串；
- 元数据：`packaging.metadata` 的 title / creator / language；
- 安全：我们拿到 XHTML 后自己做消毒与资源重写，不把未处理内容送进 iframe。

这样 EPUB 与 DOCX 共用同一套「HTML → 块」转换器，阅读体验与 txt 完全一致。

---

## 3 统一内容模型

### 3.1 书级骨架（扩展现有 `skeleton`）

```json
{
  "version": 2,
  "rendition": "reflowable | fixed | slides",
  "metadata": {
    "title": "", "author": "", "format": "epub",
    "sourceType": "epub | docx | pptx | pdf-text | pdf-image | txt | md | cbz",
    "pageCount": 0,
    "layout": { "width": 1280, "height": 720 }
  },
  "toc": [{ "label": "第一章", "chapterIndex": 0, "level": 1 }],
  "sections": [{ "index": 0, "label": "第一章", "size": 5321 }]
}
```

- `rendition` 决定前端用哪个 Surface，不再靠 `sourceType === 'pdf-image'` 猜。
- `layout` 只有 slides / fixed 用得到（幻灯片原始尺寸、页面宽高比）。
- `sections` 继续承担「按需加载 + 进度」的粒度：**一章 = 一节 = 一个进度单元**。

### 3.2 章节内容：块模型（新增 `chapters.blocks`）

`chapters.text` 保留纯文本（搜索 / 兜底 / 重新解析），`chapters.blocks` 存结构化 JSON：

```json
[
  { "t": "h", "level": 1, "text": "第一章 开始" },
  { "t": "p", "html": "正文，含 <em>强调</em> 与 <a href=\"#n1\">脚注</a>" },
  { "t": "img", "src": "/api/books/<id>/asset/img/001.png", "alt": "", "w": 600, "h": 400 },
  { "t": "quote", "html": "引文" },
  { "t": "list", "ordered": false, "items": ["条目一", "条目二"] },
  { "t": "code", "text": "console.log(1)" },
  { "t": "table", "html": "<table>…</table>" },
  { "t": "hr" }
]
```

- 所有 `html` 字段都是**服务端消毒过**的内联片段（只允许 `em/strong/a/br/sub/sup/code/span`）。
- 表格直接存消毒后的 `<table>`，避免为合并单元格设计复杂结构。
- `ArticleBody.vue` 扩展为按块渲染；没有 `blocks` 的旧书继续走现有段落渲染，**向后兼容**。

### 3.3 进度与定位

沿用现有 `progress_chapter` / `progress_offset`，不新增定位体系：

| rendition | 一章是什么 | 页内进度 |
| --- | --- | --- |
| reflowable | 一个章节（EPUB 一个 spine 项 / DOCX 一个标题段） | 现有分页页码 |
| fixed | 一页（扫描页 / 漫画页） | 恒为 1 |
| slides | 一页幻灯片 | 恒为 1 |

好处：翻页、进度条、恢复位置、目录高亮全部不用改。

---

## 4 各格式处理流水线

### 4.1 文本 TXT / MD

```
字节 → 编码探测（chardet）→ iconv-lite 转 UTF-8 → 去 BOM
     → [TXT] 章节正则切分（现有 CHAPTER_RE）/ 超长兜底分块
     → [MD]  markdown-it 渲染 HTML → HTML→blocks
     → blocks + text 入库
```

- 现状问题：`parseTxt` 只在出现 `\uFFFD` 时试 GBK，Big5 / GB18030 / UTF-16 会乱码。改为**先探测再解码**。
- 现状问题：`parseMd` 把 Markdown 标记全部剥掉（代码块、列表、图片都丢）。改为保留结构。
- 目录：TXT 用章节正则；MD 用 `#`/`##` 标题（一级作章，二级作节内小标题）。

### 4.2 EPUB

```
EPUB(ZIP) → container.xml → OPF
  ├─ metadata（dc:title / dc:creator / language）
  ├─ manifest + spine（阅读顺序；linear="no" 跳过）
  ├─ nav.xhtml（EPUB3）或 toc.ncx（EPUB2）→ 扁平化目录 + level
  └─ 逐 spine 项：
       XHTML → 消毒（去 script/iframe/on*/外链）→ 资源重写
       → HTML→blocks（标题/段落/图片/列表/引用/表格/脚注）
       → 图片落 cache/<bookId>/img/…，src 改成 /api/books/<id>/asset/…
```

- **固定版式 EPUB**（OPF `rendition:layout = pre-paginated`，或 spine 项基本只有整页图）→ `fixed`：
  每页导出成一张图（或直接引用包内图），复用扫描件 PDF 的页渲染与缩略图目录。
- **DRM**：加密条目（`META-INF/encryption.xml` 且非字体混淆）直接拒绝，提示「受 DRM 保护，无法解析」。
- 字号/栏宽/主题对 EPUB 同样生效——因为走的是同一个重排引擎。

### 4.3 PDF（保持现有，做两处增强）

1. 目录优先用 PDF 自带 outline（若 `pdf-parse` 拿不到，继续用现有的「第 X 章」启发式）。
2. 文本层质量判定（现有 `assessQuality`）继续决定 `pdf-text` / `pdf-image`；扫描件走原页，
   并保持「每 10 页一个目录段 + 缩略图目录」。

PDF 不重做，避免把已经调好的分页/渲染推翻。

### 4.4 DOCX

```
DOCX(ZIP) → mammoth.convertToHtml({
              convertImage: 写文件到 cache 并返回重写后的 src,
              styleMap: 中文章节标题（标题 1/2、自定义「章」样式）→ h1/h2
            })
          → sanitize-html → HTML→blocks
```

- 标题层级 → 目录；无标题样式时按「分页符 / 连续空行 / 每 ~3000 字」在段落边界切节，避免整本一节。
- 图片：`convertImage` 落地成文件，不塞 base64（否则章节 JSON 巨大）。
- 已知丢失：页眉页脚、文本框、浮动图形、域代码（TOC 域）、复杂分栏。文档里明确写清楚；
  P4 再提供 `docx-preview` 的「原样版式」开关。
- `.doc` 旧格式：不在 V1，提示「请另存为 .docx」。

### 4.5 PPTX

```
PPTX(ZIP) → @meshesha/pptxjs renderToHtml(buffer)
          → { width, height, css, slides: [{ html, notes, hidden }] }
          → 预览图/媒体落地 cache，slide HTML 里的引用重写
          → 存 cache/<bookId>/slides.json（css 只存一份）
          → 每张幻灯片 = 一章（toc = 序号 + 标题）
```

阅读端 `SlidePane`：

- 舞台按 `layout.width/height` 固定比例，`transform: scale()` 等比适配可用区域，永远不变形；
- 一屏一页，`←/→`、底栏「上一页/下一页」翻幻灯片；目录侧栏列「第 N 页 · 标题」；
- 不套用阅读主题（幻灯片自带配色），但外框、页眉页脚、底栏仍用现有外壳；
- 讲解备注（notes）可折叠在页脚下方（可选）。

为什么预渲染而不是客户端实时渲染：导入一次、阅读无数次；客户端不必背 PPTXjs 的解析器与字体测量；
失败也能在导入时立即发现并给出清晰报错。

### 4.6 图片集 / 漫画 CBZ（P4，顺手可做）

`jszip` 列出图片 → 自然序排序 → 每张一页 → `fixed`，复用扫描件 PDF 的页渲染与缩略图目录。

---

## 5 服务端改造

### 5.1 表结构（幂等迁移，沿用现有 ALTER 写法）

```sql
ALTER TABLE books ADD COLUMN rendition TEXT NOT NULL DEFAULT 'reflowable';
ALTER TABLE books ADD COLUMN meta TEXT NOT NULL DEFAULT '{}';   -- 格式特有信息
ALTER TABLE chapters ADD COLUMN blocks TEXT NOT NULL DEFAULT ''; -- 块模型 JSON
```

`source_type` 保留（历史数据 + 现有判断），新增逻辑一律读 `rendition`。

### 5.2 目录与资产

```
server/data/uploads/<bookId>.<ext>        原文件（现有）
server/data/cache/<bookId>/img/...        EPUB / DOCX / PPTX 抽出的图片与媒体
server/data/cache/<bookId>/slides.json    PPTX 预渲染结果
```

- 新增 `GET /api/books/:id/asset/*`：只读 `cache/<id>/`，**规范化路径后校验前缀**，拒绝 `..`；
  按扩展名给 Content-Type，禁止目录列表。
- 删除书籍时同时删 `uploads` 与 `cache`（现有删除逻辑补一行）。
- 体积上限：上传从 80MB 内存改为 **磁盘直存 + 300MB 上限**（PPTX 带视频很容易超）；
  ZIP 解包限制条目数与解压总量（防 zip bomb），与 PPTXjs 的 limits 对齐。

### 5.3 导入识别

```
扩展名（白名单） + 魔数嗅探
  %PDF-            → pdf
  PK\x03\x04       → 解 zip 看 mimetype：application/epub+zip → epub
                     [Content_Types].xml 里有 word/ → docx
                                             ppt/  → pptx
  其他             → txt/md（按扩展名）
```

魔数优先于扩展名，避免「.txt 其实是 docx」这类误判。

### 5.4 元数据

| 格式 | 来源 |
| --- | --- |
| EPUB | OPF `dc:title` / `dc:creator` |
| DOCX / PPTX | `docProps/core.xml` 的 `dc:title` / `dc:creator` |
| PDF | 现有 Info/XMP + 可信度过滤 |
| TXT/MD | 文件名规则（现有） |

全部汇入现有 `metadata.js` 的可信度逻辑，手动改名仍优先（`title_source = 'manual'`）。

---

## 6 客户端改造

### 6.1 渲染路由

`ReaderView` 里把 `isImage` 换成 `rendition`：

| rendition | 组件 | 页眉页脚 | 设置项 |
| --- | --- | --- | --- |
| reflowable | `ReadingSurface` + `ArticleBody`（支持 blocks） | 书名 / 章名，跟随栏宽 | 字号、行距、栏宽、页边距、段距、首行、对齐、主题 |
| fixed | `PdfPagePane`（pdf / cbz / fxl-epub 共用） | 书名 / 页码 | 适应宽度、适应页高、缩放、对比度 |
| slides | `SlidePane`（新增） | 书名 / 幻灯片标题 | 适应宽度、适应高度、缩放 |

### 6.2 目录侧栏

`TocSidebar` 现有 `text` / `image` 两种模式，新增 `slides`（列表：序号 + 标题，可后续加缩略图）。
样式、滚动、高亮逻辑复用，不改结构。

### 6.3 其他

- 导入 `accept` 增加 `.epub,.docx,.pptx`；导入提示按格式给不同文案（「解析 EPUB 结构…」「预渲染幻灯片…」）。
- 书架仍**只显示书名与作者**（既有约定），格式只在「内容管理」里显示，不新增书架字段。
- 阅读页底栏页码文案：slides 用「第 N / M 页 · 幻灯片」，fixed 沿用「源文件」。

---

## 7 安全

| 风险 | 处理 |
| --- | --- |
| 恶意 EPUB/DOCX 内嵌脚本 | 服务端 `sanitize-html` 白名单；块模型只存内联安全标签；前端不用 `v-html` 渲染未消毒内容 |
| EPUB 外链资源（追踪像素） | 重写时只允许包内资源；`http(s)` 外链图片默认丢弃并记录 |
| ZIP bomb / 超大解压 | 条目数 + 解压总量上限（与 PPTXjs 的 `limits` 一致） |
| 路径穿越 | asset 路由 `path.resolve` 后校验必须落在 `cache/<id>/` 内；zip 条目名过滤 `..` 与绝对路径 |
| PPTX 生成 HTML | PPTXjs v2 自身对文本/属性做转义，URL 白名单；我们额外过一遍消毒 |
| 旧格式转换 | 外部进程只读上传文件、输出到临时目录，超时杀进程，不拼 shell 字符串 |

---

## 8 分阶段落地

| 阶段 | 内容 | 状态 |
| --- | --- | --- |
| **P0 地基** | 格式嗅探、`rendition`/`blocks`/`meta` 迁移、磁盘上传、asset 路由与清理、编码探测、块渲染 | ✅ 2026-11-27 |
| **P1 文本 + Word** | markdown-it 出块；mammoth + 图片落地 + 标题目录 | ✅ 2026-11-27 |
| **P2 EPUB** | 自研 OPF/NAV 解析、XHTML 消毒、资源重写、DRM 拒绝 | ✅ 2026-11-27 |
| **P3 PPT** | PPTXjs 预渲染、`SlidePane`、幻灯片目录、翻页 | ✅ 2026-11-27 |
| **P4 扩展** | `.doc/.ppt`（LibreOffice）、MOBI/AZW3（calibre）、DOCX 原样模式、EPUB 原生排版 | ⏳ 未开始 |

每阶段结束都要：`npm run build` 通过 + 隔离库（3102/5175）跑全套 e2e + 该格式真实文件手动走一遍。

---

## 9 测试计划

**固定样本（`tests/fixtures/`）**

- `sample-gbk.txt`（GB18030）、`sample-big5.txt`、`sample.md`（列表/代码/图片）
- `sample.epub`（EPUB3 + nav）、`sample2.epub`（EPUB2 + NCX）
- `sample.docx`（标题/表格/图片/脚注）、`sample.pptx`（文字/形状/图表/图片）
- `sample.cbz`（3 张图）

**断言**

1. 导入后 `rendition` / `format` / 目录条目数正确；
2. 目录点击跳章节、高亮跟随；
3. 分页正文翻页不跳页（reflowable）；幻灯片翻页 = 索引 +1（slides）；
4. 刷新后进度恢复（三种 rendition 各一条）；
5. 图片资源 200 且 Content-Type 正确；越权路径 404；
6. 块渲染：标题/表格/图片/列表都在；
7. 恶意样本：带 `<script>` 的 epub / 同名路径穿越条目被拦。

---

## 10 已确认的取舍（2026-11-27）

按推荐方案执行，三点均已拍板：

1. **EPUB 拍平**进统一重排引擎，不做原生 iframe 排版；P2 优先自研 OPF / NAV 解析，
   `@likecoin/epub-ts` 只作为自研踩到边界时的备选（省 4.7MB 与 linkedom 依赖）。
2. **不引入外部二进制依赖**：V1 只支持 `.docx / .pptx / .epub`，`.doc/.ppt`、MOBI/AZW3 给明确提示，P4 再按需接。
3. **PPTX 导入时预渲染**，客户端只做等比缩放与翻页。

## 11 需要拍板的 3 个点（存档）

1. **EPUB 用「拍平」还是「原生排版」？**
   推荐拍平（本文方案）：与现有主题/字号/分页/进度完全统一，代价是丢原书 CSS 版式。
   原生 iframe 保真但等于维护第二套渲染引擎，且主题注入、页眉页脚、进度都要另做。

2. **是否接受外部二进制依赖？**
   `.doc` / `.ppt` / MOBI-AZW3 没有可靠的纯 JS 方案。
   推荐：V1 只支持 `.docx/.pptx/.epub`，旧格式给明确提示；P4 再按需接 LibreOffice / calibre（可配置路径，检测不到就降级）。

3. **PPTX 预渲染还是客户端实时渲染？**
   推荐导入时预渲染（客户端轻、失败早暴露、阅读一致）。
   代价是导入耗时增加，且 PPTXjs v2 较新，需要真实课件验证形状/图表/中文字体回退。

---

## 12 实施记录

### P0 地基（2026-11-27 已完成）

只改了「进门前」的链路，阅读端行为对旧书零变化。

| 改动 | 文件 | 说明 |
| --- | --- | --- |
| 依赖 | `server/package.json` | chardet 2.2、iconv-lite 0.7.3、jszip 3.10.2、sanitize-html 2.18.2 |
| 格式嗅探 | `server/src/services/detect.js` | 魔数优先：`%PDF-` / `PK` 拆容器（mimetype、`[Content_Types].xml`）/ OLE / RTF；不支持格式给「这是什么、怎么办」的中文说明 |
| 编码归一 | `server/src/services/text-decoder.js` | BOM → 256KB 样本 chardet → 候选编码打分（U+FFFD 重罚）→ 只用胜出编码解全文一次 |
| 块模型 | `server/src/services/blocks.js` | `[{t:'h'|'p'|'img'|...}]`；html 片段一律 sanitize-html 白名单 |
| 表结构 | `server/src/db.js` | `books.rendition / meta`、`chapters.blocks`；`pre-paginated → fixed` 归一 |
| 骨架 | `server/src/services/book.js` | `version: 2`，带 `rendition`；`loadSection` 下发 `blocks` |
| 导入 | `server/src/routes/books.js` | multer 磁盘暂存 + 300MB 上限；按嗅探结果落盘；失败清临时文件；415/422 语义化错误 |
| 资产 | `server/src/routes/books.js` | `GET /api/books/:id/asset/*` 只读 `cache/<id>/`，`path.resolve` 后校验前缀；删书同步删目录 |
| 前端 | `ArticleBody.vue` / `ReadingSurface.vue` / `stores/reader.js` | 优先按 blocks 渲染（旧书回退 body/text）；图片加载后重新分页；`isImageBook` 改为读 `rendition` |

已验证：GB18030 / UTF-16LE 不再乱码；改名成 `.txt` 的 DOCX 能被认出并给出明确提示；
asset 路由拒绝 `..` 与 `%2f` 穿越；删书清理缓存；旧书（无 blocks）渲染与分页不变。

**尚未接入**：EPUB / DOCX / PPTX 的解析（P1–P3）。当前会明确拒绝而不是静默失败。

### P1 文本 + Word（2026-11-27 已完成）

| 改动 | 文件 | 说明 |
| --- | --- | --- |
| 依赖 | `server/package.json` | mammoth 1.13、markdown-it 15.0.3、cheerio 1.2 |
| HTML→块 | `services/html-blocks.js` | 标题/段落/列表/引用/代码/表格/图片统一转块；图片 src 由调用方改写，改写失败整块丢弃；所有 html 片段过消毒白名单 |
| 章节切分 | `services/sections.js` | 以最浅标题层级切章；标题前零散内容够 200 字单独成「前言」；无标题按 ~3000 字在块边界切 |
| DOCX | `services/parsers/docx.js` | mammoth 出语义 HTML；`convertImage` 直接把图片写进 `cache/<id>/img/`；补中英文标题样式与列表样式映射；读 `docProps/core.xml` 取书名作者 |
| Markdown | `services/parsers/md.js` | markdown-it 替换「剥标记」，代码块/列表/表格/外链图片全部保留；相对路径图片（单文件里读不到）直接丢弃 |
| 元数据 | `services/metadata.js` | 新增 `embedded` / `preferEmbedded`：EPUB 与 Office 的内嵌书名优先于文件名，PDF 的 Info 字典仍按原规则 |

### P2 EPUB（2026-11-27 已完成）

自研解析（未引入 `@likecoin/epub-ts`，省 4.7MB 与 linkedom）：

```
ZIP → META-INF/container.xml → OPF（metadata/manifest/spine）
    → 目录：nav.xhtml（EPUB3）→ toc.ncx（EPUB2）→ spine 顺序兜底
    → 每个 spine 项：取 <body> → 消毒 → 相对图片按包内路径解析 → 落 cache → 块模型
    → 一章 = 一个 spine 项
```

- `META-INF/encryption.xml`：只放行 IDPF / Adobe 字体混淆，其余判为 DRM 并拒绝（422）。
- 章名优先用原书目录标签；spine 项开头同名的 `<h1>` 会从正文里摘掉，避免重复。
- 偏离原计划：固定版式 EPUB（pre-paginated）V1 仍按重排处理，整页图以图片块呈现；
  真正的固定页渲染留到 P4。

### P3 PPT（2026-11-27 已完成）

- `services/parsers/pptx.js`：`@meshesha/pptxjs` 的 `renderToHtml` 在导入时把每页渲染成 HTML/SVG，
  合并「基础样式 + 本次生成类样式 + 静态样式表」写成 `cache/<id>/slides.json`
  （`{ width, height, css, slides: [{ html, notes, hidden }] }`），经 asset 路由读取。
- 一章 = 一页幻灯片：目录、进度、翻页、恢复位置全部复用现有机制，`rendition = 'slides'`。
- 页标题取「字号最大的文本段」（标题占位符），比截取整页文本干净。
- 客户端 `SlidePane.vue`：注入一次 CSS、`.pptxjs` 根容器内 v-html、按可用区域等比缩放（上限 1.35×），
  一屏一页；不套阅读主题配色。
- 已知局限：图表为 SVG 近似、SmartArt/艺术字、嵌入字体、动画与切换不还原。

### 测试

| 套件 | 覆盖 | 结果 |
| --- | --- | --- |
| `tests/formats.mjs` | 嗅探 / 编码 / 伪装文件 / EPUB 空白 spine 页 / asset 穿越 / 删书清理 | 26 项 |
| `tests/documents.mjs` | DOCX（标题/列表/表格/图片/元数据）、EPUB（nav/消毒/图片/引用）、MD（代码/表格）、PPTX（页数/尺寸/CSS/HTML） | 41 项 |
| `tests/pdf-kind.mjs` | PDF 统一固定版式、页段目录、书签大纲、页码映射 | 23 项 |
| `tests/reading-v2.mjs` | 文字搭配（三字族切换/持久化）、PDF 大纲/页面双视图、CMap 资源加载 | 27 项 |
| `tests/make-samples.mjs` | 无依赖生成 `sample.docx / .epub / .md / .pptx` | — |
| 回归 | e2e 93、home 43、nav 24、metadata 38、import-quality 12、manage 28 | 全过 |

> `tests/layout.mjs` / `tests/toc.mjs` 依赖旧版种子书库（围炉夜话 / 小窗幽记等），
> 当前书库已不含这些书，未纳入 V2 回归；V2 的 PDF 行为由 `pdf-kind.mjs` 与 `reading-v2.mjs` 覆盖。

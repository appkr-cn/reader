# PDF 导入与渲染设计（V2）

> 版本：v2.0（2026-11-27）
> 关联：`docs/formats.md`（多格式总方案）、`docs/typography.md`（重排正文文字搭配）
> 结论先行：**PDF 一律按原页固定版式渲染，不再抽文本重排；不引入新的解析引擎，
> 把现有 `pdfjs-dist` 与 `pdf-parse` 用对即可。**

---

## 01 用户反馈与根因

| 现象 | 根因 |
| --- | --- |
| 「带章的文件导入后重新排版了，像被当成文本文件」 | V1 用「每页可读字符数 ≥ 30」把 PDF 二分：`pdf-text` 走 `splitChapters` + `layoutChapter` 抽文本重排，`pdf-image` 才按原页渲染。带书签/章节的精排 PDF 有文字层，于是被判成 `pdf-text`，原版式、图表、页码、分栏全部丢失，只剩被重新拼过的段落。PDF 是**固定版式文档**，重排本身就是错误的处理方向。 |
| 「文字较多的连基本页面渲染都有缺失」 | 两层原因。① 文字层 PDF 根本不渲染页面，用户看到的是残缺的重排文本（`layoutChapter` 会剥掉页码/点线/短行，长文里大量行被误判为噪音丢弃）。② 即使走按页渲染的路径，`client/src/lib/pdf.js` 只设置了 `workerSrc`，没有给 `getDocument()` 传 `cMapUrl` / `cMapPacked` / `standardFontDataUrl`。中文 PDF 大量使用预定义 CMap（UniGB-UCS2-H 等）与标准字体数据，pdf.js 拿不到映射表时**汉字整片不绘制**，只剩数字、点线和括号——已在本机《中国历代诗词 330 首》上复现并验证修复。 |

结论：**问题不在「缺引擎」，而在「用错模式 + 少配资源」**。
`pdfjs-dist@4.10` 是 Mozilla 维护的成熟引擎，`pdf-parse@2.4`（底层同样是 pdf.js）提供书签与元数据，
两者都已在依赖里，无需安装新插件或重写渲染器。

---

## 02 方案

### 2.1 服务端：导入时只建骨架，不抽正文

```
PDF 文件
  └─ pdf-parse v2 (PDFParse)
       ├─ getInfo({parsePageInfo:false}) → 真实页数 total、Info 字典、书签 outline
       ├─ getText({first:1})             → 首页文字，仅用于书名/作者识别
       └─ doc.getPageIndex(dest[0])      → 把每条书签解析成 0-based 页码
  └─ 骨架：
       rendition  = fixed
       sourceType = pdf
       pageCount  = total
       sections[] = 每个源页一节（章节索引 === 源页索引）
       toc[]      = 书签大纲；无书签时按每 10 页一组生成页段
       chapters   = 每页一条占位，正文由前端按原文件渲染，不再存抽出的文字
```

关键取舍：

- **不再调用 `getText()` 抽整本**，导入大 PDF 更快、内存更稳，也不会因为抽取质量差而丢内容。
- **不再用 `classify()` 二分**。有没有文字层只影响「能否复制/搜索」，不影响「怎么显示」。
- 书签大纲用 PDF 自带的 outline（比从文本里正则猜「第 N 章」可靠得多）。
  实测《围炉夜话-分段-配释文》228 条书签全部能解析到有效页码；
  《倪海厦人纪系列之针灸教程》1099 条同样可用。同一页的多条书签去重保留第一条；
  **少于 3 条**视为「只有封面书签」，仍回退到页段目录。
- 原文件仍然落 `data/uploads/<id>.pdf`，通过 `GET /api/books/:id/file` 只读供前端渲染。

### 2.2 前端：pdf.js 补齐字体资源

`loadPdfDocument()` 传四项参数：

```js
cMapUrl: '/pdfjs/cmaps/',
cMapPacked: true,
standardFontDataUrl: '/pdfjs/standard_fonts/',
useSystemFonts: true
```

这两份静态资源随 `pdfjs-dist` 安装在 `node_modules/pdfjs-dist/{cmaps,standard_fonts}`，
由 `client/vite.config.js` 的插件提供，**不入库、不复制进仓库**：

- dev：中间件直接从 `node_modules/pdfjs-dist` 读 `/pdfjs/cmaps/*.bcmap` 与 `/pdfjs/standard_fonts/*`
- build：`closeBundle` 把两个目录拷进 `dist/pdfjs/`

缓存策略 `public, max-age=86400`；路径做前缀校验，拒绝 `../` 穿越。

### 2.3 目录侧栏：大纲 / 页面双视图

固定版式 PDF 的目录不再只有缩略图：

- 有 ≥3 条书签 → 默认「大纲」标签，列出原书章节名 + 页码，点击跳到对应源页
- 书签不足 → 默认「页面」标签（缩略图网格），也可切到大纲看页段
- 两个标签都在 `TocSidebar` 内部切换，不改变 `store.gotoChapter()` 的语义（章节索引即页码）

### 2.4 旧书迁移

`server/src/db.js` 启动时把 `format='pdf' AND rendition<>'fixed'` 的旧书一次性迁移：
按已存的 `page_count` 重建「每页一节」骨架、页段目录与占位章节，
把 `rendition` 置为 `fixed`、`source_type` 置为 `pdf`。迁移幂等，只跑一次；
旧书的文字层正文不再使用，但原文件仍在，页面渲染完整。

---

## 03 数据流（不变的部分）

```
书架 → 点封面 → GET /api/books/:id（骨架 + 章节元数据，不回传全文）
             → GET /api/books/:id/file（原 PDF，前端 pdf.js 懒加载）
             → 目录缩略图按需渲染（IntersectionObserver）
             → 翻页 = gotoChapter(页码索引) → PdfPagePane 渲染对应页
             → 进度仍按 chapter/offset 自动保存
```

分页引擎、四套主题、沉浸模式只淡出工具条、页眉页脚占位等规矩全部保持不变。

翻页（`page` / `bookId` 变化）时 `PdfPagePane` 会把 `.pdf-stage` 的 `scrollTop` / `scrollLeft`
归零，视角回到页首；缩放、适应宽度 / 页高切换与 resize **不重置**，避免把读到一半的位置
拉回顶部。专项回归见 `tests/reading-scroll.mjs`，规矩见 `docs/design-system.md` 08.2。

---

## 04 与重排类的边界

| 形态 | 格式 | 字体/字号设置 | 目录 | 正文来源 |
| --- | --- | --- | --- | --- |
| `reflowable` | TXT / MD / EPUB / DOCX | **生效**（见 `typography.md`） | 章节 | 服务端块模型 |
| `fixed` | 所有 PDF | **不生效**（字形来自源文件） | 大纲 / 页面缩略图 | 原文件 canvas |
| `slides` | PPTX | 不生效 | 每页一章 | 预渲染 HTML |

PDF 页面上的字号、字体、行距由 PDF 自身决定，用户想放大请走 `PdfPagePane` 的
「适应宽度 / 适应页高 / ＋ －」缩放与对比度工具，而不是 `Aa` 面板——这与主流 PDF 阅读器一致。

---

## 05 已知限制与后续（P4+）

- 当前只渲染 canvas，**文本层未叠加**：PDF 页内文字暂不可选中/复制/搜索。
  pdf.js 提供 `TextLayer`，后续可在 `PdfPagePane` 叠加一层绝对定位的可选文本（不影响现有翻页逻辑）。
- 书签目标为命名目标（Named Destination）或远程动作的条目会解析失败并被跳过，已有页段目录兜底。
- 表单域、注释、附件、XFA、加密 PDF 不处理。
- 超大页（工程图纸）仍受 canvas 最大尺寸限制，缩放上限 3×。

---

## 06 验收清单

- [ ] 带书签的精排 PDF 导入后 `rendition=fixed`，目录显示原书章节名而非「第 1–10 页」
- [ ] 中文 PDF 页面汉字完整显示，不再只剩数字与点线
- [ ] 纯扫描/无书签 PDF 仍按页显示缩略图目录
- [ ] 章节索引与源页一一对应，翻页、进度恢复、书签跳转正确
- [ ] 旧 PDF 书自动迁移为固定版式，无需重新导入
- [ ] 生产库与隔离库分别验证，构建与既有回归全过

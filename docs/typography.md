# 正文文字搭配设计规范（Typography V2）

> 版本：v2.0（2026-11-27）
> 适用范围：所有**重排类**正文（TXT / Markdown / EPUB / DOCX）以及阅读页UI文字。
> 不适用：PDF 固定版式（原页 canvas 渲染，字形由 PDF 内嵌字体决定，见 `docs/pdf-rendering.md`）、
> PPTX 幻灯片（由预渲染样式决定）。
> 参考：微信读书 / Apple Books / Kindle / 多看阅读 的「字体 + 字号 + 行距 + 栏宽 + 背景」五件套，
> 以及开源阅读器 Readest、Foliate 的 CJK 字体链构造方式（用户字族 → 中文字族 → 平台回退 → 通用族）。

---

## 01 现状与问题

V1 的正文样式散落在 `ArticleBody.vue` 与 `styles/base.css` 里，问题集中在四处：

1. **字体链太短且顺序不友好**：`"Source Han Serif SC", "Songti SC", Georgia, serif`。
   Windows 上若没装思源宋体，会直接落到 `SimSun`（宋体），小字号下发丝化、字面发灰；
   西文字形也被迫走中文字体的西文部分，混排时重心不齐。
2. **一套字体贯穿全部层级**：章标题、小节标题、正文、注释、代码、图注都用同一个字体族和同一个字重，
   层级只靠字号区分，缺少「标题用黑体 / 正文用宋体」这类主流阅读器的对比。
3. **垂直节奏固定值**：段距固定 14px、注释 0.86em、标题 1.5em，字号调到 14px 或 28px 时比例失衡；
   行距只有倍数、字距写死 `0.02em`，中文标题与正文都不够通透。
4. **用户没有字族选择权**：主流阅读器普遍提供「宋体 / 黑体 / 楷体」切换，V1 只有字号和行距。

---

## 02 设计原则

1. **字族分层**：正文衬线、界面无衬线、代码等宽三条独立链；标题借无衬线链制造对比。
2. **CJK 优先保真**：拉丁字体放链首（西文字形先命中），中文字体紧随其后（汉字回退命中），
   最后以 `serif` / `sans-serif` / `monospace` 通用族收尾。
3. **跨字体族回退**：每条链至少覆盖 macOS / Windows / Linux 三套常见中文字体名，
   不依赖单个付费/需另装的字体；`LXGW WenKai`（霞鹜文楷）等社区字体作为「可选增强」而非必需。
4. **相对单位优先**：标题、注释、图注、代码用 `em`；段距、缩进、栏宽继续由用户设置项注入 CSS 变量，
   保证换字号时整体节奏等比缩放。
5. **主题只改颜色，不改字形结构**：四套主题共享同一套字族/字号/字重，
   仅对深色主题的字重与字距做极小的可读性补偿。
6. **默认值要能直接用**：默认 18px / 1.8 / 720px 栏宽 / 2 字符缩进，即中文出版物的常见正文节奏。

---

## 03 字体链（核心交付）

定义在 `client/src/styles/typography.css`，通过 `html[data-font="…"]` 切换。

| 令牌 | 用途 | 字体链（按命中顺序） |
| --- | --- | --- |
| `--font-serif` | **正文默认**（衬线） | `"Iowan Old Style", "Palatino Linotype", "Book Antiqua", Georgia, "Source Han Serif SC", "Noto Serif CJK SC", "Source Han Serif CN", "Songti SC", "STSong", "SimSun", serif` |
| `--font-sans` | 界面 / 标题 / 无衬线正文 | `-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Source Han Sans SC", Inter, sans-serif` |
| `--font-kai` | 楷体正文（可选） | `"Kaiti SC", "STKaiti", "KaiTi", "LXGW WenKai", "FangSong", "Source Han Serif SC", serif` |
| `--font-mono` | 代码 / 等宽数字 | `ui-monospace, "Cascadia Mono", "JetBrains Mono", "SFMono-Regular", Consolas, "Courier New", monospace` |

要点：

- **拉丁在前、CJK 在后**是刻意的：浏览器按字形逐字回退，`Georgia` 有西文字形就用它，
  遇到汉字再回退到思源宋体 / 宋体。这比「先中文字体」的写法混排更整齐。
- Windows 兜底链里 `SimSun` 之前放了 `Source Han Serif SC` / `Noto Serif CJK SC` /
  `Songti SC` / `STSong`，装了思源宋体的机器不会掉到宋体。
- 楷体链把 `LXGW WenKai` 放在系统楷体之后：装了就用开源文楷，没装就用 Windows `KaiTi`。
- **不内嵌 Web Font**：中文全字集动辄 5–20MB，本地阅读器不值得为此牺牲首屏；
  用系统字体链 + 用户可切换字族，是主流阅读器的通用做法。

用户可选项（`store.settings.fontFamily`）：`serif`（宋体，默认）/ `sans`（黑体）/ `kai`（楷体）。

---

## 04 字号与垂直节奏

基准：`--reader-font-size`（用户可调 14–28px，默认 18px），以下全部为相对值。

| 层级 | 字号 | 字重 | 行高 | 字距 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 章标题 `h1` | `1.55em` | 600 | 1.4 | `0.06em` | 居中，无衬线链，与正文形成字族对比 |
| 小节 `h2` | `1.12em` | 600 | 1.5 | `0.03em` | 居中，无衬线链 |
| 正文 `p` | `1em` | 400 | `--reader-line-height`（默认 1.8） | `--reader-letter-spacing`（默认 `0.01em`） | 两端对齐、首行缩进 2 字符 |
| 引用 `blockquote` | `0.95em` | 400 | 1.75 | 同正文 | 左 3px 竖线，次要色 |
| 列表 / 表格 | `0.95em` | 400 | 1.7 | 0 | 缩进 0，表格字号 `0.88em` |
| 图注 / 注释标签 | `0.78em` | 500 | 1.6 | `0.06em` | 次要色，注释标签用主题强调色 |
| 注释正文 | `0.86em` | 400 | 1.75 | 同正文 | 带 2 字符缩进 |
| 代码块 | `0.84em` | 400 | 1.65 | 0 | 等宽链，左对齐 |

节奏规则：

- 段距 `--para-gap` 由设置项注入（默认 14px，约等于 18px 字号下的 `0.78em`），范围 6–30；
  字号变化时由用户自行微调，其他层级全部用 `em` 保持等比。
- 首行缩进 `--indent` 默认 `2em`，用户可关；标题、列表、表格、引用、代码、图注一律 `text-indent: 0`。
- 章标题下 52px 装饰线保留，作为「章节起点」的视觉锚点，不参与字号阶梯。
- `--measure` 默认 720px ≈ 每行 35–40 个汉字；这是中文长文阅读的舒适上限。
- 换页分页逻辑不依赖字体族，但字号改变会触发 `ReadingSurface` 重新测量，已有机制无需改动。

---

## 05 颜色与主题映射

| 主题 | 正文 `--text-main` | 次要 `--text-muted` | 字重补偿 | 字距补偿 |
| --- | --- | --- | --- | --- |
| `eyeCare` 护眼（默认） | `#25312a` | `#7c8a80` | 400 | `0.01em` |
| `sepia` 羊皮纸 | `#4a3b28` | `#8c795c` | 400 | `0.01em` |
| `yabei` 雅黑 | `#e8eaed` | `#a8abb2` | 400（不加重） | `0.015em` |
| `dark` 夜间 | `#d8dce2` | `#8b929d` | 400（不加重） | `0.015em` |

深色主题里**不提高正文 weight**（会糊），只把字距放宽 0.005em 抵消光晕；
标题的 600 在深色下由 CSS 降到 550，避免白字过亮。主题色值仍由 `themes.css` 独占，本文档不新增颜色令牌。

---

## 06 变量清单（落地接口）

```
--font-serif / --font-sans / --font-kai / --font-mono   四条字体链
--reader-font-family      当前正文链（随 data-font 切换）
--reader-font-size        字号（用户设置注入）
--reader-line-height      行高（用户设置注入）
--reader-font-weight      正文字重
--reader-letter-spacing   正文跟踪
--reader-title-size       章标题字号
--reader-title-weight     章标题字重
--reader-title-tracking   章标题字距
--reader-subhead-size     小节字号
--reader-code-size        代码字号
--reader-note-size        注释字号
--reader-caption-size     图注字号
--para-gap / --indent / --measure / --pad-x            沿用现有设置项
```

`applySettings()` 额外写入 `root.dataset.font = settings.fontFamily`，
CSS 用属性选择器把 `--reader-font-family` 指向对应链。旧库没有该设置时回落 `serif`。

---

## 07 设置面板

「Aa 字体与版式」浮层新增第一行 **字体**：`宋体 / 黑体 / 楷体` 三选一，
其余保持原有字号、行距、栏宽、页边距、段距、缩进、对齐、主题。
所有设置继续走 `store.updateSetting()` 即时生效 + 自动保存，不改变分页占位。

---

## 08 验收清单

- [ ] Windows 未装思源宋体时，正文西文走 Georgia、中文走可用衬线，不出现方框/豆腐块
- [ ] 三种字族切换后正文字体链实时变化，章标题始终为无衬线，代码始终等宽
- [ ] 字号 14 / 18 / 28 三档下，标题—正文—注释的比例不失衡，分页重新测量正常
- [ ] 四套主题下正文对比度可读，深色主题不糊字
- [ ] PDF 原页渲染不受字体切换影响（边界隔离）
- [ ] 构建通过，既有阅读/分页/进度/沉浸回归全过

---

## 09 明确不做

- 不打包中文 Web Font（体积与收益不成正比）
- 不做「按语言自动切字体」（本项目书库以中文为主，用户手动切字族足够）
- 不做连字/断字（hyphenation）：中文无需，西文占比低
- 不改动 PDF / PPTX 的字形：它们是固定版式，由源文件自己决定

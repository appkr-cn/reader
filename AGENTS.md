# AGENTS.md — 项目协作规范

## 核心规则（最高优先级）

**每次修改代码之后，必须先自测、跑通所有逻辑的可用性，再回复用户。**

## 工作方式约定
- 先实现核心功能，再优化细节，优先保证能跑通
- 遇到不确定的细节，按最合理的方式实现，在回复里标注即可，不用提前确认
- 不要过度设计，满足当前需求即可，不用提前扩展未来功能
- 小范围改动直接执行，不用先列完整方案等我批准
- 每次修改尽量控制在小范围，不要一次性改动过多文件

不允许在以下状态回复"完成"或"已修改"：
- 代码有语法错误、类型错误或未捕获异常；
- 启动服务失败、接口返回错误；
- 新增/修改的功能没有经过实际调用验证；
- 测试用例失败。

## 自测流程（每次改动后按顺序执行）

1. **静态检查**：前端 `npm run build` 必须通过；后端启动不能报错。
2. **接口冒烟**：启动后端，用脚本或 curl 逐个调用受影响的 API，确认返回预期数据。
3. **端到端逻辑**：对改动涉及的核心流程（导入 → 解析 → 建骨架/目录 → 按需加载正文 → 阅读 → 翻页 → 进度 → 设置主题）实际走一遍，确认可用。
4. **回归确认**：确认未改动的功能没有被破坏（分类排序、侧栏折叠、主题切换、字号行距、进度恢复）。
5. **失败处理**：任何一步失败，先修复再重跑，全部通过后才能向用户汇报。

## 回复要求

- 回复中如实说明本次改了哪些文件、自测执行了哪些命令、结果如何。
- 若项目服务处于运行状态，回复结尾给出本项目可点击的本地地址与局域网地址；若未运行或仍是纯文本/方案阶段，不给任何地址。
- 绝不提供与当前项目无关的服务地址。

## 项目约定

- 前后端分离：`client/`（Vue 3 + Vite）、`server/`（Express + SQLite）。
- 统一中间结构：解析层输出 `{ chapters, toc, sourceType, pageCount }`；
  入库时建骨架 `{ rendition, metadata, toc, sections[] }`，正文落 `chapters` 表作缓存。
- **正文按需加载**：`GET /api/books/:id` 只返回骨架与章节元数据，
  正文走 `GET /api/books/:id/sections/:index`，前端按章节缓存，禁止在详情接口回传全文。
- 目录两种形态：文本型（PDF 有文字层 / TXT / MD）用文本章节目录；
  图片型 PDF 用页面缩略图目录（pdf.js 懒渲染）。两种都只在左侧目录侧栏，正文下方不放缩略图。
- 摘要功能已移除：不要再引入 `summary` 字段、`SummaryPane` 或背景摘录层。
- 主页默认落在「发现」版面（横排书脊）；左侧分类进入该分类的宫格，点封面才进入阅读；
  左上角品牌图标与阅读页「返回」都回到发现主页；
- **导航归属与内容形态必须解耦**：`store.homeNav`（true = 发现主页 `#0 发现` / false = 某分类页）
  是导航位置的唯一来源，决定左侧高亮、面包屑 `.chip-cur`、栏目标题 `.sec-title`；
  `libraryView`（grid 宫格 / discover 书脊）只是「当前导航页里书怎么摆」的纯形态，
  `store.setView()` 切换形态时**绝不触碰** `homeNav` / `_activeCategory`，
  不得跳到「主导航 00 发现」，也不得把「全部书籍」分类页伪装成发现主页；
  只有 `goHome()`（品牌图标 / 左侧 #0 发现 / 阅读页返回）才真正改变导航归属；
- **版式切换只保留底部 `.dock` 一处**：两个按钮叫「宫格 / 书架」（「书架」= 横排书脊陈列，
  纯版式名，不与左侧「发现 / 全部书籍」重名）；区块头 `.sec-head` 只做 `01 CATALOG` 栏目标识，
  不要再放第二组切换（`.view-switch` 已删除）。dock 内版式与工具用 `.dock-sep` 竖线分组；
- **面包屑在所有导航页统一为纯文本位置标签**（`div.home-chip` + `aria-label="当前位置"`）：
  发现页与分类页都不可点、不挂 `goHome()`、无 `title` / hover / cursor 暗示——
  「书斋」是平行主页、不是父级，面包屑「逐级返回」语义不成立；回主页只保留
  左上角品牌图标与左侧 `#0 发现` 两个明确入口。空分类里的「查看全部书籍」链接仍走 `browseCategory(1)`；
- 导入完成后**原地刷新书库、留在当前分类 / 视图**，禁止 `window.location.reload()`
  （整页刷新会把导航状态重置回默认主页）；导入时把当前分类 id 传给后端，让新书落在当前分类；
  阅读页顶部只保留返回、目录与书名，禁止恢复横向书单条（`BookStrip` 已删除）。
- 阅读页顶栏左侧固定 `[←] │ [☰ 目录] 书名`：返回必须用箭头图标
  （`M19 12H6M12 6l-6 6 6 6`），禁止再用九宫格（与目录 ☰ 混淆、语义也不对）；
  返回与目录之间必须有 1px 竖分隔线；目录宽屏带「目录」文字，1024px 以下收成纯图标。
- 沉浸模式（点正文切换）**只允许让工具条淡出，禁止改动任何占位**：顶栏 / 底栏不得再用负 margin
  或 `v-if` 收起，页眉页脚不得 `v-if` 移除；隐藏只用 `opacity: 0` + `pointer-events: none`，
  背景与边框改成透明但宽度保留。否则 `.stage` 高度变化会触发 `ReadingSurface` 重新分页、正文跳页。
  指针贴窗口上 / 下沿临时唤出工具条，同样不许改变尺寸。规矩写在 `docs/design-system.md` 08。
- 阅读页版面是「三段式 + 一整列目录」：`.reader` 的直接子元素只有 `TocSidebar`（256px、整列全高、自己滚动）
  与 `.reader-main`（顶栏 46 / 舞台 / 底栏 60）。目录不得再塞回被顶栏压住的 `.reader-body` 里。
- 舞台就是纸面：`background: var(--bg-paper)` 整幅铺满，正文区禁止再套圆角 / 边框 / 投影的居中卡片
  （会变成深色底上的弹窗，两侧留下大片「桌面」空洞）。书页 `.sheet` 宽度 =
  `--measure + 2 × --pad-x` 居中，`--measure` 就是正文实际行宽；页眉页脚的左右 padding 用 `--pad-x`
  跟随正文，禁止再贴到窗口两端。图片型 PDF 例外，整幅原页不限栏宽。
- **翻页 / 换章后视角一律回到页首**：阅读区滚动容器是复用的 DOM，内容替换不会重置
  `scrollTop`；章节已缓存时正文不塌陷，跳回读过的章节会停在上一章的页尾（实测残留 13427px），
  图片型 PDF 翻页则残留 `.pdf-stage` 的 815px。`ReadingSurface` 在 `section` / `page` /
  `title` / `flow` / `doublePage` 变化时把 `.surface-scroll.scrollTop` 归零，`PdfPagePane`
  在 `page` / `bookId` 变化时把 `.pdf-stage` 的 `scrollTop` / `scrollLeft` 归零；
  **只在换页 / 换章时归零**——`resize`、图片加载、字号 / 栏宽设置、PDF 缩放与适应模式切换
  不重置（不打断正在阅读的位置）。分页模式靠 `translateX` 横向翻页、没有纵向滚动容器，不受影响。
  专项回归 `tests/reading-scroll.mjs`；规矩见 `docs/design-system.md` 08.2。
- 导入链路**魔数优先于扩展名**（`server/src/services/detect.js`）。扩展名只作提示：
  改名成 `.txt` 的 DOCX 必须被识别成 docx 并给出明确说明，不能当 UTF-8 文本读成乱码。
- 任何用户文件的文本解码都走 `server/src/services/text-decoder.js` 的 `decodeText`，
  禁止 `buffer.toString('utf8')` 直接读——GB18030 / Big5 / UTF-16 会整篇乱码。
- 阅读形态只认 `rendition`（reflowable / fixed / slides），禁止再用 `sourceType === 'pdf-image'`
  判断是否按原页渲染；旧值 `pre-paginated` 由服务端归一为 `fixed`。
- 章节正文优先按 `blocks` 渲染，`blocks` 为空才回退 `body` / `text`（旧书兼容）。
  块里的 `html` 字段必须来自服务端 `sanitize-html`，前端不得对未消毒内容用 `v-html`。
- 结构化格式（DOCX / EPUB / MD）统一走 `html-blocks.js → sections.js`：
  先转块、再按标题切章，禁止每个格式各写一套正文结构。
- 所有块里的 `html` 必须经过 `cleanInline` / `cleanBlockHtml`；图片 `src` 只能由
  `ctx.writeAsset` 生成（`/api/books/<id>/asset/…`），不能把包内相对路径直接写进库。
- PPTX 只在**导入时**预渲染（`@meshesha/pptxjs`），产物是 `cache/<id>/slides.json`；
  客户端 `SlidePane` 只做 CSS 注入与等比缩放，**不得**在浏览器里再解析 pptx。
  幻灯片 HTML 必须放进 `.pptxjs` 根容器，否则定位样式不生效。
- 新增阅读形态要同时改三处：`rendition`（服务端归一）、`store.rendition` getter、
  `ReaderView` 的渲染分支与底栏页码文案。
- 新增/修改格式解析，必须补 `tests/make-samples.mjs` 的样本与 `tests/documents.mjs` 的断言。
- 「发现」页书架是**横排底部对齐 + hover 抬起 + 横向滚动**（V5，取代 V4 的定宽裁切）：
  一行 flex `align-items: flex-end`，所有书等宽等高（`--card: clamp(44px, 4.8vw, 66px)`、
  `--shelf-h: 240px`），间距 `--shelf-gap: 3px`（窄屏 2px）——由原 14px / 12px **缩小 80%**；
  **不再叠压**：不要负 margin、`--zi` 递增、`rotateY` 透视、`--depth` 明暗递减或逐本随机高度，
  也不要再引入右侧文字名牌（`.lift` / `.cover-title` 已删除）。
  **不画架面横条**：`.shelf-floor` 元素与样式已删除（用户要求移除书单下方的横条），
  书底只靠 `.shelf-viewport` 的 padding 留白；不要再加回 1px 横向基准线 / 投影底座 /
  伪元素底线，`tests/shelf-lift.mjs` 的 A8 会断言 `.shelf-floor` 数量为 0。
- **书多时横向滚动，不得裁掉首尾**：`.shelf-viewport`（`overflow-x:auto` / `overflow-y:hidden`、
  两端渐隐）包住 `.shelf-track` / `.shelf-row`；row 用 `width: max-content` + `min-width: 100%`，
  书少时 `justify-content: center` 居中，书多时从第一本起排开、可滚到最后一本。
  **滚动条必须隐藏**（`scrollbar-width:none` + `::-webkit-scrollbar{display:none}`）：
  用户明确要求「删除书架中的横条」，书多时的提示只靠两端渐隐；滚动能力保留
  （拖动 / 触控板 / 方向键）。`tests/shelf-lift.mjs` 的 A8b 断言
  `offsetHeight === clientHeight`（滚动条占位为 0）。
  **禁止**再给 row 写 `max-width` 限宽或让 `.shelf` 用 `overflow:hidden` 硬裁
  （18 本时曾左右各裁掉 2–5 本，首尾完全看不见且点不到）；`.shelf` 保持
  `overflow: visible`，裁切只由 `.shelf-viewport` 的滚动容器负责。
- **全套回归前置条件**：跑全套前先清空隔离库（对 `/api/books` 逐本 DELETE），
  否则 `e2e.mjs` 的「空库空态」断言会等 `.empty-title` 超时；`formats.mjs` 靠
  `READER_DATA_DIR` 定位 `cache/`，必须与隔离后端启动时一致（漏设会误查生产
  `server/data/cache` 并留下测试残留目录）。隔离环境统一为
  `READER_TEST_BASE=http://127.0.0.1:5175/`、`READER_TEST_API=http://127.0.0.1:3102/api`、
  `READER_DATA_DIR=<隔离目录>/data`、`READER_DB_PATH=<隔离目录>/reader.db`。
  `tests/motion-effects.mjs` 结束时会把隔离库恢复成 18 本，故**每次全套前都要清库**。
- **回归脚本统一用 `tests/_browser.mjs` 启动浏览器**：不要在各脚本里写死
  `executablePath`（曾硬编码 15 处本机 Edge 路径，别人机器直接跑不起来）。
  该模块按 `READER_BROWSER` → 各平台 Chrome / Edge 常见路径 → Playwright `channel`
  的顺序探测；新脚本一律 `import { launch } from './_browser.mjs'` 后 `await launch()`。
- **真实 PDF 样本不进仓库**：`reading-v2` / `reading-scroll` / `pdf-kind` / `import-quality`
  用 `tests/_samples.mjs` 的 `samplePdf(name)` 取样本，目录由 `READER_SAMPLE_DIR` 指定；
  未设置或文件缺失时脚本打印 `SKIP` 并退出 0。**禁止**再写死 `D:/…` 这类本机绝对路径
  （曾导致换机器后这几个脚本直接报错，而非跳过）。
- `tests/layout.mjs` / `tests/toc.mjs` 是**只读结构诊断脚本**（默认打生产 3001，
  可用 `READER_TEST_API` 指向隔离环境）。断言不得写死特定书名、特定 `rendition` 或
  固定章节数上界：PDF 一律 `fixed`、一源页一节可达数百节，目录分「文本章节 / 页面缩略图」
  两种形态；索引上界取书自身 `chapterCount`，允许少量扉页空章（多数章节有正文即可）。
  `标题非泛化编号` 只对**多章**文档生效：单章且原文无标题的 DOCX 用「第 1 节」兜底是正常结果。
- **下方切换与当前书联动**：`HomePane` 的 `index` 仍是信息区 / 轮播 / 开卷的唯一来源；
  另设 `activeIndex`（初始 `null` = 陈列态），点击书脊 / 箭头 / ← → / 拖动后与 `index` 同步并
  传给 `BookShelf3D`。对应书加唯一 `.current` 标记（四边统一的 1px 荧光描边、不抬书）与
  `aria-selected="true"`，并由 `scrollToIndex()` 滚到视野中央；`role="listbox"` 配
  `aria-activedescendant`。**首屏仍不选中任何书**，交互后才出现标记。
  循环模式下选中不强行居中：书已可见就不动（避免「点了之后整排滑一下」），
  只有切到视口外的书才平滑滚入，见下方 marquee 段。
- **hover lift 增强**：保留 V5 的 `translateY(-20%)` 几何契约（不缩放、不改宽高、
  `focus-visible` 仍只描边不抬书），只叠加 `--app-accent-line` 荧光描边、
  `--app-accent` 顶部高光、加权投影与书脊 `brightness(1.06)` 提亮。
  **只抬指针下的那一本，相邻书保持原位**：不再用 `:has()` 做递减波浪
  （一排书同时位移会盖住当前书，2026-11-28 按需求移除）。
- 交互：**抬起只交给 CSS `:hover` / `:active`**，被指到的那本 `translateY(-20%)`，
  指针丢失立即归位；相邻书不加任何位移与描边；`:focus-visible` 只描边、**不抬书**
  （否则键盘焦点书会与鼠标悬停那本同时抬起）。JS 只做两件事：
  点击书脊 → `emit('select', i)`；横向拖动 > 40px → `emit('step', ±1)`。
  **抬起必须作用在内层 `.spine` 上，不能加在 `.shelf-book` 按钮盒子上**：盒子一起
  translate 时，指针停在书底（抬起 48px ≫ 剩余下沿）会「抬起 → 指针落到书外 → 落下 →
  再进入 → 抬起」无限自激，表现为底部悬停高频抖动（实测）。盒子固定 → 命中区恒等于
  书占的那块地，书底 / 书下方都稳定；投影与描边也随 `.spine` 抬起，不会在原地留影子。
  测试读抬起值一律取 `.shelf-book .spine` 的 computed transform，不要再读按钮本身。
  **拖动阈值**：`|dx| > 12px` 且明显偏横向才进入拖动态，只有真的 `|dx| > 40`
  才吞掉随后的 click（旧版 8px 就吞，手一抖点了没反应，表现为「响应慢」）。
  点击不进入阅读，开书唯一入口是信息区「开始 / 继续阅读」按钮。
- 书脊竖排书名常驻、宽度锁死，防止书名漂移。
  规矩见 `docs/design-system.md` 07 书架版面（V5 可滚动横排）。
- **开卷按钮 border-beam**：`tokens.css` 用 `@property --app-beam-angle` +
  `@keyframes app-beam-spin` 注册可逐帧动画的角度；`HomePane.vue` 的
  `.open-btn::before` 是 `conic-gradient(from var(--app-beam-angle), …)`，
  `::after` 用 `inset: 1.5px` 内衬遮罩只露出 1.5px 荧光光弧。颜色**只取**
  `--app-accent*` / `--app-accent-strong` / `--app-accent-soft`，荧光面积 < 5%，
  不得铺面或改按钮文字；`prefers-reduced-motion` 下 `animation:none; opacity:0`
  回到普通墨底主按钮。按钮仍是「开始 / 继续阅读」唯一开卷入口，文案与点击不变。
- **书架 marquee 循环是帧驱动的，不是 CSS animation**：`.shelf-viewport` 内
  `.shelf-track` 装「真实 `.shelf-row` + 接续副本 `.shelf-row--ghost`」两份等宽行；
  `requestAnimationFrame` 逐帧写 track 的 `translate3d(-offset,0,0)`，offset 推到一行宽时取模
  → 第二行接上，视觉无缝。**必须保持帧驱动**：CSS animation 一旦被移除，transform 立刻归零，
  指针刚碰到书整排就「跳」一下 —— 这正是用户反馈的抖动，不要改回 `@keyframes`。
  条件拆成两层：`marqueeOn`（结构：溢出 && 非 reducedMotion && 非 `navigator.webdriver`，
  决定 ghost 是否挂载）与 `marqueePaused`（hover / focusWithin / `activeIndex != null`，
  只停止累加）。暂停时**位移原地冻结、ghost 不卸载**，恢复时从同一位置继续，全程无跳变。
- **选中时做一次控制权交接**：`handoffToScroll()` 把位移交给 `scrollLeft`
  （transform 归零 + scrollLeft 设同值，视觉零位移），因为 transform 只能单向向左，
  索引靠前的书会被推出视口永久够不着；交接后 `scrollToIndex()` 覆盖整个可滚范围，
  任意书都能带进来。点击时书本就在指针下 → `isFullyVisible()` 为真 → 不滚动、零位移
  （`tests/motion-effects.mjs` 的 D2 断言位移 < 3px）；只有箭头 / 方向键切到视口外才滚。
  `pick(i)` 对已选中的那本幂等，二次点击不重放滚动（D4）。
  **副本行是「可交互的副本」，不再是纯视觉层**（曾设 `inert` + `pointer-events:none`，
  结果从右侧循环出来的书鼠标上去完全没反应）：`.shelf-ghost` 是独立 class、**不进
  `.shelf-book` 计数**、`aria-hidden="true"` 且是 `span` 不可聚焦（不进 a11y 树），
  但必须能悬停抬起、能点选；书脊材质选择器（`.stone .spine` / `.ink .spine`）**必须同时
  覆盖 `.shelf-ghost`**，否则接缝露色差。点选副本走 `pickGhost(i)`：下标与真实行一致，
  只 `emit('select')`、**不 handoff 不滚动**（`ghostPickIndex` 让 `reveal()` 跳过这一轮），
  标记 `.current` 同时打在副本上——否则从副本点选会让整排往回滑一整行。
  `tests/motion-effects.mjs` 的 G 段（须纳入全套回归）用真实鼠标坐标验证副本 hover /
  点选，因为 `locator.hover()` 在循环位移中等不到 stable。
  书少不溢出时保持 V5 居中陈列。
- **自动化控制下关闭无限位移动画**：`navigator.webdriver === true`（Playwright / CDP）
  时不启用 marquee。否则书脊持续位移，Playwright 的 `hover()` / `click()` 永远
  等不到元素 stable，全套回归会卡死；真实浏览器该值为 `false`，用户看到的循环不受影响。
  `.shelf-track[data-looping="true|false"]` 是当前是否在推进的唯一观测点，测试用它而不是
  `is-marquee`（后者只表示结构条件，暂停时依然存在）。
  新增专项 `tests/motion-effects.mjs` 用 `addInitScript` 把该值覆盖为 `false` 来
  验证真实默认动效，**须纳入全套回归**。
- 分类管理只走左下角「管理」入口：导航行是纯选择按钮，**禁止**添加行内「⋯」、
  行内操作条或行内重命名输入（`tests/nav.mjs` 断言 `.cat-more` / `.cat-ops` / `.cat-edit`
  三者都不存在）。默认分类「全部书籍」不可改名或删除；阅读页内容管理浮层只保留书籍操作。
- **浮层必须能点外部关闭**：阅读页「Aa 字体与版式」`.layout-pop`、「⚙ 内容管理」`.manage-pop`、
  侧栏「＋ 新建分类」输入态，三处都遵守「点浮层 / 输入态以外的任何区域即收起」。
  阅读页两个浮层用 `pointerdown`（拖完滑杆不会多出一次 click），触发按钮靠 `.tb-layout` /
  `.tb-manage` 类排除自身；侧栏输入态必须用 `composedPath()` 判断，不能 `e.target.closest`——
  点「＋」时按钮已被 `v-if` 换成输入框，节点脱离 DOM 会误判成外部点击。
  回归脚本 `tests/popover.mjs`（三个区域 + 互斥 + Esc），**不得删除**。
- **站点标识只有一处编辑入口**：`NavManager` 的「SITE / 站点标识」区块，写 `settings.siteName` /
  `settings.siteIcon`（方形 128×128 PNG DataURL，空值用名称首字）。侧栏 `.brand-mark` /
  `.brand-text strong`、`document.title`、`link[rel=icon]` 三处同步由 `stores/reader.js` 的
  `applySite()` 统一处理，禁止在各组件里各写一份。保存走草稿态一次性写回（`store.saveSite`），
  不要逐字 PUT。回归脚本 `tests/site-brand.mjs`。
- **导航管理**：左下角「新建分类」旁的「管理」是唯一入口 → `NavManager.vue`（`Teleport to body` +
  `position: fixed` 浮层），集中做重命名 / 删除 / 上下移 / 新增，每行显示 `N 本`；
  默认分类「全部书籍」不可改名 / 删除 / 移动且固定首位；折叠态给同构图标入口。
  浮层通过 `SideNav` 的 `add / rename / remove / reorder` 事件回到同一批业务逻辑；
  浮层不能放进 `.cat-list` 这类 `overflow` 滚动容器。
  删除的二次确认只在浮层行内做一次，`ReaderView.onRemoveCategory` **禁止**再弹 `window.confirm`。
- **导入先整理、后解析**：右上角导入为 `multiple` 多选；选完文件只打开 `ImportOrganize.vue`
  整理台，**禁止立刻调用 `/api/books/import`**。整理台逐本提供「书名精简重命名 / 作者 /
  归属导航分类 / 推荐语」四个可编辑字段，另有「统一归类 / 追加文件 / 移除文件」；
  只有点 `.org-btn.primary`（确认加入书架）才 `emit('confirm', items)` → `store.importBooks(items)`
  逐本解析。`refineTitle()` 只做保守清理（去扩展名 / 括号注释 / 开头编号 / 版本噪声），
  不改下划线、连字符与中文书名，避免误伤既有识别结果；真正的精简由用户手动完成。
  追加的草稿沿用当前「统一归类」选择，不要退回初始默认分类。
- **批量导入失败清单**：`importBooks()` 逐本 try/catch，单本失败不阻断其余，返回
  `{ total, imported, failed }`；`ReaderView.onImport()` 用 alert 列出失败书目与原因。
  导入提示文案保留「解析 / 骨架」关键词（既有 `import-hint` 断言依赖它）。
- **推荐语**：`books.recommendation` 由导入整理写入，`cleanBook` / 列表 / 详情 / `PUT /books/:id`
  都要带上；`HomePane` 书架信息区把 `.info-reco` 放在 `.info-head` 内、**紧随书名同一行**展示
  （书名在前、推荐语在右，同一基线；`align-items: baseline`，过长各自 `ellipsis` 截断并带
  `title` 全文提示；≤900px 放不下才换行到书名下方），空值不渲染。不要再改回书名 / 作者下方的
  独立引文块（旧的左侧荧光竖线已移除）。宫格卡片与搜索结果仍只呈现书名 + 作者。
- **已有书籍信息编辑**：顶部搜索按钮区（`.home-top`）在 `.search-btn` 右侧并列
  `.edit-btn`（`aria-label="编辑书目信息"`），另在搜索结果行 `.result-item` 内并排
  `.result-edit`，两处都打开 `BookEditor.vue`（`Teleport to body` + `position: fixed` 浮层）。
  编辑台左栏书单可搜索、右栏逐本编辑 `title / author / categoryId / recommendation`；
  每本独立草稿存 `drafts[id]`，可连续改多本后一次保存（`api.books.update`），
  dirty 行标记 `.be-row.dirty`，关闭前 `.be-confirm` 二次确认。保存后走
  `store.refreshBooks()` 只刷新列表与当前书展示字段，**禁止用 `store.init()` 或整页刷新**
  （会把 pane / 导航重置回主页）。`PUT /books/:id` 会把 `title_source` / `author_source`
  置 `manual`，重新识别默认跳过这些书。
  **按导航范围筛选**：`.be-scope` 显示「范围 + 名称 + 本数」；`HomePane` 依 `homeNav` 与
  `activeCategoryId` 传 `scopeCategoryId`（发现主页 / 全部书籍 = `null`，其它分类 = 该 id）
  与 `scopeName`。`BookEditor` 打开时对范围内 id 做快照——改「归属导航」不会让行消失，
  关闭重开才按新分类重算；从搜索结果行进入时把目标书补进快照，保证「点哪本编辑哪本」。
  **未保存关闭**的 `.be-confirm` 主操作必须是「保存并关闭」，另留「继续编辑」「放弃修改」，
  不要把「放弃」做成主按钮导致推荐语误丢。
  **保存回传**：`save()` emit `{ count, ids }`，`HomePane.onEditorSaved` 在
  `refreshBooks()` 后 `select(target)` 把书架选中定位到最后一本被编辑的书，
  推荐语 / 作者 / 书名立刻回传到书架信息区对应位置（`index` 与 `activeIndex` 同步）。
  搜索结果行外层 `.result-item` 承载 hover / 选中态，内层**仍必须是**
  `<button class="result-row">`（`tests/home.mjs` 断言依赖），编辑按钮用 `@click.stop`，
  点它只开编辑台、不进阅读页。专项回归 `tests/book-editor.mjs`，须纳入全套回归。
- **顶栏外链**：`.home-top` 右侧顺序固定为「重新识别 → 搜索 → 编辑书目 → 导入 → 仓库」。
  仓库入口是 `<a class="icon-btn repo-btn">`，地址取自 `HomePane` 里的 `REPO_URL` 常量
  （`https://github.com/appkr-cn/reader`，不带 `.git`），`target="_blank"` +
  `rel="noopener noreferrer"`；图标用实心 GitHub 标记，`.repo-btn svg` 要显式
  `fill: currentColor; stroke: none`，否则会继承线性图标的 `fill: none` 变成空白。
  ≤620px 顶栏放不下时隐藏该入口（`@media` 里 `.repo-btn { display: none }`），
  别为它挤掉导入 / 搜索 / 编辑。回归在 `tests/home.mjs` 里断言地址 / 新窗口 / rel。
- **全局判重（内容哈希）**：唯一判据是上传原始字节的 SHA-256，文件名 / 书名 / 作者 /
  文件大小都不参与判定（实测「清税证明」文件名近似但内容不同，按名字判会误杀）。
  `books.content_hash` / `books.file_size` 由 `/import` 写入，`cleanBook` 带出；
  `db.js` 只建**普通索引**——存量库已有重复组时建 UNIQUE 索引会让后端启动直接失败。
  `routes/books.js` 启动时幂等回填 `content_hash=''` 的老行（读 `uploads/<id>.<format>`），
  不回填则全局判重对存量书无效。`/import` 在解析前算哈希查库，命中返回
  `409 { code:'duplicate', duplicateOf }`，不解析 / 不落盘 / 不写 cache；`force=true` 才放行。
  `POST /books/check-duplicates` 供整理台批量预检，`GET /books/duplicates` 返回存量重复组
  （**必须定义在 `GET /:id` 之前**，否则路径被当成书籍 id）。
- **判重的前端行为**：`ImportOrganize.vue` 用 `crypto.subtle` 逐本算 SHA-256 预检，命中行显示
  `.org-dup`「已存在：《X》」并默认从确认列表排除，可勾「仍要导入」→ 带 `force` 放行；
  `store.importBooks()` 把 409 归入 `skipped` 而非 `failed`，返回 `{ total, imported, skipped, failed }`；
  `ReaderView.onImport()` 汇总「已加入 / 已跳过 / 失败」，**失败清单必须保留「以下未成功」字样**
  （`tests/import-organize.mjs` 断言依赖）。`crypto.subtle` 只在安全上下文可用
  （`127.0.0.1` 可用、局域网 http 不可用），不可用时静默降级，由后端 409 兜底。
- **重复清理入口**：`HomePane` 管理条「找出重复」按 `GET /books/duplicates` 选中每组除最早一本
  外的多余副本（只选当前视图可见的书），复用既有「删除 + 二次确认」流程，**绝不自动删数据**。
  专项回归 `tests/dedupe.mjs`，须纳入全套回归。
- **改导入 UI 流程必须同步 3 个旧 UI 导入脚本**：`tests/e2e.mjs`、`tests/import-quality.mjs`、
  `tests/import-stay.mjs` 的导入步骤都要按「选文件 → 等 `.org-panel` → 点 `.org-btn.primary`
  → 等 `.import-hint` / `.import-overlay` 隐藏」走；新增专项 `tests/import-organize.mjs`、
  `tests/nav-manager.mjs` 一并纳入全套回归。
- 导航折叠态（68px）禁止在 `.cat-list` 内做绝对定位浮层：提示必须 `Teleport to body` +
  `position: fixed`，否则会被滚动容器裁剪、层级压不住正文；折叠态底部也不放带 `border-top` 的常驻横条。
- 书名 / 作者识别统一走 `server/src/services/metadata.js`（规则见 `docs/metadata.md`），
  内嵌元数据必须过可信度过滤与相似度校验；文件名切分「有证据才切」，宁漏勿错。
  手动改名写 `title_source = 'manual'`，重新识别默认跳过，`force: true` 才覆盖。
- 书架上每本书只呈现书名与作者：不显示章数、格式、进度条；进度只体现在
  「开始 / 继续阅读」按钮文案（`docs/design-system.md` 5.9）。
- 主题用 CSS 变量实现，四套主题共用一套组件。
- 全站视觉遵循 `docs/design-system.md`：应用外壳、导航、首页与后续新增模块只使用
  `--app-*` 令牌（`client/src/styles/tokens.css`），荧光绿仅作编号/状态/激活标记；
  阅读器四模式（分页 / 滚动 / 双页 / 图片型 PDF）与四套阅读主题是受保护区，不套用。
- 代码复用优先：内容不同靠数据/props 驱动，禁止因内容差异复制组件。
- 版本号以根 `package.json` 为单一数据源：当前 `1.1.1`（1.1.x 稳定支线）。
  `client/vite.config.js` 用 `define` 注入 `__APP_VERSION__` / `__APP_STAGE__` 供侧栏徽标显示。
- **用户说「打版」时按这个流程走，不能只改版本号**：
  1. 先跑回归（至少 `home` / `shelf-lift` / `motion-effects` / `site-brand` / `nav` / `popover`），
     再对照 `git log` 与工作区 diff，按 `CHANGELOG.md` 顶部「打版规则」判定版本位——
     破坏性变更 → MAJOR，新增功能 / 界面重构 / 默认行为变化 → MINOR，修缺陷 / 样式文案 / 内部重构 → PATCH。
     横跨多档取最高档；纯文档、测试、依赖整理不单独占版本号。
     **版本位由规则判定，不得为了挤进某个号段人为压低或抬高**；只有用户当次明确指定号段才例外，
     且要在该版条目开头标注「本次为指定号段的例外」。`1.1.1` 是至今唯一一次，之后一律按规则定版。
  2. 把 `CHANGELOG.md` 的 `## [未发布]` 改名为 `## [x.y.z] - YYYY-MM-DD`，条目按实际改动写清
     「改了什么、对使用者意味着什么」；再在顶部补一个空的 `## [未发布]`。
  3. 同步 `client/package.json`、`server/package.json`、三个 `package-lock.json`
     （顶层与 `packages[""]` 各一处）、`Dockerfile` 与 `docker-compose.yml` 注释里的镜像标签示例、
     `client/vite.config.js` 注释、本行版本、`README.md` 徽标。
     改完用 `grep -rn "<旧版本>" --exclude-dir=node_modules --exclude-dir=dist .` 确认零残留。
  4. `npm run build` 后打 `v<version>` 附注标签，tag 必须落在打版提交本身，
     不要落在相邻的功能提交上（`v1.1.0-beta.4` 曾错位一格，别重演）。
- **打版提交的 message 写实际内容，禁止只写「打版 x.y.z」**：
  标题形如 `chore(release): 1.2.0 —— 站点标识可配置、书架交互收敛`（破折号后一句话概括本版），
  正文列 3–5 条关键变更，口径与 `CHANGELOG.md` 同一条目一致。
- **部署形态固定为单体单进程**：`client/dist` 由 3001 后端托管，线上只开一个端口；
  数据全在 `server/data`（SQLite + uploads + cache），Docker / 反代必须把它挂成持久卷。
  部署文件：根 `Dockerfile`、`docker-compose.yml`、`deploy/nginx.conf`（`client_max_body_size 320m`、
  `proxy_read_timeout 300s`）、`deploy/ecosystem.config.cjs`（PM2 **单实例 fork**，
  SQLite 单写者禁止 cluster）；完整步骤与故障排查见 `docs/deploy.md`。
  应用本身**没有登录体系**，暴露公网前必须在反代层加 Basic Auth 或限制内网访问。
- 项目根目录：仓库根（clone 后的当前目录）。文档里不写本机绝对路径。

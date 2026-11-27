# 书斋 · 全站配色与模块设计规范

> 版本：v1.0（2026-11-26）
> 色彩与模块语言来源：[Wenku8Reader 项目档案](https://takahoshino.github.io/wenku8reader/)
> 首页版面参考：轻小说文库 App「发现 / 最近更新」页（用户提供截图）
> 适用范围：应用外壳、导航、首页、弹层、以及此后新增的每一个模块。
> **阅读器四套主题与四种阅读模式是受保护区，保持原样，不套用本规范。**

---

## 01 设计定位

**档案感 · 编辑化排版 · 单一高亮。**

整个界面像一张被反复翻阅的档案卡：近白纸底、近黑油墨、发丝分隔线，
信息用等宽字编号（`01 / CATALOG`、`MODULE 03`）建立秩序；
唯一的高亮色是荧光黄绿，它只出现在编号、状态点、激活线和图形标记上，
永远不铺满一块区域。装饰全部由 CSS / SVG 手绘，不使用位图贴图。

三条硬规则：

1. **黑白灰承担 90% 以上的面积**，荧光绿面积不超过 5%。
2. **文字不用荧光绿**；浅底上需要绿色文字时使用 `--app-accent-strong`（#2f9c09）。
3. **圆形只给状态点与头像**；按钮、卡片、标签一律用直角或切角。

---

## 02 色彩系统

### 2.1 日间（默认，对应 `data-ui="light"`）

| 令牌 | 色值 | 用途 |
| --- | --- | --- |
| `--app-bg` | `#f4f5f3` | 页面底色（冷白，带极轻的绿灰倾向） |
| `--app-bg-2` | `#eceee9` | 次级底色、分组条、输入框底 |
| `--app-panel` | `#ffffff` | 卡片、面板、浮层 |
| `--app-panel-soft` | `#fafbf9` | 卡片内分区、悬浮行 |
| `--app-ink` | `#0b0d0c` | 主文字、主按钮底、书封墨色 |
| `--app-muted` | `#545b58` | 正文辅助、说明文字 |
| `--app-dim` | `#868d8a` | 编号、单位、占位、禁用 |
| `--app-line` | `rgba(12,14,13,.13)` | 发丝分隔线、卡片描边 |
| `--app-line-strong` | `rgba(12,14,13,.32)` | 强调描边、四角标记、点状引导线 |
| `--app-line-faint` | `rgba(12,14,13,.06)` | 网格底纹、极弱分隔 |
| `--app-accent` | `#53ff18` | 荧光标记：状态点、编号块、激活指示 |
| `--app-accent-strong` | `#2f9c09` | 浅底上的绿色文字 / 细线（保证对比度） |
| `--app-accent-ink` | `#06120a` | 压在荧光绿上的字色 |
| `--app-accent-soft` | `rgba(83,255,24,.22)` | 激活行底色、轻量高亮 |
| `--app-accent-line` | `rgba(47,156,9,.45)` | 绿色边框、进度线 |

书封材质（首页书架专用）：

| 令牌 | 色值 | 用途 |
| --- | --- | --- |
| `--app-cover-paper` | `#f2f1ec` | 纸白书封 / 书脊 |
| `--app-cover-stone` | `#dfe2dc` | 石白书封 |
| `--app-cover-ink` | `#0b0d0c` | 墨黑书封 |
| `--app-cover-ink-text` | `#f1f3f2` | 墨黑书封上的字 |

### 2.2 夜间（对应 `data-ui="dark"`）

| 令牌 | 色值 | 说明 |
| --- | --- | --- |
| `--app-bg` | `#0a0b0b` | 近黑 |
| `--app-bg-2` | `#0f1111` | 分区底 |
| `--app-panel` | `#121414` | 卡片 / 面板 |
| `--app-ink` | `#f1f3f2` | 主文字 |
| `--app-muted` | `#99a09e` | 辅助文字 |
| `--app-dim` | `#626966` | 编号 / 占位 |
| `--app-line` | `rgba(255,255,255,.12)` | 发丝线 |
| `--app-line-strong` | `rgba(255,255,255,.26)` | 强调线 |
| `--app-accent` | `#53ff18` | 高亮 |
| `--app-accent-strong` | `#53ff18` | 暗底可直接用荧光绿作文字 |
| `--app-accent-soft` | `rgba(83,255,24,.14)` | 激活底 |

### 2.3 主题切换规则

应用外壳的明暗**跟随阅读主题**，但不复用阅读主题的颜色：

```
阅读主题 eyeCare / sepia  →  data-ui="light"
阅读主题 yabei / dark     →  data-ui="dark"
```

实现位置：`client/src/stores/reader.js` 的 `applySettings()`。
阅读器内部仍使用自己的 `--bg-page / --text-main / --accent` 等旧令牌，
两套变量互不覆盖，保证四种阅读模式的排版与配色零改动。

### 2.4 用色配比

```
页面底 / 面板       ~70%
近黑文字 / 墨块     ~20%
发丝线与灰阶        ~7%
荧光绿              ≤ 5%
```

荧光绿的正确用法：`01` 编号方块、激活分类左侧竖线、状态圆点、
进度条、书脊上的小方块、焦点框。错误用法：整块绿色按钮、绿色标题、绿色正文、
绿到黑的渐变。

---

## 03 字体与排版

### 3.1 字族

| 用途 | 令牌 | 字体栈 |
| --- | --- | --- |
| 界面 / 标题 | `--app-sans` | Inter → SF / Segoe → PingFang SC → Microsoft YaHei |
| 编号 / 标签 / 数据 | `--app-mono` | Cascadia Mono / SF Mono / Consolas / JetBrains Mono |
| 阅读正文（受保护） | 原样 | Source Han Serif SC / Songti SC |

不加载网络字体，全部走系统栈，保证离线可用。

### 3.2 字号阶梯

| 名称 | 字号 / 行高 | 字重 | 用法 |
| --- | --- | --- | --- |
| 展示标题 | 34–44 / 1.08 | 800 | 首页书名、空态大标题 |
| 区块标题 | 22–26 / 1.2 | 700 | 「最近更新」「分类名」 |
| 卡片标题 | 15–17 / 1.35 | 600 | 书名、模块名 |
| 正文 | 13–14 / 1.7 | 400 | 说明、摘要 |
| 辅助 | 11–12 / 1.6 | 400 | 作者、章节数、状态 |
| 微标签 | 9–10 / 1.4 | 500 | `01 / CATALOG`、`NO.001`、`FILE` |

微标签统一：**等宽、大写、字距 0.18em、颜色 `--app-dim`**。
中文标签不强制大写，但保留字距。

封面行动条（「开始 / 继续阅读」）是卡片唯一的行动文字，不按微标签处理：等宽、700、字距 0.09em，
字号随封面宽度等比缩放 —— `clamp(11.5px, 6.3cqw, 13.5px)`（卡片为 inline-size 容器），
窄封面不低于 11.5px，常规 204px 封面约 12.9px，宽封面封顶 13.5px；条高 34–38px。禁止再回到 9px 级别。

### 3.3 排版细节

- 数字全部使用 `font-variant-numeric: tabular-nums`。
- 编号格式固定为两位：`01`、`02` …；书号格式 `NO.001`。
- 中英混排时英文在前：`01 / CATALOG`、`READING ARCHIVE`。
- 标题左对齐，不使用居中大标题（首页书名除外，跟随参考图居中偏左的编辑式排版）。

---

## 04 空间、边框、阴影

| 项目 | 规范 |
| --- | --- |
| 间距基数 | 4px；常用 8 / 12 / 16 / 24 / 32 / 48 / 64 |
| 内容最大宽度 | 1180px，超出后左右留白 |
| 卡片圆角 | `--app-radius: 3px`；需要强调时用切角 |
| 切角 | `--app-cut: 10px`，右上角切 45°（`.app-cut`） |
| 描边 | 统一 1px，颜色 `--app-line`；悬停升为 `--app-line-strong` |
| 阴影 | 只给浮层与抬起的书封，使用 `--app-shadow`；平面卡片不用阴影 |
| 分割 | 优先 1px 实线；次级信息用点状引导线 `.app-dots` |

**禁止**：大圆角胶囊（状态标签除外）、彩色投影、玻璃拟态大面积模糊、
超过 24px 的圆角卡片。

---

## 05 模块模板

### 5.1 区块头（所有新模块必须使用）

```
[01]  CATALOG ······································  操作
最近更新
```

```html
<header class="sec-head">
  <span class="sec-idx">01</span>
  <span class="app-label">CATALOG</span>
  <span class="app-dots"></span>
  <button class="sec-act">…</button>
</header>
<h2 class="sec-title">最近更新</h2>
```

- 编号方块：荧光绿底 + 墨色等宽数字，24×24。
- 英文标签与点线同一基线，点线吃掉剩余宽度。
- 标题另起一行，字号 22–26，紧贴编号下方 10px。

### 5.2 卡片

- 白底、1px 发丝边、3px 圆角、无阴影。
- 悬停：边框转 `--app-line-strong`，整体 `translateY(-2px)`，右上角出现绿色 6×6 方块。
- 可选四角标记 `.app-corners`，用于「当前」「进行中」等需要被框住的内容。
- 卡片内边距 18–24px；标题与元信息之间 8px；元信息用 11px `--app-muted`。

### 5.3 按钮

| 类型 | 样式 |
| --- | --- |
| 主按钮 | 墨黑底、纸白字、右上切角；悬停底色转 `#1a1d1b`，右侧箭头右移 2px |
| 次按钮 | 透明底、1px 发丝边、墨色字；悬停边框加深 |
| 图标按钮 | 28–32px 方形，1px 边，图标 1.5px 线宽 |
| 文本按钮 | 无边框，`--app-muted`，悬停转墨色并出现 1px 下划线 |
| 危险 | 仅文字转 `#b3261e`，不填充红色 |
| 主按钮（开卷） | 墨黑底主按钮叠加 **border-beam**：1.5px 荧光光弧沿内缘循环，见 6.2 |

所有按钮必须有 `:focus-visible` 绿色描边（`.app-focus` 或全局 button 规则）。

**开卷按钮的 border-beam**：`.open-btn` 用 `position:relative; isolation:isolate`，
`::before` 铺 `conic-gradient(from var(--app-beam-angle), …)`（角度由 `tokens.css`
的 `@property --app-beam-angle` + `@keyframes app-beam-spin` 驱动，3.6s 匀速），
`::after` 用 `inset:1.5px` 墨底内衬遮住中间，只留 1.5px 光弧。颜色只用
`--app-accent*` / `--app-accent-strong` / `--app-accent-soft`，荧光面积 < 5%，
不做整块绿按钮、不写绿字。`prefers-reduced-motion` 下 `animation:none; opacity:0`，
回到普通墨底主按钮。文字、切角、箭头位移、`focus-visible` 描边全部不变。

### 5.4 标签 / 状态

- 标签：1px 边、2px 圆角、10px 等宽字、6px 8px 内边距。
- 状态点：6px 实心圆，阅读中 `--app-accent-strong`，未读 `--app-dim`。
- 不使用彩色底标签；需要强调时用墨底白字。

### 5.5 弹层

- 遮罩：`--app-backdrop` + `backdrop-filter: blur(6px)`。
- 面板：`--app-panel`、1px 边、切角、`--app-shadow`。
- 打开动画：`opacity 0→1` + `translateY(8px)→0`，280ms `--app-ease-out`。

### 5.6 空态

- 大幅留白 + 一个手绘几何标记（书脊线 / 圆环 / 网格）。
- 一句等宽说明 + 一个主按钮。
- 不使用插画位图。

### 5.7 侧栏分类管理

分类的重命名、排序、删除**统一在左侧导航完成**，不再放进阅读页的内容管理浮层。

| 状态 | 表现 |
| --- | --- |
| 静默 | 分类行只显示编号 + 名称 |
| 悬停 / 聚焦 | 行尾淡入「⋯」（0.16s），默认分类「全部书籍」不出现该入口 |
| 点「⋯」 | 在**列表流内**向下展开操作条：`重命名` `删除` ｜ `↑` `↓` |
| 重命名 | 整行替换为输入框，边框 `--app-accent-line`，Enter 保存 / Esc 取消 / 失焦保存 |
| 删除 | `confirm` 文案必须写明书籍去向（移到「全部书籍」，文件不删） |

硬约束：

- 操作条必须留在 `.cat-list` 的文档流里，**禁止做成绝对定位浮层**——列表有 `overflow-y: auto`，浮层会被裁掉。
- 排序复用 `PUT /categories/reorder`，成功后以服务端顺序重绘，不做本地乐观更新。
- 点击操作条以外区域自动收起。

左下角「新建分类」旁的「管理」是**集中管理入口**（`NavManager.vue`）：一个
`Teleport to body` 的居中浮层，一览所有分类，逐行提供 `重命名 / 删除 / ↑ / ↓`，
行尾显示 `N 本` 藏书数，底部可新建分类。它与分类行的「⋯」行内操作条复用同一批事件，
只是聚合视图，不另写业务逻辑。

| 约束 | 说明 |
| --- | --- |
| 默认分类 | 首行固定「全部书籍」，标「默认」标签，不提供重命名 / 删除 / 上下移 |
| 删除确认 | 行内二次确认，文案写明该分类 `N 本书会移到「全部书籍」` |
| 排序 | 默认分类固定首位，`move()` 的目标下标不得小于 1 |
| 折叠态 | 68px 折叠栏给同构图标入口，浮层仍 Teleport 到 body，不被裁剪 |
| 浮层 | `position: fixed` + `backdrop-filter`，不能放进 `.cat-list` 等滚动容器 |

### 5.8 折叠态浮层

折叠导航只有 68px 宽且 `overflow: hidden`，任何 `position: absolute` 的下拉或提示都会被裁剪、层级也会被正文盖住。

- 折叠态的分类名提示必须 `Teleport to body` + `position: fixed`，锚点取**侧栏右边线**而不是按钮边线（间距 12px）。
- 层级固定 `z-index: 9999`，并加 `pointer-events: none`，不拦截点击。
- 折叠态底部不放常驻的 `border-top` 横条；新建入口作为列表内的普通图标项，与其它图标同构，点击后展开侧栏并聚焦输入。
- 滚动、切换、失焦时立即隐藏提示。

### 5.9 书架信息层级

书架上每本书**只呈现两个字段**：书名、作者。章数、格式、阅读进度、重排方式一律不进卡片或信息区。

| 位置 | 内容 |
| --- | --- |
| 宫格卡片 | 封面（含 `NO.00X` 索引）+ 书名 + 作者；悬停浮出「开始 / 继续阅读」 |
| 发现页信息区 | `NO.00X` 索引 + 书名 + 作者 + **推荐语（有则显示）** + 阅读按钮 |
| 搜索结果 | 书名 + 作者 |

- 阅读进度只体现在按钮文案（「继续阅读」/「开始阅读」），不再画进度条。
- 推荐语是批量导入整理台里手填的「备注 / 推荐理由」，只在**书架模式的信息区**展示：
  紧跟作者之后、`.open-btn` 之前，用 `.info-reco`（左侧 2px 荧光竖线 + 引号 + 衬线正文）；
  空值整段不渲染。宫格卡片、书脊、搜索结果都不带推荐语，避免破坏「只呈现书名 + 作者」。
- 批量导入整理台（`ImportOrganize.vue`）：选完多个文件先逐本整理，确认后才解析入库；
  每行四个字段（书名 / 作者 / 归属导航 / 推荐语）+ 统一归类 / 追加 / 移除，
  主按钮 `.org-btn.primary` 文案带待导入本数。
- 悬停行动条字号按封面宽度等比缩放（见 3.2），与下方 13–14px 书名形成同一视觉重量，不做微标签尺寸。
- 作者缺失时显示「未署名」，不留空行。
- 索引编号（`NO.001`）属于书架索引，不算书籍信息，可保留。

### 5.10 导入判重与重复清理

全局判重只认**原文件内容哈希**，不认文件名、书名或大小：同一本书改名、换扩展名、
归到别的分类都算重复；同名但内容不同的两份文件必须都能入库。

| 位置 | 呈现 |
| --- | --- |
| 整理台重复行 | `.org-dup`：荧光左竖线 +「已存在」标签 + 库内已有书名 / 原文件名 +「仍要导入」勾选 |
| 整理台头部 | 「检测到 N 本已存在」，确认按钮只计未重复的本数 |
| 导入结束汇总 | 「已加入 X / Y 本 · 已跳过 N 本重复 · 失败 K 本」，跳过与失败分开列 |
| 书架管理条 | 「找出重复」→ 选中多余副本 → 复用「删除 + 二次确认」，保留每组最早一本 |

- 预检是提示级：接口不可用或 `crypto.subtle` 不可用（非安全上下文）时静默降级，
  后端 `/import` 的 409 仍会拦住并归入跳过清单，不会出现「重复书悄悄入库」。
- 清理入口只做选中，不做自动删除；跨分类的副本不在当前视图时提示到「全部书籍」页再试。

### 5.11 已有书籍信息编辑（顶部搜索区）

「已在书架上」的书同样要能改推荐语、作者等，入口放在顶部搜索按钮区，不新增第二个管理页。

| 位置 | 呈现 |
| --- | --- |
| 顶部工具区 | `.search-btn` 右侧并列 `.edit-btn`（铅笔图标），`aria-label="编辑书目信息"` |
| 搜索结果行 | `.result-item` 右侧并排 `.result-edit`（✎），点它只开编辑台、不进阅读页 |
| 编辑台浮层 | `BookEditor.vue`：左栏书单（可搜索）+ 右栏四字段表单；`Teleport to body` + `position: fixed` |
| 范围筛选 | 左栏按打开时所在导航过滤：`.be-scope` 显示「范围 + 名称 + 本数」，主页 = 全部书单，分类页 = 该目录下的书单 |
| 未保存状态 | dirty 行右侧荧光圆点 `.be-row.dirty`；关闭前 `.be-confirm` 二次确认，主操作是「保存并关闭」 |
| 保存按钮 | 「保存修改（N）」显示本次待落库本数，无改动时禁用 |

- 四字段与导入整理台一致：书名 / 作者 / 归属导航 / 推荐语；归属导航含「未分类」，
  排除「全部书籍」（它是视图不是容器）。
- 每本独立草稿，切书不丢改动；可连续改多本后一次逐本 `api.books.update` 保存。
- **按范围筛选**：`scopeCategoryId` / `scopeName` 由 `HomePane` 依据 `homeNav` 与
  `activeCategoryId` 计算——发现主页与「全部书籍」传 `null`（全部书单），其它分类传该 id。
  `BookEditor` 在打开时对范围内 id 做**快照**：编辑台里改「归属导航」不会让行突然消失，
  关闭重开才按新分类重算；从搜索结果行进入时把目标书补进快照，保证「点哪本编辑哪本」。
- **保存并关闭**：未保存关闭时 `.be-confirm` 的主操作是「保存并关闭」（先 `save()` 成功
  再关），另留「继续编辑」与「放弃修改」，避免把保存误点成放弃导致推荐语丢失。
- **回传定位**：`save()` emit `{ count, ids }`，`HomePane.onEditorSaved` 在
  `store.refreshBooks()` 后 `select(target)` 把书架选中定位到最后一本被编辑的书，
  推荐语 / 作者 / 书名立刻出现在信息区对应位置（`index` 与 `activeIndex` 同步）。
- 保存后只 `store.refreshBooks()` 刷新列表与当前书展示字段，不重置 `pane` / 导航 / 阅读位置；
  书架信息区的 `.info-reco` 随之即时更新，清空推荐语则整段消失。
- `PUT /books/:id` 会把手动改过的 `title_source` / `author_source` 标为 `manual`，
  「重新识别」默认跳过，避免用户改的书名被自动覆盖。
- 搜索结果行结构：外层 `.result-item` 承载 hover / 选中态，内层保持
  `<button class="result-row">`（既有回归断言依赖），编辑按钮 `@click.stop`。
- 编辑台与整理台、导航管理共用同一套浮层视觉：`--app-backdrop` 遮罩 +
  `--app-panel` 面板 + `.esc-btn` + 底部主按钮 `.app-cut`，不另起一套配色。

---

## 06 动效规范

| 场景 | 时长 / 曲线 |
| --- | --- |
| 悬停、颜色变化 | 160–200ms `ease` |
| 卡片抬起、按钮位移 | 220ms `--app-ease` |
| 首页区块入场 | 550ms `--app-ease-out`，逐块延迟 60–80ms |
| 横排书脊 hover 抬起 | 240ms `--app-ease-out`，只对该书 `translateY(-20%)`；指针移开立即归位，不改宽高 |
| 开卷按钮 border-beam | 3.6s linear infinite，1.5px 内缘光弧循环，见 6.2 |
| 书架 marquee 循环 | `max(24s, 本数 × 2.4s)` linear infinite，仅书多溢出且陈列态时，见 6.3 / 07 |
| 当前书切换滚动 | `scrollTo()` smooth 把 `.shelf-viewport` 滚到当前书居中；只在 `activeIndex` 变化时触发 |
| 弹层 | 280ms `--app-ease-out` |
| 翻页（阅读器） | 分页算法不改；只重置滚动位置回页首，见 08.2 |

- 只动 `transform / opacity / color / border-color`，不动宽高引发重排。
- 尊重 `prefers-reduced-motion`，关闭入场与位移动画。
- 无限位移动画（marquee）只在陈列态运行，任何交互立即暂停；自动化控制下关闭，见 6.3。

### 6.1 招牌效果清单

1. **底纹网格**：56px 网格 + 顶部径向淡出，只铺首页与空态。
2. **编号方块**：荧光绿 24×24，压在区块头左侧。
3. **点状引导线**：`radial-gradient` 1px 点，连成虚线。
4. **横排书脊书架**：等宽等高、底边齐平（书单下方不画架面横条），间距由 14px 缩小 80% 至 3px；书多时整排
   可横向滚动、两端渐隐，首尾都能看到；指针悬停只把该书向上抬起 20%，移开归位，
   交互后当前书浮出荧光标记。不叠压、不做透视层次、首屏不选中任何书。
5. **扫描线**：首页顶部 1px 横向高亮线，透明度 0.06，静态不做循环闪烁。
6. **切角按钮**：`clip-path` 右上 10px 切角，替代圆角。
7. **书封编号**：`NO.001` 等宽小字，随轮播同步。
8. **到底标记**：`已经到底了` + 两侧渐隐横线。
9. **开卷按钮 border-beam**：1.5px 荧光光弧沿内缘循环，颜色只取 `--app-accent*`（见 6.2）。
10. **书架 marquee**：书多溢出且陈列态时整排无缝循环，交互即暂停回退 V5（见 6.3）。

### 6.2 border-beam（开卷按钮）

`tokens.css` 注册 `@property --app-beam-angle`（`syntax: "<angle>"`、`initial-value: 0deg`、
`inherits: false`）与 `@keyframes app-beam-spin { to { --app-beam-angle: 360deg; } }`，
让 `conic-gradient` 的角度能逐帧平滑旋转。`HomePane.vue` 的 `.open-btn`：

- `::before` 铺 `conic-gradient(from var(--app-beam-angle), transparent 0deg … 
  var(--app-accent-soft) 288deg / var(--app-accent-strong) 322deg / var(--app-accent) 348deg
  … transparent 360deg)`，3.6s linear infinite；
- `::after` 用 `inset: 1.5px` + `--app-ink` 内衬遮住中间，只留 1.5px 光弧；
- `> span` 抬到 `z-index:1`，保证「开始 / 继续阅读」文字始终在光束之上。

荧光面积 < 5%，不做整块绿按钮、不写绿字；按钮文案、切角、箭头位移、
`focus-visible` 描边与开卷行为全部不变。`prefers-reduced-motion` 下
`animation:none; opacity:0`，回到普通墨底主按钮。

### 6.3 书架 marquee（陈列态循环）

`.shelf-viewport` 内新增 `.shelf-track`，装两份等宽行：真实 `.shelf-row` +
纯视觉 `.shelf-row--ghost`，行尾各补一个 `--shelf-gap` 让接缝间距一致；
`@keyframes shelf-marquee` 用 `translateX(-50%)` 正好平移一整行，无缝接回第一本。
动画只挂在 track 上，书本自身的 `translateY(-20%)` hover 抬起互不干扰。

- ghost 用独立 `.shelf-ghost` class，**不进 `.shelf-book` 计数**；
  `aria-hidden="true"` + `inert` + `pointer-events:none`，不进 a11y 树、不可点。
  书脊材质选择器（`.stone .spine` / `.ink .spine`）必须写成
  `:is(.shelf-book, .shelf-ghost).xxx .spine`，否则循环接缝会露出底色色差。
- 启用条件缺一不可：`overflowing && !reducedMotion && !navigator.webdriver
  && activeIndex == null && !hovering && !focusWithin`。任意 hover / focus /
  点击选中当前书立即移除 `.is-marquee`，transform 归零，回退到 V5 静态几何、
  首尾可达与 `scrollToIndex()` 联动。
- 溢出由 `ResizeObserver` + `window.resize` 实测 `row.scrollWidth > vp.clientWidth + 2`；
  减少动效由 `matchMedia('(prefers-reduced-motion: reduce)')` 监听。
  循环时长 `max(24s, 本数 × 2.4s)`，书越多越慢。书少不溢出时保持 V5 居中陈列。
- `navigator.webdriver === true`（Playwright / CDP）时关闭这段装饰性无限动画：
  否则书脊持续位移，自动化 `hover()` / `click()` 等不到元素 stable，回归会卡死。
  真实浏览器该值为 `false`，用户看到的循环不受影响。专项回归 `tests/motion-effects.mjs`。

---

## 07 书架版面（参考图落地）

**主页默认落在「发现」版面（横排书脊书架）**；点击左侧分类进入该分类的书封宫格，
点封面才进入阅读。宫格 / 书架只是「当前这批书怎么摆」的版式（「书架」= 横排书脊陈列），
由底部 dock **唯一一处**在当前导航页内部切换；区块头只做 `01 CATALOG` 栏目标识，
不再重复放第二组，按钮也用纯版式名，不借用左侧导航的「发现 / 全部书籍」。
位置面包屑在**所有导航页**都是纯文本标签，不挂回主页跳转。

书架页结构：

```
[品牌方块] 书斋 / 全部书籍                [搜索] [导入]
            READING / ARCHIVE
            ↑ 所有导航页均为纯文本位置标签，不可点

01  CATALOG ·········································  （区块头无第二组切换）
全部书籍                              009 本   点击封面进入阅读

┌────┐ ┌────┐ ┌────┐ ┌────┐ ┌────┐
│封面│ │封面│ │封面│ │封面│ │封面│   ← 默认宫格，悬停浮出「开始阅读」
└────┘ └────┘ └────┘ └────┘ └────┘
书名
作者（未知时显示「未署名」）

09 本藏书   05 个分类   04 本在读

        [宫格] [书架] │ [本地] [我的]
              ↑ 版式      ↑ 工具（.dock-sep 竖线分组）
```

「发现」为**横排书脊书架（V5，取代 V4 定宽裁切 / V3 纵深叠排 / 早期手风琴）**：所有书
等宽等高、底部对齐，间距由 14px 缩小 80% 至 3px；书多时整排可横向滚动、两端渐隐，
首屏从第一本起完整显示，滚到末尾能看到最后一本；首屏整齐陈列、不选中任何书，
交互后当前书出现荧光标记并自动滚到视野中央；指针悬停只把该书向上抬起 20%，移开归位：

```
最近更新

 ◄渐隐┌──┐┌──┐┌──┐┌──┐┌──┐渐隐►  等宽等高、底边齐平（不画架面横条），间距 3px
      │脊││脊││↑ ││脊││脊│
      │  ││  ││  ││▮ ││  │  ↑ 只抬起指针那本；▮ 当前书荧光顶条+描边
      └──┘└──┘└┬─┘└──┘└──┘
                │ translateY(-20%)，不放大 / 不改宽高
      ╰────── 细滚动条：书多时横向滚动，首尾都可达 ──────╯

NO.001
书名                                     [↗ 开始阅读]
作者（未知时显示「未署名」）

        ‹   01 / 09   ›     拖动 / ← → 换书 · 开卷用下方按钮

————————————  已经到底了  ————————————
```

排布规则：`.shelf-viewport`（`inset:0`、`overflow-x:auto` / `overflow-y:hidden`、两端
`mask-image` 渐隐 + 5px 细滚动条）包住一行 flex `.shelf-row`（`align-items: flex-end`
底部对齐 + `justify-content: center`）。row 用 `width: max-content` + `min-width: 100%`：
书少时整行居中，书多时按内容撑开、**从第一本起排开并可横向滚动到最后一本**，
不再写 `max-width` 限宽、不再硬裁（V4 曾因 1000px 定宽 + 居中溢出，18 本时左右各裁
2–5 本，首尾完全看不见且点不到）。外层 `.shelf` 保持 `overflow: visible`，裁切只由
`.shelf-viewport` 这个滚动容器负责，避免两层裁切叠加把首尾再次切掉。书脊宽 `--card: clamp(44px, 4.8vw, 66px)`、
统一高 `--shelf-h: 240px`（窄屏 196px），相邻 `gap: var(--shelf-gap)` = 3px
（窄屏 2px）——原 14px / 12px **缩小 80%**。**不再叠压**：不要负 margin、
`--zi` / `--depth` 层次、`rotateY` 透视或逐本随机高度，也不要右侧文字名牌
（`.lift` / `.cover-title` 已删除）。书脊竖排书名常驻、宽度锁死。

**首屏默认不选中任何书**：`activeIndex` 初始 `null`，书架上没有 `.current` /
`.selected` / `aria-selected="true"`，信息区默认展示第一本。`HomePane` 的 `index`
仍是信息区 / 轮播 / 开卷的唯一来源；一旦交互（点击书脊 / 箭头 / ← → / 拖动）
就把 `activeIndex` 同步为 `index` 并传给 `BookShelf3D`。

**hover 抬起**：只由 CSS `:hover` / `:active` 驱动，只对该书 `translateY(-20%)`
（自身高度的 20%，240ms），指针丢失立即归位；不缩放、不推进、不改宽高。
`:focus-visible` **只描边不抬书**——键盘焦点书若也抬起，会和鼠标悬停的那本同时浮起。
JS 只保留点击 `emit('select', i)` 与横向拖动 > 40px `emit('step', ±1)`；
点击不进入阅读，开卷唯一入口是下方按钮。

**hover lift 增强**：几何仍是 `translateY(-20%)`，只叠视觉层——
`--app-accent-line` 荧光描边、`--app-accent` 顶部高光、加权投影、书脊
`border-color` 转 `--app-accent-strong` 并 `brightness(1.06)` 提亮、编号提亮。
荧光只做状态标记，不铺面；`focus-visible` 仍只描边不抬书。

**marquee 循环**：书多溢出且处于陈列态（`activeIndex == null`）、指针 / 焦点都不在
书架上、非 `prefers-reduced-motion`、非自动化控制时，`.shelf-track` 带着
「真实行 + ghost 行」无缝循环（见 6.3）。指针进入书架 / 键盘聚焦 / 点击选中当前书
任一发生即暂停并回退到上面的 V5 静态几何与联动；书少不溢出时保持居中陈列、
不循环。

**当前书联动**：`BookShelf3D` 收 `activeIndex` prop，对应书加唯一 `.current`
（荧光顶条 + 描边 + 编号提亮，**不抬起**）与 `aria-selected="true"`，listbox 配
`aria-activedescendant`。`scrollToIndex()` 在 `activeIndex` 变化时用 smooth 滚动把该书
带到视口中央，保证「下方信息区」和「书架上那本」始终对得上——切到最后几本时滚动条
自动到底，末尾书不再被裁。当前书标记与 hover 抬起互不影响。

功能对应：

| 模块 | 行为 |
| --- | --- |
| 左侧分类 | 进入该分类的书架宫格，不直接开书；当前分类高亮 |
| 书架宫格 | 点击封面直接进入阅读；悬停 / 聚焦浮出「开始阅读 / 继续阅读」 |
| 位置面包屑 | 显示「书斋 / 当前位置」；**所有导航页统一为纯文本**，不可点、不挂回主页跳转，回主页只靠品牌图标与左侧 #0 发现 |
| 搜索 | 打开检索浮层，按书名 / 作者 / 分类过滤，↑↓ 选择，Enter 打开 |
| 导入 | 选择 PDF / MD / TXT，解析期间显示全局进度提示，完成后刷新 |
| 阅读页返回键 | 顶栏最左侧箭头图标 + 竖分隔线 + 目录按钮，回到发现主页 |
| 横排书脊 | 等宽等高、底部对齐、间距 3px；书单下方**不画架面横条**；书多时可横向滚动、两端渐隐，首尾都可达；首屏不选中任何书；hover 只抬起该书 20%，移开归位 |
| 当前书标记 | 交互后唯一 `.current` + `aria-selected=true`，与信息区书名一致并自动滚到视野中央；首屏不出现 |
| 开卷入口 | 唯一入口是信息区的「开始 / 继续阅读」按钮；点击书脊只切换选中，不进入阅读 |
| 书脊手势 | 横向拖动超过 40px 换一本；拖动过程中不跟随悬停，拖动不会误开书 |
| 左右箭头 / 键盘 | 切换选中书，循环；← → 切换，Enter 不开书 |
| 宫格 / 书架 | 仅底部 dock 一处切换（「书架」= 横排书脊陈列，纯版式名，不与左侧导航重复），区块头不再放第二组，`01 / 09` 计数同步 |
| 本地 | 触发导入 |
| 我的 | 概览面板：藏书统计 + 阅读主题快捷切换 |
| 已经到底了 | 当前列表末尾标记，不做假分页 |

---

## 08 阅读页与沉浸

### 8.0 版面骨架（顶部 / 底部高度分离）

阅读页是「三段式 + 一整列目录」，不再是居中浮卡：

```
[侧栏 68] │ [目录 256 · 整列全高] │ [顶栏 46 · 工具横带]
                                  [舞台 = 整幅纸面，无卡片边]
                                    书页 812 = 46 页边 + 720 正文 + 46 页边
                                    页眉 / 正文 / 页脚都对齐这 720
                                  [底栏 60 · 进度 + 翻页]
```

- **顶栏 46 / 底栏 60 固定高度**，只做工具与进度；中间的舞台吃掉剩余高度。
  不要把工具条塞进正文，也不要让正文区高度随工具条显隐变化。
- **目录是独立整列**，与顶栏、舞台并列（`.reader` 的直接子元素），从窗口顶端贯到底端，
  自己滚动；不要再把它塞进 `.reader-body` 里被顶栏压住，否则目录永远只有半条。
- **舞台即纸面**：`background: var(--bg-paper)` 铺满，去掉圆角、边框、投影；
  正文区不再是一张浮在深色底上的卡片（那样像弹窗，且两侧留出大片「桌面」空洞）。
- **`.sheet` 是书页**：`max-width: calc(var(--measure) + 2 × var(--pad-x))`，水平居中。
  栏宽 `--measure` 就是正文实际行宽（默认 720 ≈ 40 字），左右各加 `--pad-x` 页边距。
- **页眉页脚跟随书页**：水平 padding 用 `var(--pad-x)`，文字与正文左右边缘对齐；
  禁止再贴 `padding: 0 26px` 到窗口两端（那样页眉飘在离正文几百像素的地方）。
- 图片型 PDF（`stage-image`）是整幅原页，`.sheet` 不做栏宽限制，页眉页脚回到 26px 内边距。

顶栏左侧固定为一组三个元素：

```
[←] │ [☰ 目录]  书名 ……
```

- **返回**：线性左箭头（`M19 12H6M12 6l-6 6 6 6`，stroke 2，15px）。**不要再用九宫格**——
  它和目录的 `☰` 同为方块 / 线条，13px 下无法区分，且九宫格的通用语义是「宫格视图」而非「返回」。
- **分隔**：返回与目录之间必须有 1px 竖线（`.sep`），把「导航」与「视图」分开。
- **目录**：`☰` +「目录」文字（宽屏）；1024px 以下只留图标，给书名让宽度；打开时走 `.tb.on` 描边。

### 8.1 沉浸模式

点正文空白切换工具条显隐，**只改透明度，不改任何占位**：

| 元素 | 允许 | 禁止 |
| --- | --- | --- |
| 顶栏 / 底栏 | `opacity: 0`、背景与边框色透明、`pointer-events: none` | 负 margin、`v-if`、`display: none` |
| 页眉 / 页脚 | `opacity: 0`（40 / 34px 占位保留） | `v-if` 移除 |
| 阅读区底色 | `.reader-main` 改成 `var(--bg-paper)`，纸面延伸到窗口上下沿 | 改高度 / padding |
| 边框 | 只改颜色，宽度保留 | 删掉 `border-*`，高度会差 1px |

原因：`.stage` 高度一变，`ReadingSurface` 的 `ResizeObserver` 就重新 `measure()`，
列宽、总页数、当前页偏移全部重算，正文跳页。固定占位后 stage 恒为
`视口 − 46（顶栏）− 40（页眉）− 34（页脚）− 60（底栏）`，与工具条显隐无关。
沉浸时把 `.reader-main` 的底色换成纸色，是为了不留下一条「桌面」色带——只换颜色，不动尺寸。

指针贴窗口上沿 48px / 下沿 80px 时工具条临时淡入（`edgePeek`），离开即淡出，尺寸同样不变；
切换后 320ms 内不响应热区，避免刚点完又被弹回来。

### 8.2 翻页视角（回到页首）

阅读区的滚动容器是**复用的 DOM**：换章 / 换页只替换里面的内容，浏览器不会自动把
`scrollTop` 归零。实测两处残留：

| 场景 | 容器 | 现象 |
| --- | --- | --- |
| 连续滚动，跳回**已缓存**章节 | `.surface-scroll` | 正文不塌陷，`scrollTop` 原样保留（13427px），新章节从页尾开始 |
| 图片型 PDF 点「下一页」 | `.pdf-stage` | canvas 重绘但 `scrollTop` 保留（815px），视角仍在上一页位置 |

首次点「下一章」时章节尚未缓存，正文短暂塌陷会被浏览器夹回 0，只是碰巧正常；
目录跳章、上一章、二刷都会命中残留。**规则**：

- 文本：`section` / `page` / `title` / `flow` / `doublePage` 变化后把 `.surface-scroll.scrollTop` 归零；
- PDF：`page` / `bookId` 变化后把 `.pdf-stage` 的 `scrollTop` / `scrollLeft` 归零；
- 分页模式本来就是横向 `translateX`，没有纵向滚动容器，归零无副作用；
- **只在换页 / 换章时归零**：`resize`、图片加载、字号 / 栏宽设置、PDF 缩放与
  「适应宽度 / 页高」切换都不重置，否则会把读到一半的位置拉回顶部。

专项回归见 `tests/reading-scroll.mjs`。

## 09 响应式

| 断点 | 变化 |
| --- | --- |
| ≥ 1280px | 侧栏 232px，内容区最大 1180px |
| 1024–1279px | 书架左右留白收紧，书封 132px |
| 768–1023px | 侧栏折叠为 68px 图标态，首页单列 |
| < 768px | 侧栏隐藏为顶部抽屉；书脊只显示 5 本（前 2 / 当前 / 后 2）；底部四入口吸底 |

移动端仍遵循同一套令牌，不另起配色。

---

## 10 可访问性

- 正文对比度 ≥ 7:1（墨 #0b0d0c on #f4f5f3 ≈ 17:1）。
- 荧光绿**不作正文**；绿色文字统一 `#2f9c09`（对白底 ≈ 4.6:1）。
- 所有图标按钮带 `aria-label`；轮播区域 `aria-roledescription="carousel"`。
- 键盘：Tab 可达全部按钮；搜索浮层 Esc 关闭；轮播 ← → 切换。
- 焦点框 2px `--app-accent-strong`，偏移 2px，不使用 `outline: none`。

---

## 11 代码落地

| 文件 | 职责 |
| --- | --- |
| `client/src/styles/tokens.css` | 全部 `--app-*` 令牌与通用类（`.app-label` / `.app-dots` / `.app-cut` / `.app-corners` / `.app-grid-bg`）；`@property --app-beam-angle` 与 `@keyframes app-beam-spin` 驱动开卷按钮 border-beam |
| `client/src/components/HomePane.vue` | 书架页：纯文本位置面包屑、目录头、宫格 / 横排书脊视图、信息区与当前书索引、底部 dock（宫格 / 书架 / 本地 / 我的）、搜索与概览浮层、顶部「编辑书目」入口、搜索结果行行内编辑、管理条「找出重复」；「开始 / 继续阅读」`.open-btn` 的 border-beam（conic-gradient + 1.5px 内衬遮罩，reduced-motion 关闭） |
| `client/src/components/BookShelf3D.vue` | 横排书脊书架（可横向滚动视口、等宽等高底部对齐、hover 抬起 20%、当前书标记与自动滚动、首屏无选中、拖动翻书）；hover lift 荧光描边增强；`.shelf-track` 双行 marquee 循环（ghost 副本、溢出 / 减少动效 / 自动化检测、交互暂停回退 V5） |
| `client/src/components/BookCoverGrid.vue` | 书封网格视图（悬停浮出阅读入口） |
| `client/src/components/SideNav.vue` | 侧栏：发现入口、编号分类、折叠图标态、分类操作条（重命名 / 删除 / 排序）、「导航管理」入口、Teleport 浮层 |
| `client/src/components/NavManager.vue` | 导航分类集中管理浮层：重命名 / 删除 / 上下移 / 新增、每类书数、默认分类保护、Teleport 到 body |
| `client/src/components/ImportOrganize.vue` | 批量导入整理台：多选文件后逐本整理书名 / 作者 / 归属导航 / 推荐语，统一归类、追加、移除；内容哈希预检重复行并默认跳过、可「仍要导入」放行 |
| `client/src/components/BookEditor.vue` | 已有书籍信息编辑台：左栏可搜索书单（按所在导航范围筛选，`.be-scope` 显示范围与本数）+ 右栏四字段表单，每本独立草稿、连续编辑多本统一保存、未保存关闭确认（主操作「保存并关闭」）、`save()` emit `{ count, ids }` 供父级回传定位、Teleport 到 body |
| `client/src/stores/reader.js` | `pane` / `libraryView` 管理页面形态；`applySettings()` 同步 `data-ui`；`importBooks(items)` 批量逐本解析并返回 `{ total, imported, skipped, failed }`；`refreshBooks()` 只刷新书库快照与当前书展示字段 |
| `server/src/routes/books.js` | 导入解析、解析前内容哈希判重（409 + `force`）、启动时存量指纹回填、`/check-duplicates` 与 `/duplicates` |
| `server/src/db.js` | `books.content_hash` / `books.file_size` 列、普通索引与幂等迁移（存量重复未清理前禁止 UNIQUE） |

新增模块的检查清单：

- [ ] 只使用 `--app-*`，不出现裸十六进制颜色（令牌文件除外）
- [ ] 区块使用统一编号头 + 点状引导线
- [ ] 荧光绿面积 < 5%，未用于正文
- [ ] 圆角 ≤ 3px 或切角，无大圆角卡片
- [ ] 悬停 / 焦点 / 禁用三态齐全
- [ ] 浮层没有放进带 `overflow` 的滚动容器；折叠态提示已 Teleport 到 body
- [ ] 明暗两套 `data-ui` 下都检查过
- [ ] 不修改阅读器四模式与四主题的代码

---

## 12 受保护区（明确不动）

以下代码与视觉**不在本规范范围内**，任何改版都不得触碰：

- `client/src/components/ReadingSurface.vue`（分页 / 滚动 / 双页）
- `client/src/components/PdfPagePane.vue`（图片型 PDF 原页）
- `client/src/components/ArticleBody.vue`（正文三段式）
- `client/src/components/TocSidebar.vue`（文本目录 / 缩略图目录）
- `client/src/styles/themes.css` 中四套阅读主题的色值
- `ReaderView.vue` 中翻页、换章、进度、沉浸逻辑

应用外壳的改版只允许替换 SideNav / HomePane / BookShelf3D / BookCoverGrid 及其新增组件，
不改变上述文件的模板、脚本与主题变量。阅读页顶栏仅可调整返回书架入口与书名展示，
不得恢复横向书单条（原 `BookStrip.vue` 已删除）。

**例外**：用户明确提出的阅读器功能缺陷允许修（如 08.2「翻页后视角停在页尾」，只改
`ReadingSurface.vue` / `PdfPagePane.vue` 的滚动位置归零），但不得改变四模式的版式、
分页算法、翻页逻辑与主题色值；这类改动必须补专项回归。

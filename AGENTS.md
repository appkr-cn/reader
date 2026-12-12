# AGENTS.md — 项目协作规范

## 0. 一句话定位

书斋 · reader：本地优先的多格式电子书书架。PDF、EPUB、DOCX、PPTX、TXT、Markdown 拖进来即统一归一成「章节 + 块模型」，目录、主题、字号、栏宽、进度记忆对所有格式一视同仁。书库就是一个 SQLite 文件，不上传、不联网、不需要账号。不做云端账号、在线同步与多端协作。

典型场景：导入整理后归类、书架按分类/搜索浏览、打开续读并记住进度。

## 1. 核心规则（最高优先级）

**每次改完必须先自测、跑通受影响的功能，再回复。** 不允许在这些状态下说「完成」：

- `npm run build` 不通过
- 服务起不来，或接口报错
- 改的交互没有实际点过
- 阅读页四套主题里有任何一套排版错位（改样式时）
- 只改了代码没构建

## 2. 工作方式

- 先跑通功能，再调样式。功能没通时不要动像素。
- 细节不确定按最合理的方式做，回复里标注「这里按 X 处理」，不要停下来等确认。
- 不过度设计，不预留「以后可能」的扩展点。
- 一次改动控制在小范围，一个提交一件事。
- **动数据模型、路由结构、公共组件或阅读版式前先给方案**：说明改哪个文件、影响哪些分类/主题，确认后再改。
- 涉及的区域用【】标注，例如【SideNav 分类列表】【BookEditor 归属下拉】【tokens.css 圆角令牌】。

## 3. 自测流程

1. **构建**：`npm run build` 必须通过；后端 `node --check` 不报错。
2. **接口冒烟**：起本地后端，curl `/api/status`、`/api/books`、`/api/categories`，确认返回结构与字段正确。
3. **主流程**：导入一本书 → 在整理台填书名/作者/归属/推荐语 → 落库出现在书架 → 按分类与搜索能找到 → 打开阅读、翻页/换章 → 退出再进进度仍在。
4. **回归**：分类过滤、书架两套版式、目录高亮、四套阅读主题、搜索、批量移动/删除、进度记忆没被带坏。
5. **端到端**：在隔离测试环境跑 `tests/` 下对应脚本（见第 8 节）。
6. 任一步失败，先修再重跑，全部通过才汇报。

自测记录写进回复：跑了什么命令、结果如何、有没有跳过的检查。

## 4. 回复要求

- 说清改了哪些文件、为什么改、自测命令与结果。
- 地址分两种，都给了才完整：**本地开发** `http://127.0.0.1:5104`（`npm run dev`），**线上构建** `http://192.168.0.3:3104`（服务器上的正式版本）。服务没跑、或只是方案阶段，不给任何地址。
- 改视觉必须给截图，至少日间外壳一套；跨主题改动覆盖阅读四套主题。
- 不贴与本项目无关的链接或地址。
- **回复末尾只附当前语义化版本号（`v1.x.x`，对应 `package.json`）**，不附提交短 hash，便于核对改动对应的代码快照。

## 5. 技术栈与目录

| 层 | 目录 | 说明 |
|---|---|---|
| 前端 | `client/` | Vue 3.5 + Pinia + Vite 6，dev 在 5104，产物 `client/dist` |
| 后端 | `server/` | Express 4 + better-sqlite3，dev 在 3104，提供 `/api` |
| 数据 | `server/data/reader.db` | SQLite（WAL），首次启动自动建表；上传 / 缓存 / 临时目录同处 |
| 测试 | `tests/` | playwright-core 端到端与脚本回归，浏览器走系统 Chrome/Edge |
| 部署 | `deploy/` | 发版脚本 `release.mjs`（版本位自动判定 + CHANGELOG 冻结 + 标签 + 推送）、快照交付 `push.mjs`、产物同步 `ship.mjs`；配置模板 `host.example.json`、私有 `host.json`（含服务器地址，不入库）；systemd 单元 `reader.service` 由服务器权威维护 |

```
client/src/
├── api/index.js          统一请求封装，组件里不直接 fetch
├── components/           SideNav / HomePane / BookShelf3D / BookCoverGrid / BookEditor /
│                         ImportOrganize / NavManager / ReadingSurface / PdfPagePane /
│                         ArticleBody / SlidePane / TocSidebar
├── views/                ReaderView（阅读页）
├── stores/reader.js      全局状态（书单、当前分类、版式、搜索、主题）
├── styles/               tokens.css 令牌 · base.css 外壳 · themes.css 阅读主题 · typography.css
└── lib/                  前端工具
```

```bash
npm run dev        # 日常开发：前端 5104，后端 3104（--no-static，只供 API）
npm run build      # 构建 client/dist
npm start          # 只在验证生产构建时用，3104 托管 dist
npm run ship       # 收尾：构建 + 推前端产物到服务器（不升版本、不打标签、不动 Git）
npm run push       # 快照交付：提交 + 当前版本 tag + 推送 GitHub + 同步服务器（不升版本）
npm run release    # 发版（用户手动）：版本位判定 → 冻结 CHANGELOG → commit + tag → push --follow-tags → 同步服务器
```

规则：

- 目录职责单一：前端不直连数据库，后端不返回未经处理的外部内容。
- 新增文件放对应层，不在根目录堆脚本。
- 文档里不写本机绝对路径。

## 6. 数据与接口

表：`categories` / `books` / `chapters` / `settings`。

- **单一数据源**：版本号只在根 `package.json` 定义，`client/`、`server/` 三处同步；枚举、分类默认值只写一处，其他地方读取，不手抄。
- 导入归一为「章节 + 块模型」：解析结果落 `chapters`，阅读层不直接解析原始文件。
- 接口返回驼峰，数据库列名下划线，转换集中在 `server/src/services/`，不在组件或路由里拼。
- 列表返回固定结构，详情只给元数据；正文 / 大字段与资源单独端点按需加载。
- 写接口必须校验入参，错误返回 `{ error: { code, message } }`，不用裸字符串。
- 改动表结构必须写迁移，不允许让用户删库重建。
- 本地开发库与示例数据分离；示例数据只走 `--mock` 开关，不写进生产库。

## 7. 样式与设计

- 颜色、间距、字号、圆角只取 `client/src/styles/tokens.css` 的变量，组件里不写字面色值。
- 四套阅读主题靠 CSS 变量切换，**新增主题只加变量，不改结构**。
- 令牌事实依据（以 `tokens.css` 为准）：油墨 `--app-ink`、次要 `--app-muted`、弱化 `--app-dim`、强调 `--app-accent`（荧光黄绿）、深一档 `--app-accent-strong`；圆角 `--app-radius`（3px）、切角 `--app-cut`（10px）；字体 `--app-sans` / `--app-mono` / `--app-serif`。
- 黑白灰承担 90% 以上面积，强调色面积不超过 5%；文字不用强调色；圆形只给状态点与头像。
- **受保护区**：`ReadingSurface.vue`、`PdfPagePane.vue`、`ArticleBody.vue`、`TocSidebar.vue`、`styles/themes.css` 四套阅读主题、`ReaderView.vue` 翻页 / 换章 / 进度 / 沉浸逻辑。改这些之前必须先说明影响哪几套主题与阅读模式。
- 内容差异靠 props / 数据驱动，禁止因为文案不同复制一个组件。

## 8. 测试与回归

- **改代码后的收尾自测固定顺序**：`npm run build` 构建通过 → 接口冒烟（`/api/status`、分类、书目列表）→ 端到端 `tests/e2e.mjs`（隔离环境，不打生产库）→ 三主题截图核对视觉无回退。
- 新增功能必须补测试；修 bug 必须补一个能复现它的用例。
- 测试分层：脚本回归（`tests/documents.mjs`、`formats.mjs`、`dedupe.mjs` 等）+ 端到端（`tests/e2e.mjs` 及各交互脚本）；主流程至少一条端到端。
- 测试环境隔离：独立端口、独立数据库文件、独立上传目录；端到端必须显式指定 `READER_TEST_API` / `READER_TEST_BASE`，未指定直接抛错，禁止默认指向生产库。
- 浏览器路径用系统探测（Chrome / Edge），可用 `READER_BROWSER` 覆盖；探测不到就报错退出，不在脚本里写死本机浏览器路径。
- 全套回归前先清空隔离库，否则空态断言会超时。
- 断言不写死具体文案、具体条数上界，用结构特征与状态判断。
- 视觉变动优先脚本层无头浏览器出图核对，不依赖虚拟桌面；有视觉改动必须附截图。

## 9. 版本与发布

### 三类操作不混用

1. **`npm run release`（归档确定版本，用户手动）**：回归 + 过门禁 → 定版本位（默认自动判定 patch/minor，破坏性变更需显式 `--major`）→ 构建通过 → 升版本 → 冻结 CHANGELOG → `release: vX.Y.Z` 提交 + 注解标签 `vX.Y.Z` → `push --follow-tags` → 同步服务器；不手工 `git commit` / `git push`。
2. **`npm run push`（快照交付，用户确认）**：不升版本、不开版本节；构建通过 → 要点记入 CHANGELOG 未发布段 → `chore:` 提交 + 当前版本号 tag（已存在则跳过打标签）→ `push --follow-tags` → 调 `ship` 同步服务器；用于把改动落到 GitHub 但不归档版本的日常交付。
3. **`npm run ship`（只推产物，助手收尾）**：只把本机构建产物同步到服务器，不升版本、不打标签、不动 Git；连后端并重启用 `npm run ship:server`。

### 版本与 CHANGELOG

- 版本号唯一来源：根 `package.json`，`client/` 与 `server/` 三处同步。
- 版本位由改动性质决定：

| 改动 | 升位 |
|---|---|
| 数据不兼容、接口契约变更 | MAJOR |
| 新功能、界面重构、默认行为变化 | MINOR |
| 修缺陷、样式文案、内部重构 | PATCH |

- **自动判定**：`release` 不传版本位参数时，按信号自动归位，优先级 提交前缀 > CHANGELOG 分类 > 改动路径；`feat`/「新增」「移除」→ MINOR，其余 → PATCH。MAJOR 不自动授予，命中破坏性信号先中止，人工确认后显式 `--major`。
- **版本号占用**：纯文档、测试、依赖升级不单独占版本号，随下一次发版一起发。
- **CHANGELOG**：日常要点由 `push` 记入「未发布」暂存段；`release` 发版时把暂存段条目冻结为新版本节并清空暂存段。分类与写法见 `docs/GIT-RULES.md`。
- 打版后用 `grep -rn "<旧版本>"` 确认没有残留。
- 提交信息格式、tag 规则、CHANGELOG 细则见 `docs/GIT-RULES.md`，本文件不重复。

## 10. 部署

- 形态：单进程，后端托管 `client/dist`，服务器只开 3104。
- 端口规则：本机前端 5104、本机 API 与线上同为 3104；端口被占用时按 `scripts/check-web-port.mjs` / `server/src/ports.js` 的探测机制向后顺延，最多 50 个，不改默认号段。
- 数据必须落在持久目录 `server/data/`（库文件、上传、缓存、临时），覆盖部署时不动。
- 服务器路径 `/opt/apps/reader`，服务 `reader.service`，健康检查 `/api/status`；服务器不构建、不装依赖，产物由本机 `npm run ship` / `npm run ship:server` 推送。
- 应用没有登录体系，只在内网用，不要直接映射到公网。
- 生产构建与开发构建分开：开发期后端 `--no-static` 只提供 API，页面走前端 dev server，避免「改了代码却看到旧页面」。

## 11. 禁止事项

- 禁止提交 `dist/`、`node_modules/`、数据库文件、上传缓存、密钥与 `deploy/host.json`。
- 禁止在前端组件里直接 `fetch`，统一走 `api/index.js`。
- 禁止绕过接口直连数据库，或把业务规则复制到第二个地方。
- 禁止在组件里写字面色值和硬编码 px 圆角。
- 禁止把示例 / 演示数据写进生产库。
- 禁止在代码和文档里写死本机绝对路径、内网地址、个人账号。
- 禁止没构建、没自测就说完成。
- 禁止未经说明就改受保护区（见第 7 节）。

## 12. 已知陷阱

通用环境 / 工具陷阱（Windows 执行位、spawn npx、端口探测、PowerShell 吞变量、EBUSY、旧 dist 等）见 `AGENTS.template.md` 第 12 节，这里只记录本项目专属项。

| 现象 | 原因 | 正确做法 |
|---|---|---|
| 端到端脚本误删生产书库 | 没指定隔离环境，默认打到本机后端 | 强制 `READER_TEST_API` / `READER_TEST_BASE` 指向隔离库，否则抛错退出 |

## 13. 术语

| 词 | 含义 |
|---|---|
| 分类 | 侧栏导航里的正式书目容器；「全部书籍」是视图不是容器，不可删除 |
| 章节 + 块模型 | 导入后归一的内部结构：章节下挂正文块，阅读层按此渲染，不再解析原始文件 |
| 阅读主题 | 阅读区的四套配色（护眼 / 雅黑 / 夜间 / 羊皮纸），只作用于阅读区 |
| 沉浸模式 | 阅读时下滚淡出顶栏 / 底栏 / 侧栏，鼠标回顶再浮现 |
| 暂未分类 | 归属为空（`category_id` 为 NULL）的显示名，是编辑台 / 导入台下拉选项，不是导航入口 |
| 判重 | 按原始字节 SHA-256 比对，命中跳过并提示，可显式放行 |

---

规则变更直接改本文件；每条新规则补一句「为什么」，否则下次会被绕过。

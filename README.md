# 书斋 · reader

> 本地优先的多格式电子书阅读器。把文件拖进来，它就变成书架上的一本。

![version](https://img.shields.io/badge/version-1.1.1-53ff18?style=flat-square)
![license](https://img.shields.io/badge/license-MIT-black?style=flat-square)
![node](https://img.shields.io/badge/node-%E2%89%A5%2020-2f9c09?style=flat-square)
![vue](https://img.shields.io/badge/vue-3.5-42b883?style=flat-square)

书斋是一台跑在自己电脑上的阅读器。PDF、EPUB、Word、PPT、Markdown、纯文本都能导入，
导入时统一归一成「章节 + 块模型」，于是目录、主题、字号、栏宽、进度记忆对所有格式
一视同仁——而不是每种文件各配一个凑合的阅读器。

书库就是一个 SQLite 文件，不上传、不联网、不需要账号。整个应用一个进程一个端口，
`npm start` 就能用，也可以塞进 Docker 挂在 NAS 或小主机上。

![书斋一图看完：发现页、宫格版式、阅读页、书目编辑台、导航管理](docs/screenshots/00-overview.png)

<sub>一图看完：发现页横排书脊 · 书封宫格 · 阅读页 · 书目编辑台 · 导航管理。版式源文件见 [`docs/overview.html`](docs/overview.html)，改完文案重截即可。</sub>

## 能做什么

### 导入

- **六种格式**：PDF、EPUB 2/3、DOCX、PPTX、TXT、Markdown。扩展名只作提示，
  真正判定看文件魔数，把 `.docx` 改名成 `.txt` 也能正确识别。
- **导入整理台**：一次多选，先整理再解析——逐本精简书名、填作者、选归属分类、写推荐语，
  支持统一归类 / 追加文件 / 移除，确认后才落库。
- **内容判重**：按原始字节的 `SHA-256` 判重，命中直接跳过并提示「已存在：《X》」，
  也可以显式放行；书架里另有「找出重复」批量定位存量副本。
- **自动识别书名与作者**：从文件名与内嵌元数据推断，脏值（`Administrator`、乱码路径）
  会被过滤掉；识别不准时顶栏有「重新识别」，手动改过的书名默认不会被覆盖。

### 书架

- **两套版式**：横排书脊（等宽等高、底部对齐、书多时无缝循环）与书封宫格，
  切换只改摆法，不动书的归属。
- **悬停只抬一本书**：指针落在哪本就只有哪本抬起并亮起描边，相邻书保持原位，
  不给整排书加无谓的抖动。
- **批量管理**：宫格右上角进「管理」，多选后可批量删除或移动到别的分类。
- **搜索**：顶栏搜索框，或直接按 `/`，按书名、作者、文件名检索整个书库。
- **书库概览**：底部「我的」里看藏书 / 分类 / 在读 / 章节四个数字，顺手切阅读主题。

| 发现页 · 横排书脊：等宽等高 | 书封宫格：只改摆法 |
| --- | --- |
| ![发现页：横排书脊陈列](docs/screenshots/01-discover.png) | ![书封宫格版式](docs/screenshots/02-grid.png) |

### 阅读

- **四种形态**：重排正文（分页 / 滚动 / 双页）、PDF 原页渲染、PPTX 幻灯片舞台。
- **四套主题**：护眼、雅黑、夜间、羊皮纸；主题只作用于阅读区，界面跟随明暗自动切换。
- **排版可调**：字号、行距、栏宽、页边距都能改，正文按度量限宽居中，长行不横穿整屏。
- **目录与进度**：整列目录侧栏随阅读位置高亮，进度按章记忆，退出再进接着读。
- **沉浸模式**：向下滚动时顶栏、底栏、侧栏一起淡出，鼠标回到顶部再浮现。
- **PDF 中文**：自带 CMap 与标准字体资源，中文 PDF 不缺字、不空白。

| 阅读页：左侧整列目录随位置高亮，正文按度量限宽居中，底部是进度与主题 |
| --- |
| ![阅读页：目录与正文](docs/screenshots/03-reading.png) |

### 书目与导航

- **书目编辑台**：按当前导航范围列出书单，连续编辑多本后统一保存，
  保存后书架自动定位到刚改过的那本。
- **分类管理**：只从侧栏左下角「管理」进，新建 / 重命名 / 删除 / 上下移都在一个浮层里，
  每类显示书数，默认分类受保护。导航行本身是纯选择按钮，没有行内菜单。
- **站点标识**：同一个浮层里改站点名称与图标，实时同步到侧栏品牌、浏览器标题和 favicon；
  图标自动裁成 128×128 方形，随书库数据一起备份。

| 书目编辑台：按当前范围连续改多本，最后统一保存 | 导航管理：分类增删改序，以及站点名称与图标 |
| --- | --- |
| ![书目编辑台](docs/screenshots/04-editor.png) | ![导航管理](docs/screenshots/05-manage.png) |

## 支持格式

| 格式 | 扩展名 | 处理方式 | 阅读形态 |
| --- | --- | --- | --- |
| 纯文本 | `.txt` | 编码探测（UTF-8 / GB18030 / Big5 / UTF-16）→ 章节切分 | 重排 |
| Markdown | `.md` `.markdown` | 转块模型，保留标题 / 列表 / 代码 / 图片 | 重排 |
| EPUB | `.epub` | 解包 → OPF / NAV → 逐节消毒 XHTML → 块模型 | 重排（固定版式 EPUB 例外） |
| Word | `.docx` | mammoth 转语义 HTML → 块模型 | 重排 |
| PDF | `.pdf` | 读书签 / 页数 / 元数据 → 原页渲染（pdf.js） | 固定页 |
| PowerPoint | `.pptx` | 导入时预渲染为 HTML / SVG 幻灯片 | 幻灯片 |

旧版 `.doc` `.ppt` 与 `.mobi` `.azw3` 需要先用外部工具（LibreOffice / calibre）转换；
扫描版 PDF 走原页渲染，不做 OCR。

## 快速开始

需要 Node.js ≥ 20（推荐 22）。

```bash
git clone https://github.com/appkr-cn/reader.git
cd reader

npm install                     # 根目录：并发启动脚本
npm install --prefix server     # 后端依赖（better-sqlite3 是原生模块）
npm install --prefix client     # 前端依赖

npm run dev                     # 后端 3104 + 前端 5104 一起起
npm run dev:mock                # 同上，但后端换成内存库 + 12 本示例书
```

打开 <http://127.0.0.1:5104/>，点右上角「导入」或底部的「本地」，选几本书进来。

开发期 **3104 只提供 `/api`**，不再托管页面——直接访问它看到的是接口索引 JSON，
不会出现「改了代码但 3104 还是旧界面」这种误会。页面永远从 5104 进。

`npm run dev:mock` 用内存 SQLite（`:memory:`）加一批示例书，写完即弃：
不读也不写真实的 `server/data/reader.db`，适合演示、截图、调样式。
站点名会显示「书斋 · 示例数据」，一眼能认出是假数据。

生产模式：`npm run build` 之后 `npm start`，后端直接托管 `client/dist`，
只需要访问 <http://127.0.0.1:3104/>。

### 后台管理

<http://127.0.0.1:3104/admin/> 是一套独立的后台界面，和阅读器前端分开：
纯静态、无构建、无第三方依赖，跟着仓库走，开发期与生产期都能开。
数据操作全部走同一套 `/api`，写进去就是真的落库。

| 页 | 能做什么 |
| --- | --- |
| 书库 | 搜索 / 按分类与格式筛选、导入（可多选，重复自动跳过，或勾选「重复也导入」）、单本编辑（书名、作者、分类、推荐语、阅读进度）、查看目录并读任意章节正文、删除、多选后批量移动或删除、重新识别书名作者、拖文件进窗口直接导入 |
| 分类 | 新增、重命名、上下移（即侧栏顺序）、删除；每行显示书数，删分类时书变「暂未分类」而不是被删 |
| 设置 | 逐项编辑 `settings` 表（站点名、图标、阅读默认值），站点图标选图后本地裁成 128×128 PNG 再入库，支持新增键与删除键 |
| 重复 | 按内容哈希分组的存量副本，可一键「保留最早、删除其余」 |

它是给维护者用的，不是给读者用的第二套前端：没有登录，默认只监听本机，
不要直接暴露到公网。

## 数据与配置

书库、原始文件和解析缓存默认落在 `server/data/`（已在 `.gitignore` 里排除）：

```
server/data/
├── reader.db        SQLite：书籍、分类、设置、章节索引
├── uploads/         原始上传文件（<id>.<format>）
└── cache/           PPTX 预渲染产物、EPUB / DOCX 抽出的图片
```

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3104` | 后端端口（生产由 systemd `Environment=PORT=` 注入） |
| `READER_DB_PATH` | `server/data/reader.db` | SQLite 文件路径（`:memory:` 即内存库） |
| `READER_DATA_DIR` | `server/data` | 上传与缓存根目录 |
| `READER_API_TARGET` | `http://127.0.0.1:3104` | Vite 开发代理指向的后端 |
| `READER_SERVE_STATIC` | 开 | 设 `0` 等同 `--no-static`，只提供 API |
| `READER_DATA_SOURCE` | `db` | 设 `mock` 等同 `--mock`，内存库 + 示例书 |

备份就是拷走 `server/data/` 整个目录；站点图标存在 `settings` 表里，所以换机器只带这个目录就够了。

## 部署上线

构建产物由后端一起托管，线上只有一个进程、一个端口，不需要另起前端服务器。

```bash
# 本机 / 局域网
npm run build && npm start            # 打开 http://<本机IP>:3104/

# 有 Docker 的机器
docker compose up -d --build          # 数据落在命名卷 reader-data 的 /data
```

仓库里备好了 `Dockerfile`、`docker-compose.yml`、`deploy/nginx.conf`（含 300MB 上传与超时配置）、
`deploy/ecosystem.config.cjs`（PM2 单实例守护）。三点必须注意：`server/data`（容器里的 `/data`）
必须持久化；应用没有登录体系，放公网前务必在反代层加 Basic Auth 或限制内网访问；
SQLite 单写者，只能单实例运行。

完整步骤（VPS + Docker、裸 Node + PM2 + Nginx + HTTPS、内网穿透、备份迁移、常见故障）
见 [`docs/deploy.md`](docs/deploy.md)。

### 本地单机版（双击即用）

不想开终端、也不想本机装 Node 的话，打成「一个文件夹 + 两个双击脚本」：

```bash
node scripts/package-local.mjs                     # 输出到桌面 \书斋-本地版
node scripts/package-local.mjs --no-data           # 空书库，不带现有藏书
node scripts/package-local.mjs --out D:/tmp/pkg --port 4200
```

产物里内置 Node 22 运行时（`runtime/node.exe`）、服务端、前端产物与书库快照，
双击「启动.vbs」后台起服务并自动打开 `http://127.0.0.1:4100/`，双击「停止.vbs」关掉；
`.vbs` 被安全软件拦下时改用「启动-备用.cmd」看报错。整个目录可改名、可搬盘、可拷到 U 盘，
自带走 `data/` 即完整备份。书库用 SQLite 的 backup 接口做一致性快照，不会拷到半个 WAL。

## 技术栈

| 层 | 选型 |
| --- | --- |
| 前端 | Vue 3 + Vite 6 + Pinia（无路由，导航由状态驱动） |
| 后端 | Express 4 + better-sqlite3（单文件 SQLite） |
| 解析 | pdfjs-dist、pdf-parse、mammoth、jszip + cheerio、markdown-it、iconv-lite + chardet、@mesha/pptxjs |
| 安全 | sanitize-html：正文 HTML 一律服务端消毒，前端不渲染未消毒内容 |
| 测试 | Playwright Core（复用系统已装的 Chrome / Edge，不下载浏览器） |

## 目录结构

```
reader/
├── client/                     Vue 3 + Vite 前端
│   ├── public/                 favicon
│   └── src/
│       ├── api/                后端接口封装
│       ├── components/         书架、阅读面板、编辑台、导入整理台、导航管理
│       ├── stores/             Pinia：导航、书库、阅读设置
│       ├── styles/             tokens.css（全站设计令牌）
│       └── views/              ReaderView（书架页 / 阅读页切换）
├── server/                     Express + SQLite 后端
│   ├── public/admin/           后台界面（原生 JS，无构建）
│   └── src/
│       ├── routes/             books / categories / settings
│       ├── services/           格式嗅探、解析、元数据、分块、目录、文本解码
│       ├── mock.js             --mock 用：内存库种子数据（12 本示例书）
│       └── db.js               表结构与幂等迁移
├── tests/                      Playwright 回归脚本 + 样本生成
├── scripts/                    打包工具：package-local.mjs（桌面单机版）+ local/ 启动模板
├── docs/                       设计系统、格式方案、PDF 渲染、元数据、排版、部署、介绍总图
├── deploy/                     nginx.conf / PM2 配置
├── Dockerfile                  单镜像：前端构建 + 后端 + 健康检查
├── CHANGELOG.md                版本记录与打版判定规则
└── AGENTS.md                   项目协作规范与硬性契约
```

## API 概览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/status` | 健康检查 |
| `GET` | `/api/books` | 书库列表（含进度、分类、推荐语） |
| `POST` | `/api/books/import` | 导入一本书；命中内容哈希返回 `409 duplicate` |
| `POST` | `/api/books/check-duplicates` | 批量预检内容哈希 |
| `GET` | `/api/books/duplicates` | 存量重复组 |
| `GET` | `/api/books/:id` | 书籍骨架与章节元数据（**不返回全文**） |
| `GET` | `/api/books/:id/sections/:index` | 按需取单章正文 |
| `GET` | `/api/books/:id/asset/*` | EPUB / DOCX 抽出的图片资源 |
| `GET` | `/api/books/:id/file` | 原始文件（PDF 原页渲染用） |
| `PUT` | `/api/books/:id` | 更新书名 / 作者 / 分类 / 推荐语 |
| `PUT` | `/api/books/:id/progress` | 保存阅读进度 |
| `POST` | `/api/books/reidentify` | 重新识别元数据（`force` 才覆盖手动修改） |
| `POST` | `/api/books/batch` | 批量删除或改归属（`action: delete / move`） |
| `DELETE` | `/api/books/:id` | 删除书籍、原文件与解析缓存 |
| `GET/POST/PUT/DELETE` | `/api/categories` | 分类增改删，另有 `PUT /api/categories/reorder` 排序 |
| `GET/PUT` | `/api/settings` | 阅读设置与站点标识 |
| `DELETE` | `/api/settings/:key` | 删除单个设置项 |

后台界面 <http://127.0.0.1:3104/admin/> 就是用这套接口拼出来的，可以当作接口的活文档。

## 回归测试

23 个 Playwright 脚本、787 条断言，覆盖导入 → 阅读 → 书架 → 管理全链路。
脚本强制要求显式指定隔离环境，不会误打生产数据。

```bash
# 隔离环境另起一套端口（3114 / 5114），避开开发 3104 / 5104 与线上 3104

# 1) 隔离后端：独立的库与数据目录
PORT=3114 READER_DB_PATH=/tmp/reader/reader.db READER_DATA_DIR=/tmp/reader/data \
  node server/src/index.js

# 2) 隔离前端：API 代理指向隔离后端
READER_API_TARGET=http://127.0.0.1:3114 \
  npm run dev --prefix client -- --port 5114

# 3) 指向隔离环境跑脚本
export READER_TEST_BASE=http://127.0.0.1:5114/
export READER_TEST_API=http://127.0.0.1:3114/api
export READER_DATA_DIR=/tmp/reader/data

node tests/e2e.mjs
```

| 脚本 | 覆盖 |
| --- | --- |
| `e2e` `home` `manage` `nav` `nav-manager` | 导入 → 阅读 → 进度、书架交互、书籍管理、分类导航与管理浮层 |
| `reading-v2` `reading-scroll` `pdf-kind` `layout` `toc` | 四种阅读形态、翻页回页首、PDF 原页渲染、正文版式、目录生成 |
| `import-quality` `import-stay` `formats` `documents` `metadata` | 解析质量、导入后留在原页、各格式样本、元数据识别 |
| `view-switch` `shelf-lift` `motion-effects` `popover` `site-brand` | 版式切换、书架几何契约、动效与循环、浮层开合、站点标识 |
| `import-organize` `dedupe` `book-editor` | 导入整理台、内容判重、书目编辑台 |

浏览器自动探测失败时，用 `READER_BROWSER` 指向可执行文件：

```bash
export READER_BROWSER="/path/to/chrome"   # Windows: C:/Program Files/.../chrome.exe
```

需要真实 PDF 的四个脚本（`reading-v2` / `reading-scroll` / `pdf-kind` / `import-quality`）
用 `READER_SAMPLE_DIR` 指向自备样本目录；未设置或文件缺失时输出 `SKIP` 并退出 0，
不会在别人的机器上报「伪失败」。`tests/make-samples.mjs` 可在无素材时重建 DOCX / EPUB / Markdown 样本。

> 跑全套前先清空隔离库：`e2e.mjs` 依赖空库空态，`motion-effects.mjs` 会把库恢复成 18 本。

## 文档

| 文档 | 内容 |
| --- | --- |
| [`docs/design-system.md`](docs/design-system.md) | 设计令牌、色彩与动效规范、书架版面、阅读页版面、组件清单 |
| [`docs/formats.md`](docs/formats.md) | 多格式支持方案与库选型 |
| [`docs/pdf-rendering.md`](docs/pdf-rendering.md) | PDF 原页渲染与中文 CMap / 字体资源 |
| [`docs/metadata.md`](docs/metadata.md) | 书名 / 作者识别规则 |
| [`docs/typography.md`](docs/typography.md) | 正文排版、分页与度量 |
| [`docs/deploy.md`](docs/deploy.md) | 部署上线、备份迁移、故障排查 |
| [`CHANGELOG.md`](CHANGELOG.md) | 每个版本改了什么，以及打版时怎么判定版本位 |
| [`AGENTS.md`](AGENTS.md) | 硬性契约：导航解耦、按需加载正文、书架几何、判重规则等 |

## 已知限制

- 单机单用户定位：没有账号体系与云同步，数据只在本机 SQLite；升级前先备份 `server/data`。
- 判重只认内容哈希，同一本书的不同版本（内容不同）会并存，这是预期行为。
- EPUB / DOCX 重排会丢弃原版式（页眉页脚、文本框、浮动图片）；PDF 与 PPTX 保留原貌。
- 扫描版 PDF 需要先做 OCR，本工具不做文字识别。
- 没有移动端专门适配，窄屏可用但体验以桌面为主。

## 许可

[MIT](LICENSE)
